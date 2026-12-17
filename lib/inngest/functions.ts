import {inngest} from "@/lib/inngest/client";
import {NEWS_SUMMARY_EMAIL_PROMPT, PERSONALIZED_WELCOME_EMAIL_PROMPT} from "@/lib/inngest/prompts";
import {sendNewsSummaryEmail, sendPriceAlertEmail, sendWelcomeEmail} from "@/lib/nodemailer";
import {getAllUsersForNewsEmail} from "@/lib/actions/user.actions";
import { getWatchlistSymbolsByEmail } from "@/lib/actions/watchlist.actions";
import { getNews, getStockDetails } from "@/lib/actions/finnhub.actions";
import { getFormattedTodayDate } from "@/lib/utils";
import { connectToDatabase } from "@/database/mongoose";
import { AlertModel } from "@/database/models/alert.model";

const GEMINI_MODEL = 'gemini-flash-lite-latest';

async function generateWithGemini(prompt: string): Promise<string | null> {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return null;

    const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{ role: 'user', parts: [{ text: prompt }] }],
            }),
        }
    );

    if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`Gemini API ${res.status}: ${errText}`);
    }

    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    return typeof text === 'string' && text.trim() ? text.trim() : null;
}

export const sendSignUpEmail = inngest.createFunction(
    { id: 'sign-up-email' },
    { event: 'app/user.created'},
    async ({ event, step }) => {
        const userProfile = `
            - Country: ${event.data.country}
            - Investment goals: ${event.data.investmentGoals}
            - Risk tolerance: ${event.data.riskTolerance}
            - Preferred industry: ${event.data.preferredIndustry}
        `

        const prompt = PERSONALIZED_WELCOME_EMAIL_PROMPT.replace('{{userProfile}}', userProfile)

        const introText = await step.run('generate-welcome-intro', async () => {
            try {
                const generated = await generateWithGemini(prompt);
                if (generated) return generated;
            } catch (aiError) {
                console.warn('Gemini welcome intro generation failed, using fallback text:', aiError);
            }
            return 'Thanks for joining Market Scope. You now have the tools to track markets and make smarter moves.';
        });

        await step.run('send-welcome-email', async () => {
            const { data: { email, name } } = event;

            return await sendWelcomeEmail({ email, name, intro: introText });
        })

        return {
            success: true,
            message: 'Welcome email sent successfully'
        }
    }
)

export const sendDailyNewsSummary = inngest.createFunction(
    { id: 'daily-news-summary' },
    [ { event: 'app/send.daily.news' }, { cron: '0 12 * * *' } ],
    async ({ step }) => {
        // Step #1: Get all users for news delivery
        const users = await step.run('get-all-users', getAllUsersForNewsEmail)

        if(!users || users.length === 0) return { success: false, message: 'No users found for news email' };

        // Step #2: For each user, get watchlist symbols -> fetch news (fallback to general)
        const results = await step.run('fetch-user-news', async () => {
            const perUser: Array<{ user: UserForNewsEmail; articles: MarketNewsArticle[] }> = [];
            for (const user of users as UserForNewsEmail[]) {
                try {
                    const symbols = await getWatchlistSymbolsByEmail(user.email);
                    let articles = await getNews(symbols);
                    // Enforce max 6 articles per user
                    articles = (articles || []).slice(0, 6);
                    // If still empty, fallback to general
                    if (!articles || articles.length === 0) {
                        articles = await getNews();
                        articles = (articles || []).slice(0, 6);
                    }
                    perUser.push({ user, articles });
                } catch (e) {
                    console.error('daily-news: error preparing user news', user.email, e);
                    perUser.push({ user, articles: [] });
                }
            }
            return perUser;
        });

        // Step #3: Summarize news via AI
        const userNewsSummaries: { user: UserForNewsEmail; newsContent: string | null }[] = [];

        for (const { user, articles } of results) {
                const newsContent = await step.run(`summarize-news-${user.email}`, async () => {
                    try {
                        const prompt = NEWS_SUMMARY_EMAIL_PROMPT.replace('{{newsData}}', JSON.stringify(articles, null, 2));
                        return (await generateWithGemini(prompt)) || 'No market news.';
                    } catch (e) {
                        console.error('Failed to summarize news for:', user.email, e);
                        return null;
                    }
                });
                userNewsSummaries.push({ user, newsContent });
            }

        // Step #4: (placeholder) Send the emails
        await step.run('send-news-emails', async () => {
                await Promise.all(
                    userNewsSummaries.map(async ({ user, newsContent}) => {
                        if(!newsContent) return false;

                        return await sendNewsSummaryEmail({ email: user.email, date: getFormattedTodayDate(), newsContent })
                    })
                )
            })

        return { success: true, message: 'Daily news summary emails sent successfully' }
    }
)

export const checkPriceAlerts = inngest.createFunction(
    { id: 'check-price-alerts' },
    [ { event: 'app/check.price.alerts' }, { cron: '*/15 * * * *' } ],
    async ({ step }) => {
        const alertsToTrigger = await step.run('evaluate-alerts', async () => {
            const mongoose = await connectToDatabase();
            const db = mongoose.connection.db;
            if (!db) return [];

            const alerts = await AlertModel.find({}).lean();
            if (!alerts.length) return [];

            const uniqueSymbols = Array.from(new Set(alerts.map((a) => String(a.symbol).toUpperCase())));
            const priceMap = new Map<string, number>();

            await Promise.all(
                uniqueSymbols.map(async (sym) => {
                    const details = await getStockDetails(sym);
                    if (details.currentPrice !== undefined) {
                        priceMap.set(sym, details.currentPrice);
                    }
                })
            );

            const users = await getAllUsersForNewsEmail();
            const userEmailById = new Map(users.map((u) => [u.id, u.email]));

            const triggered: Array<{
                email: string;
                symbol: string;
                company: string;
                currentPrice: number;
                targetPrice: number;
                alertType: 'upper' | 'lower';
            }> = [];

            for (const alert of alerts) {
                const sym = String(alert.symbol).toUpperCase();
                const currentPrice = priceMap.get(sym);
                const email = userEmailById.get(String(alert.userId));
                if (currentPrice === undefined || !email) continue;

                const hit =
                    (alert.alertType === 'upper' && currentPrice >= alert.threshold) ||
                    (alert.alertType === 'lower' && currentPrice <= alert.threshold);

                if (hit) {
                    triggered.push({
                        email,
                        symbol: sym,
                        company: String(alert.company),
                        currentPrice,
                        targetPrice: Number(alert.threshold),
                        alertType: alert.alertType,
                    });
                }
            }

            return triggered;
        });

        if (!alertsToTrigger.length) {
            return { success: true, message: 'No price alerts triggered' };
        }

        await step.run('send-alert-emails', async () => {
            await Promise.all(alertsToTrigger.map((item) => sendPriceAlertEmail(item)));
        });

        return { success: true, message: `Sent ${alertsToTrigger.length} price alert email(s)` };
    }
);
