import { headers } from 'next/headers';
import { auth } from '@/lib/better-auth/auth';
import { connectToDatabase } from '@/database/mongoose';
import { ChatSession, type BuddyChartSpec } from '@/database/models/chat.model';
import { BUDDY_TOOL_DECLARATIONS, executeBuddyTool } from '@/lib/buddy/tools';

const GEMINI_MODEL = 'gemini-flash-lite-latest';

const TOOL_LABELS: Record<string, string> = {
  get_stock_overview: 'Fetching live quote, fundamentals & technicals',
  predict_stock_price: 'Running 30-day ARIMA prediction & SHAP/LIME attribution',
  get_stock_news_and_sentiment: 'Analyzing financial news & sentiment',
  compare_stocks: 'Comparing stocks & risk metrics',
  analyze_portfolio_and_backtest: 'Running portfolio risk analysis & historical backtest',
  get_user_watchlist_and_alerts: 'Loading your watchlist & price alerts',
  search_stocks: 'Searching stock symbols',
};

function buildSystemInstruction(stockContext?: string) {
  return `You are **Buddy**, an intelligent AI financial research assistant for **Market Scope** (MarketScope AI).

Current UTC timestamp: ${new Date().toISOString()}
${stockContext ? `Active Stock Context: ${stockContext} (if the user asks about "this stock" or doesn't specify a ticker, use ${stockContext}).` : ''}

CRITICAL RULES:
1. NEVER fabricate financial prices, metrics, P/E ratios, news headlines, or prediction numbers. Always call the appropriate tool(s) to retrieve real data from Market Scope's backend.
2. You are a **financial research assistant, NOT an autonomous trading bot**. Never execute trades or claim that predictions are guaranteed financial outcomes. Always include a brief, clear research disclaimer when presenting forecasts or investment analysis.
3. Present your analysis using clean, structured **Markdown**:
   - Use **headings**, **bullet points**, and **Markdown tables** for metrics, comparisons, and SHAP/LIME feature attributions.
   - Cite **sources and timestamps** returned by the tools.
   - When explaining ARIMA predictions, clearly break down the **SHAP/LIME-style local feature attributions** (7-day rolling momentum, AR lag pull, differencing/volatility damping) and report the RMSE score.
   - Support multi-step reasoning: if a user asks for a full research report or comparison + prediction, call multiple tools as needed.
4. Keep responses insightful, accurate, and easy to scan.`;
}

interface GeminiPart {
  text?: string;
  functionCall?: {
    name: string;
    args?: Record<string, unknown>;
    id?: string;
  };
  functionResponse?: {
    name: string;
    response: { result: unknown };
  };
  thoughtSignature?: string;
}

interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

async function callGemini(
  contents: GeminiContent[],
  systemInstruction: string
): Promise<{ parts: GeminiPart[]; finishReason?: string }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY is not configured');

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(
      apiKey
    )}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents,
        tools: [{ functionDeclarations: BUDDY_TOOL_DECLARATIONS }],
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini API error ${res.status}: ${errText}`);
  }

  const json = await res.json();
  const candidate = json?.candidates?.[0];
  return {
    parts: candidate?.content?.parts ?? [],
    finishReason: candidate?.finishReason,
  };
}

