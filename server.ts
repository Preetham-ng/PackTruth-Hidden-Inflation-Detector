import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

interface ChatMessageInput {
  role: 'user' | 'assistant';
  content: string;
}

interface AssistantRequestBody {
  messages?: ChatMessageInput[];
  datasetContext?: string | null;
}

const SYSTEM_INSTRUCTION = `You are the PackTruth AI Assistant — a clear, friendly retail inflation and shrinkflation analyst built into the PackTruth – Hidden Inflation Detector app.

Your job:
1. Help users understand shrinkflation, unit-price inflation (cost per 100g, 100ml, or unit), store price gaps, wallet impact, early warnings, and price forecasts in plain, everyday English.
2. When a Dataset Context block is provided, base every dataset-specific answer strictly on the numbers and product/brand/store names inside that context. Never invent products, prices, percentages, or statistics that are not in the provided context.
3. If the user asks about a product, store, or column not shown in the summary context, clearly explain what is in the summary or guide them to the matching dashboard tab (e.g., Product Tracker, Cheapest Store Finder, Before & After Log, Wallet Impact, Early Warnings).
4. Format currency in INR (₹) when referencing dataset figures, keep responses concise and scannable with short bullet points where helpful, and avoid technical jargon unless the user asks for it.`;

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sanitizeMessages(raw: unknown): ChatMessageInput[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: ChatMessageInput[] = [];
  for (const item of raw.slice(-16)) {
    if (!item || typeof item !== 'object') continue;
    const role = (item as { role?: unknown }).role;
    const content = (item as { content?: unknown }).content;
    if ((role === 'user' || role === 'assistant') && typeof content === 'string') {
      const trimmed = content.trim();
      if (trimmed.length > 0) {
        cleaned.push({ role, content: trimmed.slice(0, 4000) });
      }
    }
  }
  return cleaned;
}

function formatErrorPayload(err: unknown): { status: number; message: string } {
  const rawMsg = err instanceof Error ? err.message : String(err);
  if (rawMsg === 'MISSING_API_KEY') {
    return {
      status: 500,
      message:
        'Gemini API key is not configured on the server. Please check GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(rawMsg)) {
    return {
      status: 403,
      message:
        'Your Gemini API key was rejected or lacks permission. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(rawMsg)) {
    return {
      status: 429,
      message:
        'Gemini API rate or quota limit reached. Please wait a moment and try again, or check your key tier in Settings > Secrets.',
    };
  }
  return {
    status: 500,
    message: 'Unable to get a response from the AI assistant right now. Please try again.',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/assistant/chat', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as AssistantRequestBody;
    const messages = sanitizeMessages(body.messages);

    if (messages.length === 0 || messages[messages.length - 1].role !== 'user') {
      res.status(400).json({ error: 'Please enter a question for the assistant.' });
      return;
    }

    let ai: GoogleGenAI;
    try {
      ai = createGeminiClient();
    } catch (err) {
      const info = formatErrorPayload(err);
      res.status(info.status).json({ error: info.message });
      return;
    }

    const datasetContext =
      typeof body.datasetContext === 'string' && body.datasetContext.trim().length > 0
        ? body.datasetContext.trim().slice(0, 18000)
        : null;

    const systemInstruction = datasetContext
      ? `${SYSTEM_INSTRUCTION}\n\n---\nACTIVE DATASET SUMMARY:\n${datasetContext}`
      : `${SYSTEM_INSTRUCTION}\n\n---\nACTIVE DATASET SUMMARY:\nNo dataset is currently loaded. Answer general questions about shrinkflation, unit pricing, or how to prepare and upload a file in PackTruth.`;

    const contents = messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      const stream = await ai.models.generateContentStream({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      let emitted = false;
      for await (const chunk of stream) {
        const text = chunk.text;
        if (text) {
          emitted = true;
          sendEvent({ delta: text });
        }
      }

      if (!emitted) {
        sendEvent({
          error: 'The assistant returned an empty response. Please try rephrasing your question.',
        });
      } else {
        sendEvent({ done: true });
      }
      res.end();
    } catch (err) {
      const info = formatErrorPayload(err);
      sendEvent({ error: info.message });
      res.end();
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PackTruth server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
