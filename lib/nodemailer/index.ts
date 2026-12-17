import path from 'node:path';
import nodemailer from 'nodemailer';
import {
    WELCOME_EMAIL_TEMPLATE,
    NEWS_SUMMARY_EMAIL_TEMPLATE,
    STOCK_ALERT_UPPER_EMAIL_TEMPLATE,
    STOCK_ALERT_LOWER_EMAIL_TEMPLATE,
} from "@/lib/nodemailer/templates";
import { formatPrice } from "@/lib/utils";

export const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.NODEMAILER_EMAIL!,
        pass: process.env.NODEMAILER_PASSWORD!,
    }
});

function assertEmailConfigured() {
    if (!process.env.NODEMAILER_EMAIL || !process.env.NODEMAILER_PASSWORD) {
        throw new Error('NODEMAILER_EMAIL and NODEMAILER_PASSWORD must be configured in .env');
    }
}

function getBaseUrl() {
    return process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000';
}

function getLogoAttachment() {
    return {
        filename: 'logo.png',
        path: path.join(process.cwd(), 'public', 'assets', 'images', 'logo.png'),
        cid: 'marketscope-logo',
    };
}

export const sendWelcomeEmail = async ({ email, name, intro }: WelcomeEmailData) => {
    assertEmailConfigured();

    const formattedIntro = intro.includes('<p')
        ? intro
        : `<p class="mobile-text" style="margin: 0 0 30px 0; font-size: 16px; line-height: 1.6; color: #CCDADC;">${intro}</p>`;

    const htmlTemplate = WELCOME_EMAIL_TEMPLATE
        .replaceAll('{{name}}', name)
        .replaceAll('{{intro}}', formattedIntro)
        .replaceAll('{{baseUrl}}', getBaseUrl());

    const mailOptions = {
        from: `"Market Scope" <${process.env.NODEMAILER_EMAIL}>`,
        to: email,
        subject: `Welcome to Market Scope - your stock market toolkit is ready!`,
        text: `Thanks for joining Market Scope, ${name}!`,
        html: htmlTemplate,
        attachments: [
            getLogoAttachment(),
            {
                filename: 'dashboard-preview.png',
                path: path.join(process.cwd(), 'public', 'assets', 'images', 'dashboard-preview.png'),
                cid: 'marketscope-dashboard-preview',
            },
        ],
    };

    await transporter.sendMail(mailOptions);
};

export const sendNewsSummaryEmail = async (
    { email, date, newsContent }: { email: string; date: string; newsContent: string }
): Promise<void> => {
    assertEmailConfigured();

    const htmlTemplate = NEWS_SUMMARY_EMAIL_TEMPLATE
        .replaceAll('{{date}}', date)
        .replaceAll('{{newsContent}}', newsContent)
        .replaceAll('{{baseUrl}}', getBaseUrl());

    const mailOptions = {
        from: `"Market Scope News" <${process.env.NODEMAILER_EMAIL}>`,
        to: email,
        subject: `📈 Market News Summary Today - ${date}`,
        text: `Today's market news summary from Market Scope (${date})`,
        html: htmlTemplate,
        attachments: [getLogoAttachment()],
    };

    await transporter.sendMail(mailOptions);
};

export const sendPriceAlertEmail = async ({
    email,
    symbol,
    company,
    currentPrice,
    targetPrice,
    alertType,
}: {
    email: string;
    symbol: string;
    company: string;
    currentPrice: number;
    targetPrice: number;
    alertType: 'upper' | 'lower';
}): Promise<void> => {
    assertEmailConfigured();

    const template =
        alertType === 'upper'
            ? STOCK_ALERT_UPPER_EMAIL_TEMPLATE
            : STOCK_ALERT_LOWER_EMAIL_TEMPLATE;

    const timestamp = new Date().toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'UTC',
    }) + ' UTC';

    const htmlTemplate = template
        .replaceAll('{{symbol}}', symbol)
        .replaceAll('{{company}}', company)
        .replaceAll('{{currentPrice}}', formatPrice(currentPrice))
        .replaceAll('{{targetPrice}}', formatPrice(targetPrice))
        .replaceAll('{{timestamp}}', timestamp)
        .replaceAll('{{baseUrl}}', getBaseUrl());

    const directionLabel = alertType === 'upper' ? 'rose above' : 'dropped below';

    await transporter.sendMail({
        from: `"Market Scope Alerts" <${process.env.NODEMAILER_EMAIL}>`,
        to: email,
        subject: `🔔 Price Alert: ${symbol} ${directionLabel} ${formatPrice(targetPrice)}`,
        text: `${symbol} (${company}) is now at ${formatPrice(currentPrice)}, which ${directionLabel} your target price of ${formatPrice(targetPrice)}.`,
        html: htmlTemplate,
        attachments: [getLogoAttachment()],
    });
};