export async function POST(req: Request) {
  const encoder = new TextEncoder();

  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user?.id) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const body = await req.json();
    const messageText = typeof body?.message === 'string' ? body.message.trim() : '';
    const sessionIdInput = typeof body?.sessionId === 'string' ? body.sessionId : undefined;
    const stockContextInput =
      typeof body?.stockContext === 'string' && body.stockContext.trim()
        ? body.stockContext.trim().toUpperCase()
        : undefined;

    if (!messageText) {
      return new Response(JSON.stringify({ error: 'Message is required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    await connectToDatabase();

    let chatDoc = sessionIdInput
      ? await ChatSession.findOne({ _id: sessionIdInput, userId: session.user.id })
      : null;

    if (!chatDoc) {
      const autoTitle =
        messageText.length > 48 ? `${messageText.slice(0, 48).trim()}...` : messageText;
      chatDoc = await ChatSession.create({
        userId: session.user.id,
        title: autoTitle,
        stockContext: stockContextInput,
        messages: [],
      });
    } else if (stockContextInput && chatDoc.stockContext !== stockContextInput) {
      chatDoc.stockContext = stockContextInput;
    }

    const userMsgId = crypto.randomUUID();
    chatDoc.messages.push({
      id: userMsgId,
      role: 'user',
      content: messageText,
      createdAt: new Date(),
    });

    if (chatDoc.messages.length === 1 && chatDoc.title === 'New Research Chat') {
      chatDoc.title =
        messageText.length > 48 ? `${messageText.slice(0, 48).trim()}...` : messageText;
    }

    await chatDoc.save();

    // Build conversational history (last 12 messages)
    const historySlice = chatDoc.messages.slice(-12);
    const geminiContents: GeminiContent[] = historySlice.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    const activeContext = stockContextInput || chatDoc.stockContext;
    const systemInstruction = buildSystemInstruction(activeContext);
    const sessionId = String(chatDoc._id);
    const sessionTitle = chatDoc.title;

    const stream = new ReadableStream({
      async start(controller) {
        const sendEvent = (payload: Record<string, unknown>) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        };

        try {
          sendEvent({ type: 'session', sessionId, title: sessionTitle });

          const toolsUsed: string[] = [];
          const charts: BuddyChartSpec[] = [];
          const sourcesSet = new Set<string>();
          let finalText = '';

          // Multi-step tool-calling loop (up to 4 iterations)
          for (let step = 0; step < 4; step++) {
            const response = await callGemini(geminiContents, systemInstruction);
            const fnCalls = response.parts.filter((p) => Boolean(p.functionCall));

            if (fnCalls.length === 0) {
              finalText = response.parts
                .map((p) => p.text || '')
                .join('')
                .trim();
              break;
            }

            // Preserve full model parts (including thoughtSignature)
            geminiContents.push({
              role: 'model',
              parts: response.parts,
            });

            const toolResponseParts: GeminiPart[] = [];

            for (const part of fnCalls) {
              const fn = part.functionCall!;
              const toolName = fn.name;
              const toolArgs = fn.args ?? {};
              const symbolTag =
                typeof toolArgs.symbol === 'string'
                  ? ` (${toolArgs.symbol.toUpperCase()})`
                  : Array.isArray(toolArgs.symbols)
                    ? ` (${toolArgs.symbols.join(', ')})`
                    : '';

              sendEvent({
                type: 'status',
                text: `${TOOL_LABELS[toolName] || `Running ${toolName}`}${symbolTag}...`,
              });

              if (!toolsUsed.includes(toolName)) {
                toolsUsed.push(toolName);
              }

              const result = await executeBuddyTool(toolName, toolArgs);
              if (result.chart) charts.push(result.chart);
              if (result.source) sourcesSet.add(result.source);

              toolResponseParts.push({
                functionResponse: {
                  name: toolName,
                  response: { result: result.data },
                },
              });
            }

            geminiContents.push({
              role: 'user',
              parts: toolResponseParts,
            });
          }

          if (!finalText) {
            finalText =
              'I retrieved the market data, but could not synthesize a complete response. Please try asking again.';
          }

          const sources = Array.from(sourcesSet);
          sendEvent({
            type: 'meta',
            sessionId,
            toolsUsed,
            charts,
            sources,
          });

          // Stream final Markdown in smooth chunks
          const chunkSize = 28;
          for (let i = 0; i < finalText.length; i += chunkSize) {
            sendEvent({
              type: 'chunk',
              text: finalText.slice(i, i + chunkSize),
            });
            await new Promise((r) => setTimeout(r, 8));
          }

          const assistantMsgId = crypto.randomUUID();
          await ChatSession.updateOne(
            { _id: sessionId },
            {
              $push: {
                messages: {
                  id: assistantMsgId,
                  role: 'assistant',
                  content: finalText,
                  toolsUsed,
                  charts,
                  sources,
                  createdAt: new Date(),
                },
              },
            }
          );

          sendEvent({
            type: 'done',
            messageId: assistantMsgId,
            sessionId,
            title: sessionTitle,
          });
        } catch (err) {
          console.error('Buddy stream error:', err);
          sendEvent({
            type: 'error',
            error: err instanceof Error ? err.message : 'Buddy failed to generate a response.',
          });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    });
  } catch (err) {
    console.error('POST /api/buddy/chat error:', err);
    return new Response(JSON.stringify({ error: 'Internal server error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
