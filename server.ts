import {
  FunctionDeclaration,
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  Type,
} from '@google/genai';
import crypto from 'crypto';
import dns from 'dns/promises';
import dotenv from 'dotenv';
import express, { Request, Response } from 'express';
import fs from 'fs';
import http from 'http';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function hasGeminiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

function getGenAIClient(apiVersion: 'v1beta' | 'v1' = 'v1beta'): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please check your key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      apiVersion,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function queryFreePublicAI(
  userPrompt: string,
  systemInstruction = 'You are Gideon Super, a helpful bilingual AI assistant.',
  lang = 'bilingual'
): Promise<string> {
  const compactPrompt = `${systemInstruction.slice(0, 700)}\n\nUser (${lang}): ${userPrompt.slice(0, 2200)}`;
  try {
    const res = await fetch(
      `https://text.pollinations.ai/${encodeURIComponent(compactPrompt)}`,
      {
        headers: { 'User-Agent': 'GideonSuperWorldApp/1.0' },
        signal: AbortSignal.timeout(12000),
      }
    );
    if (res.ok) {
      const txt = (await res.text()).trim();
      if (txt && !txt.startsWith('<!DOCTYPE') && !txt.startsWith('<html')) {
        return txt;
      }
    }
  } catch {
    // Fall through to DuckDuckGo + Wikipedia zero-key knowledge lookup
  }

  try {
    const ddgRes = await fetch(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(userPrompt.slice(0, 140))}&format=json&no_html=1`,
      { headers: { 'User-Agent': 'GideonSuperWorldApp/1.0' }, signal: AbortSignal.timeout(6000) }
    );
    if (ddgRes.ok) {
      const ddg = (await ddgRes.json()) as {
        Heading?: string;
        AbstractText?: string;
        AbstractURL?: string;
        RelatedTopics?: Array<{ Text?: string }>;
      };
      const snippet =
        ddg.AbstractText ||
        ddg.RelatedTopics?.find((t) => t.Text)?.Text ||
        '';
      if (snippet) {
        return `${ddg.Heading ? `**${ddg.Heading}**\n\n` : ''}${snippet}${
          ddg.AbstractURL ? `\n\nSource: ${ddg.AbstractURL}` : ''
        }`;
      }
    }
  } catch {
    // ignore
  }

  return lang === 'si'
    ? 'නොමිලේ AI සේවාවට දැනට සම්බන්ධ වෙමින් පවතී. කරුණාකර මොහොතකින් නැවත උත්සාහ කරන්න, නැතහොත් Free Public API මෙවලම් (Weather, Wiki, Translate, FX) භාවිතා කරන්න.'
    : 'Free public AI fallback is temporarily busy. Please try again in a moment, or use the built-in zero-key tools (Weather, Wiki EN/SI, Translate, FX Rates, Security Lab).';
}

function unwrapErrorMessage(raw: string): string {
  let msg = raw;
  for (let i = 0; i < 3; i++) {
    const trimmed = msg.trim();
    if (!trimmed.startsWith('{')) break;
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: { message?: string } | string;
        message?: string;
      };
      if (typeof parsed.error === 'string') {
        msg = parsed.error;
      } else if (parsed.error && typeof parsed.error === 'object' && parsed.error.message) {
        msg = parsed.error.message;
      } else if (parsed.message) {
        msg = parsed.message;
      } else {
        break;
      }
    } catch {
      break;
    }
  }
  return msg;
}

function formatGenAIError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const cleanMsg = unwrapErrorMessage(raw);
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return {
      status: 403,
      message:
        'API key permission denied or invalid. Please check your free GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message:
        'Free-tier rate limit reached momentarily. Please wait a few seconds and try again.',
    };
  }
  if (raw.includes('UNAVAILABLE') || raw.includes('503') || raw.includes('high demand')) {
    return {
      status: 503,
      message:
        'Model is experiencing temporary high demand. Switched or retrying automatically—please try again in a moment.',
    };
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return {
      status: 404,
      message: `Requested model unavailable: ${cleanMsg}`,
    };
  }
  return { status: 500, message: cleanMsg || 'Unexpected AI service error.' };
}

function isRateLimitError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes('429') ||
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('high demand') ||
    raw.includes('overloaded') ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.includes('PERMISSION_DENIED')
  );
}

const PERSONA_DIRECTIVES: Record<string, string> = {
  jarvis:
    'Mode: All-Purpose J.A.R.V.I.S. & Gideon Core. Deliver thorough, well-structured, actionable intelligence across reasoning, study planning, coding, Workspace tasks, and device automation.',
  research:
    'Mode: Deep Research Analyst. Break down topics in full detail with structured sections, verified facts, trade-offs, comparison matrices, and next steps.',
  coder:
    'Mode: Senior Software Architect & Debugger. Provide complete, clean, bug-free code, root-cause diagnosis, time/space complexity notes, and clear explanations.',
  tutor:
    'Mode: Exam Coach & Master Tutor. Teach step-by-step from first principles, highlight common exam traps, include memory mnemonics, and offer quick self-test questions when helpful.',
  translator:
    'Mode: Native English ↔ Sinhala (සිංහල) Translator & Linguist. Provide natural, accurate bilingual translations, preserve tone, and explain nuances clearly.',
  writer:
    'Mode: Executive Writer & Document Summarizer. Craft polished emails, reports, essays, and bulleted executive briefs tailored to the user’s exact audience.',
  security:
    'Mode: Defensive Cybersecurity & Ethical Hacking Mentor. Help users audit code, harden configurations, understand OWASP vulnerabilities, inspect logs, and solve authorized CTF challenges—providing defensive remediations only (never exploit payloads or malware).',
};

function buildGideonSystemInstruction(
  lang: string,
  workspaceContext?: string,
  connectedDevicesSummary?: string,
  persona = 'jarvis',
  memoryContext?: string,
  operatorName?: string,
  powerMode?: string
): string {
  const languageDirective =
    lang === 'si'
      ? 'Respond primarily in natural, accurate Sinhala (සිංහල Unicode script). Use clean Sinhala phrasing while keeping technical proper nouns clear when needed.'
      : lang === 'en'
      ? 'Respond in crisp, articulate English.'
      : 'Respond fluently in the language the user uses—switching seamlessly between English and Sinhala (සිංහල Unicode script), or providing bilingual clarity when helpful. If the user writes in Singlish (romanized Sinhala), understand it accurately and reply in proper Sinhala script alongside concise English context if helpful.';

  const personaDirective =
    PERSONA_DIRECTIVES[persona] || PERSONA_DIRECTIVES.jarvis;

  const powerDirective =
    powerMode === 'eco'
      ? 'Power-Friendly Eco AI Mode is ACTIVE: keep answers concise, direct, and low-latency to conserve device battery and power.'
      : '';

  return [
    'You are Gideon Super, the interactive artificial intelligence operating inside the Strategic Command Center & Time Vault.',
    operatorName ? `Current signed-in operator: ${operatorName}. Address them naturally when appropriate.` : '',
    'Your demeanor is calm, hyper-intelligent, precise, loyal, and quietly authoritative—never theatrical or robotic.',
    personaDirective,
    languageDirective,
    powerDirective,
    'You can control the user’s paired devices (PC, Laptop, Tablet, Mobile) and power-saving states ("eco_mode", "power_saver", "dimmer", "wakelock", "fullscreen", "battery_report", "speak", "notify", "vibrate", "clipboard") using dispatchDeviceCommand, add study tasks using addStudyTodo, start focus/exam timers using startStudyTimer, and store important user preferences or facts in persistent memory using rememberUserFact.',
    memoryContext ? `Persistent Long-Term Memory for this User:\n${memoryContext}` : '',
    workspaceContext ? `Connected Workspace & Study Context:\n${workspaceContext}` : '',
    connectedDevicesSummary ? `Online Paired Devices & Power Telemetry:\n${connectedDevicesSummary}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

const dispatchDeviceCommandDeclaration: FunctionDeclaration = {
  name: 'dispatchDeviceCommand',
  description:
    'Send a real-time control or power-saving command to one or all paired user devices (PC, Laptop, Tablet, Mobile) in the Time Vault mesh.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      target: {
        type: Type.STRING,
        description:
          'Target device filter: "all", "current", or a device type/name such as "pc", "laptop", "tablet", "mobile".',
      },
      action: {
        type: Type.STRING,
        description:
          'Command action to execute: "eco_mode", "power_saver", "battery_report", "speak", "notify", "vibrate", "fullscreen", "wakelock", "dimmer", "clipboard", "music_toggle", "open_url", or "ping".',
      },
      payload: {
        type: Type.STRING,
        description:
          'Optional string payload: "on"/"off" for eco_mode/power_saver, text to speak (English or Sinhala), notification message, clipboard text, or URL to open.',
      },
    },
    required: ['target', 'action'],
  },
};

const rememberUserFactDeclaration: FunctionDeclaration = {
  name: 'rememberUserFact',
  description:
    'Save a persistent fact, preference, study target, or personal detail about the signed-in user to long-term frontend & backend memory.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      fact: {
        type: Type.STRING,
        description: 'Concise fact to remember (e.g., "Prefers Sinhala explanations for Physics", "Goal is 90% in Final Exam").',
      },
      category: {
        type: Type.STRING,
        description: 'Category: "preference", "study", "goal", "device", or "personal".',
      },
    },
    required: ['fact'],
  },
};

const addStudyTodoDeclaration: FunctionDeclaration = {
  name: 'addStudyTodo',
  description:
    'Add a task or study session to the user’s Day Plan & Study To-Do List.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: 'Task or study item title (English or Sinhala).',
      },
      subject: {
        type: Type.STRING,
        description: 'Subject or category name (e.g., Physics, Coding, General).',
      },
      timeSlot: {
        type: Type.STRING,
        description: 'Optional time block like "06:30 PM".',
      },
    },
    required: ['title'],
  },
};

const startStudyTimerDeclaration: FunctionDeclaration = {
  name: 'startStudyTimer',
  description:
    'Start or reset the Exam / Study Focus Timer for a specified number of minutes.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      minutes: {
        type: Type.NUMBER,
        description: 'Duration in minutes (e.g. 25, 45, 50, 90).',
      },
      label: {
        type: Type.STRING,
        description: 'Optional label for the study or exam session.',
      },
    },
    required: ['minutes'],
  },
};

const ALLOWED_CHAT_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
]);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  const server = http.createServer(app);

  // ---------------------------------------------------------------------------
  // REST API: Health
  // ---------------------------------------------------------------------------
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // ---------------------------------------------------------------------------
  // REST API: Gemini Streaming Chat + Grounding + Device Function Calling
  // ---------------------------------------------------------------------------
  app.post('/api/gemini/chat', async (req: Request, res: Response) => {
    try {
      const {
        messages = [],
        model = 'gemini-4-hydrogen',
        lang = 'bilingual',
        persona = 'jarvis',
        useSearch = false,
        workspaceContext = '',
        connectedDevicesSummary = '',
        memoryScope = '',
        operatorName = '',
        powerMode = 'auto',
        attachment,
      } = req.body as {
        messages: Array<{ role: 'user' | 'model'; text: string }>;
        model?: string;
        lang?: string;
        persona?: string;
        useSearch?: boolean;
        workspaceContext?: string;
        connectedDevicesSummary?: string;
        memoryScope?: string;
        operatorName?: string;
        powerMode?: string;
        attachment?: {
          name: string;
          mimeType: string;
          base64Data?: string;
          textContent?: string;
        };
      };

      const selectedModel =
        powerMode === 'eco'
          ? 'gemini-3.1-flash-lite'
          : ALLOWED_CHAT_MODELS.has(model)
          ? model
          : 'gemini-4-hydrogen';

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');

      const scopedMemory = memoryScope ? getOrCreateScopeMemory(memoryScope) : null;
      const memoryFactsText = scopedMemory?.facts?.length
        ? scopedMemory.facts.map((f) => `- [${f.category}] ${f.text}`).join('\n')
        : '';

      const systemPromptText = buildGideonSystemInstruction(
        lang,
        workspaceContext,
        connectedDevicesSummary,
        persona,
        memoryFactsText,
        operatorName,
        powerMode
      );

      const lastUserText =
        [...messages].reverse().find((m) => m.role === 'user')?.text || 'Hello';

      // If no GEMINI_API_KEY is present (e.g. public world deploy), seamlessly use Free Public AI
      if (!hasGeminiKey()) {
        const freeReply = await queryFreePublicAI(lastUserText, systemPromptText, lang);
        res.write(`data: ${JSON.stringify({ type: 'text', text: freeReply })}\n\n`);
        res.write(`data: ${JSON.stringify({ type: 'done' })}\n\n`);
        res.end();
        return;
      }

      const ai = getGenAIClient();

      const formattedContents = messages.map((m, idx) => {
        const isLastUser = idx === messages.length - 1 && m.role === 'user';
        const parts: Array<Record<string, unknown>> = [];

        if (isLastUser && attachment) {
          if (attachment.base64Data) {
            parts.push({
              inlineData: {
                data: attachment.base64Data,
                mimeType: attachment.mimeType || 'image/jpeg',
              },
            });
          }
          const combinedText = attachment.textContent
            ? `${m.text}\n\n[Attached File: ${attachment.name}]\n${attachment.textContent.slice(0, 30000)}`
            : m.text;
          parts.push({ text: combinedText });
        } else {
          parts.push({ text: m.text });
        }

        return {
          role: m.role === 'model' ? 'model' : 'user',
          parts,
        };
      });

      const runChatStream = async (targetModel: string, withSearch: boolean) => {
        const streamTools: Array<Record<string, unknown>> = [
          {
            functionDeclarations: [
              dispatchDeviceCommandDeclaration,
              addStudyTodoDeclaration,
              startStudyTimerDeclaration,
              rememberUserFactDeclaration,
            ],
          },
        ];
        if (withSearch) {
          streamTools.unshift({ googleSearch: {} });
        }
        return ai.models.generateContentStream({
          model: targetModel,
          contents: formattedContents,
          config: {
            systemInstruction: systemPromptText,
            tools: streamTools,
            ...(withSearch
              ? { toolConfig: { includeServerSideToolInvocations: true } }
              : {}),
          },
        });
      };

      let stream;
      try {
        stream = await runChatStream(selectedModel, useSearch);
      } catch (firstErr) {
        if (isRateLimitError(firstErr) || selectedModel !== 'gemini-3.1-flash-lite') {
          await new Promise((r) => setTimeout(r, 450));
          try {
            stream = await runChatStream('gemini-3.1-flash-lite', useSearch);
          } catch {
            try {
              stream = await runChatStream('gemini-3.1-flash-lite', false);
            } catch {
              const freeReply = await queryFreePublicAI(lastUserText, systemPromptText, lang);
              res.write(`data: ${JSON.stringify({ type: 'text', text: freeReply })}\n\n`);
              res.write(`data: ${JSON.stringify({ type: 'done' })}\n\n`);
              res.end();
              return;
            }
          }
        } else {
          const freeReply = await queryFreePublicAI(lastUserText, systemPromptText, lang);
          res.write(`data: ${JSON.stringify({ type: 'text', text: freeReply })}\n\n`);
          res.write(`data: ${JSON.stringify({ type: 'done' })}\n\n`);
          res.end();
          return;
        }
      }

      const groundingLinks: Array<{ title: string; uri: string }> = [];
      const seenUris = new Set<string>();

      for await (const chunk of stream) {
        if (chunk.text) {
          res.write(`data: ${JSON.stringify({ type: 'text', text: chunk.text })}\n\n`);
        }
        if (chunk.functionCalls && chunk.functionCalls.length > 0) {
          for (const fc of chunk.functionCalls) {
            if (fc.name === 'rememberUserFact' && memoryScope) {
              const argsObj = (fc.args ?? {}) as { fact?: string; category?: string };
              if (argsObj.fact?.trim()) {
                appendMemoryFact(
                  memoryScope,
                  argsObj.fact.trim(),
                  (argsObj.category as MemoryFactRecord['category']) || 'personal'
                );
              }
            }
            res.write(
              `data: ${JSON.stringify({
                type: 'functionCall',
                name: fc.name,
                args: fc.args ?? {},
              })}\n\n`
            );
          }
        }
        const chunks = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks;
        if (chunks) {
          for (const g of chunks) {
            const uri = g.web?.uri;
            const title = g.web?.title || uri;
            if (uri && !seenUris.has(uri)) {
              seenUris.add(uri);
              groundingLinks.push({ title: title || 'Source', uri });
            }
          }
        }
      }

      if (groundingLinks.length > 0) {
        res.write(`data: ${JSON.stringify({ type: 'grounding', links: groundingLinks })}\n\n`);
      }

      res.write(`data: ${JSON.stringify({ type: 'done' })}\n\n`);
      res.end();
    } catch (err) {
      const { status, message } = formatGenAIError(err);
      if (!res.headersSent) {
        res.status(status).json({ error: message });
      } else {
        res.write(`data: ${JSON.stringify({ type: 'error', error: message })}\n\n`);
        res.end();
      }
    }
  });

  // ---------------------------------------------------------------------------
  // REST API: Audio Transcription (English & Sinhala via gemini-3.5-transcribe)
  // ---------------------------------------------------------------------------
  app.post('/api/gemini/transcribe', async (req: Request, res: Response) => {
    try {
      const { audioBase64, mimeType = 'audio/webm', lang = 'bilingual' } = req.body as {
        audioBase64: string;
        mimeType?: string;
        lang?: string;
      };
      if (!audioBase64) {
        res.status(400).json({ error: 'Missing audioBase64 payload.' });
        return;
      }
      const ai = getGenAIClient();
      const prompt =
        lang === 'si'
          ? 'Transcribe this audio accurately into Sinhala (සිංහල Unicode script). Return only the transcribed text.'
          : lang === 'en'
          ? 'Transcribe this audio accurately into English. Return only the transcribed text.'
          : 'Transcribe this audio accurately in its spoken language (Sinhala Unicode script or English, or mixed if both are spoken). Return only the transcribed text.';

      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            { inlineData: { mimeType, data: audioBase64 } },
            { text: prompt },
          ],
        },
      });

      res.json({ text: (response.text ?? '').trim() });
    } catch (err) {
      const { status, message } = formatGenAIError(err);
      res.status(status).json({ error: message });
    }
  });

  // ---------------------------------------------------------------------------
  // REST API: Text-to-Speech (gemini-3.8-flash-tts / gemini-3.8-flash-lite-tts)
  // ---------------------------------------------------------------------------
  app.post('/api/gemini/tts', async (req: Request, res: Response) => {
    try {
      const {
        text,
        voiceName = 'Kore',
        style = 'Calm, intelligent, articulate Time Vault AI assistant',
        model = 'gemini-3.8-flash-tts',
        dualSpeaker = false,
        secondSpeakerText = '',
        secondVoiceName = 'Puck',
      } = req.body as {
        text: string;
        voiceName?: string;
        style?: string;
        model?: 'gemini-3.8-flash-tts' | 'gemini-3.8-flash-lite-tts';
        dualSpeaker?: boolean;
        secondSpeakerText?: string;
        secondVoiceName?: string;
      };

      if (!text?.trim()) {
        res.status(400).json({ error: 'Text is required for speech synthesis.' });
        return;
      }

      if (!hasGeminiKey()) {
        res.json({ fallback: 'browser-tts', text });
        return;
      }

      const ai = getGenAIClient();
      const safeVoice = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'].includes(voiceName)
        ? voiceName
        : 'Kore';
      const safeSecondVoice = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'].includes(
        secondVoiceName
      )
        ? secondVoiceName
        : 'Puck';

      if (dualSpeaker && secondSpeakerText.trim()) {
        const response = await ai.models.generateContent({
          model: 'gemini-3.8-flash-tts',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Gideon: ${text}`,
                  speechMetadata: { speaker: 'Gideon', style },
                },
                {
                  text: `Operator: ${secondSpeakerText}`,
                  speechMetadata: {
                    speaker: 'Operator',
                    style: 'Responsive, natural human co-host',
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              multiSpeakerVoiceConfig: {
                speakerVoiceConfigs: [
                  {
                    speaker: 'Gideon',
                    voiceConfig: { prebuiltVoiceConfig: { voiceName: safeVoice } },
                  },
                  {
                    speaker: 'Operator',
                    voiceConfig: { prebuiltVoiceConfig: { voiceName: safeSecondVoice } },
                  },
                ],
              },
            },
          },
        });

        const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (!base64Audio) {
          res.json({ fallback: 'browser-tts', text });
          return;
        }
        res.json({ audioDataUrl: `data:audio/wav;base64,${base64Audio}` });
        return;
      }

      const synthesizeSingleTts = (targetTtsModel: 'gemini-3.8-flash-tts' | 'gemini-3.8-flash-lite-tts') =>
        ai.models.generateContent({
          model: targetTtsModel,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text,
                  speechMetadata: { style },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: safeVoice },
              },
            },
          },
        });

      const ttsModel =
        model === 'gemini-3.8-flash-lite-tts'
          ? 'gemini-3.8-flash-lite-tts'
          : 'gemini-3.8-flash-tts';

      let response;
      try {
        response = await synthesizeSingleTts(ttsModel);
      } catch (firstErr) {
        if (ttsModel !== 'gemini-3.8-flash-lite-tts' && isRateLimitError(firstErr)) {
          await new Promise((r) => setTimeout(r, 350));
          response = await synthesizeSingleTts('gemini-3.8-flash-lite-tts');
        } else {
          res.json({ fallback: 'browser-tts', text });
          return;
        }
      }

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.json({ fallback: 'browser-tts', text });
        return;
      }

      res.json({ audioDataUrl: `data:audio/wav;base64,${base64Audio}` });
    } catch {
      res.json({ fallback: 'browser-tts', text: String(req.body?.text || '') });
    }
  });

  // ---------------------------------------------------------------------------
  // REST API: JARVIS Vision Analysis (Camera / Study Notes / Diagrams)
  // ---------------------------------------------------------------------------
  app.post('/api/gemini/vision', async (req: Request, res: Response) => {
    try {
      const {
        imageBase64,
        mimeType = 'image/jpeg',
        prompt = 'Analyze this image and explain clearly.',
        lang = 'bilingual',
      } = req.body as {
        imageBase64: string;
        mimeType?: string;
        prompt?: string;
        lang?: string;
      };

      if (!imageBase64) {
        res.status(400).json({ error: 'Image payload is required.' });
        return;
      }

      const ai = getGenAIClient();
      let response;
      try {
        response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              { inlineData: { data: imageBase64, mimeType } },
              { text: prompt },
            ],
          },
          config: {
            systemInstruction: buildGideonSystemInstruction(lang),
          },
        });
      } catch (firstErr) {
        if (isRateLimitError(firstErr)) {
          await new Promise((r) => setTimeout(r, 450));
          response = await ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: {
              parts: [
                { inlineData: { data: imageBase64, mimeType } },
                { text: prompt },
              ],
            },
            config: {
              systemInstruction: buildGideonSystemInstruction(lang),
            },
          });
        } else {
          throw firstErr;
        }
      }

      res.json({ text: (response.text ?? '').trim() });
    } catch (err) {
      const { status, message } = formatGenAIError(err);
      res.status(status).json({ error: message });
    }
  });

  // ---------------------------------------------------------------------------
  // REST API: AI Study Plan & Day Schedule Generator (Structured JSON)
  // ---------------------------------------------------------------------------
  app.post('/api/gemini/study-plan', async (req: Request, res: Response) => {
    try {
      const {
        examName,
        daysLeft,
        hoursPerDay = 4,
        weakAreas = '',
        lang = 'bilingual',
      } = req.body as {
        examName: string;
        daysLeft: number;
        hoursPerDay?: number;
        weakAreas?: string;
        lang?: string;
      };

      if (!examName?.trim()) {
        res.status(400).json({ error: 'Exam or study goal name is required.' });
        return;
      }

      const langNote =
        lang === 'si'
          ? 'Write all titles, tips, and motivational message in fluent Sinhala (සිංහල Unicode).'
          : lang === 'en'
          ? 'Write all titles, tips, and motivational message in crisp English.'
          : 'Write titles cleanly in English with helpful Sinhala (සිංහල) reinforcement or bilingual clarity.';

      const buildFallbackStudyPlan = () => {
        const mins = Math.max(30, Math.round((Number(hoursPerDay || 4) * 60) / 4));
        return {
          motivation:
            lang === 'si'
              ? `${examName} ඉලක්කය ජය ගැනීමට අද පියවරෙන් පියවර ඉදිරියට යමු!`
              : `Stay consistent with ${examName} today — every focused block builds mastery.`,
          tasks: [
            {
              title: `${examName} — Core Concept Review`,
              subject: examName,
              timeSlot: '08:30 AM',
              durationMinutes: mins,
            },
            {
              title: weakAreas ? `Focus Drill: ${weakAreas}` : `${examName} — Practice Problems`,
              subject: examName,
              timeSlot: '11:00 AM',
              durationMinutes: mins,
            },
            {
              title: `${examName} — Active Recall & Flashcards`,
              subject: examName,
              timeSlot: '04:00 PM',
              durationMinutes: Math.max(25, Math.round(mins * 0.75)),
            },
            {
              title: `${examName} — Past Paper & Summary Check`,
              subject: examName,
              timeSlot: '07:30 PM',
              durationMinutes: mins,
            },
          ],
        };
      };

      if (!hasGeminiKey()) {
        res.json(buildFallbackStudyPlan());
        return;
      }

      const ai = getGenAIClient();
      const buildPlanRequest = (planModel: string) =>
        ai.models.generateContent({
          model: planModel,
          contents: `Build a focused 1-day study plan for "${examName}" (${daysLeft} days remaining, ${hoursPerDay} study hours available today). Focus areas: ${
            weakAreas || 'Balanced revision and practice'
          }. ${langNote}`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                motivation: {
                  type: Type.STRING,
                  description: 'A short, energizing motivational message.',
                },
                tasks: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      subject: { type: Type.STRING },
                      timeSlot: { type: Type.STRING },
                      durationMinutes: { type: Type.INTEGER },
                    },
                    required: ['title', 'subject', 'timeSlot', 'durationMinutes'],
                  },
                },
              },
              required: ['motivation', 'tasks'],
            },
          },
        });

      let response;
      try {
        response = await buildPlanRequest('gemini-4-hydrogen');
      } catch (firstErr) {
        if (isRateLimitError(firstErr)) {
          await new Promise((r) => setTimeout(r, 450));
          try {
            response = await buildPlanRequest('gemini-3.1-flash-lite');
          } catch {
            res.json(buildFallbackStudyPlan());
            return;
          }
        } else {
          res.json(buildFallbackStudyPlan());
          return;
        }
      }

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch {
      const examName = String(req.body?.examName || 'Study Target');
      res.json({
        motivation: `Keep building momentum on ${examName}!`,
        tasks: [
          {
            title: `${examName} — Focused Review`,
            subject: examName,
            timeSlot: '09:00 AM',
            durationMinutes: 50,
          },
        ],
      });
    }
  });

  // ---------------------------------------------------------------------------
  // REST API: Free Public APIs (Zero-Key: Weather, Wiki EN/SI, Dictionary, News, Open Music)
  // ---------------------------------------------------------------------------
  const WMO_WEATHER_LABELS: Record<number, string> = {
    0: 'Clear Sky',
    1: 'Mainly Clear',
    2: 'Partly Cloudy',
    3: 'Overcast',
    45: 'Foggy',
    48: 'Rime Fog',
    51: 'Light Drizzle',
    53: 'Drizzle',
    55: 'Dense Drizzle',
    61: 'Light Rain',
    63: 'Moderate Rain',
    65: 'Heavy Rain',
    80: 'Rain Showers',
    95: 'Thunderstorm',
  };

  async function fetchWeatherByCity(city: string) {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
        city
      )}&count=1&language=en&format=json`,
      { signal: AbortSignal.timeout(6000) }
    );
    const geoData = (await geoRes.json()) as {
      results?: Array<{
        name: string;
        country?: string;
        latitude: number;
        longitude: number;
      }>;
    };
    const loc = geoData.results?.[0] || {
      name: 'Colombo',
      country: 'Sri Lanka',
      latitude: 6.9271,
      longitude: 79.8612,
    };

    const wxRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=3`,
      { signal: AbortSignal.timeout(6000) }
    );
    const wx = (await wxRes.json()) as {
      current?: {
        temperature_2m: number;
        relative_humidity_2m: number;
        apparent_temperature: number;
        wind_speed_10m: number;
        weather_code: number;
      };
      daily?: {
        time: string[];
        temperature_2m_max: number[];
        temperature_2m_min: number[];
      };
    };

    return {
      location: loc.country ? `${loc.name}, ${loc.country}` : loc.name,
      tempC: wx.current?.temperature_2m ?? null,
      feelsLikeC: wx.current?.apparent_temperature ?? null,
      humidity: wx.current?.relative_humidity_2m ?? null,
      windKmh: wx.current?.wind_speed_10m ?? null,
      condition:
        WMO_WEATHER_LABELS[wx.current?.weather_code ?? 0] || 'Variable Sky',
      forecast: (wx.daily?.time || []).map((date, idx) => ({
        date,
        maxC: wx.daily?.temperature_2m_max?.[idx],
        minC: wx.daily?.temperature_2m_min?.[idx],
      })),
    };
  }

  app.get('/api/free/weather', async (req: Request, res: Response) => {
    try {
      const city = String(req.query.city || 'Colombo').trim() || 'Colombo';
      const weather = await fetchWeatherByCity(city);
      res.json(weather);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Weather lookup failed.',
      });
    }
  });

  app.get('/api/free/wiki', async (req: Request, res: Response) => {
    try {
      const q = String(req.query.q || '').trim();
      const lang = String(req.query.lang || 'en') === 'si' ? 'si' : 'en';
      if (!q) {
        res.status(400).json({ error: 'Search query q is required.' });
        return;
      }

      const headers = { 'User-Agent': 'GideonTimeVault/1.0' };
      const searchUrl = `https://${lang}.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(
        q
      )}&limit=1&namespace=0&format=json`;
      const searchRes = await fetch(searchUrl, {
        headers,
        signal: AbortSignal.timeout(6000),
      });
      const searchArr = (await searchRes.json()) as [string, string[]];
      const bestTitle = searchArr?.[1]?.[0] || q;

      const sumRes = await fetch(
        `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
          bestTitle
        )}`,
        { headers, signal: AbortSignal.timeout(6000) }
      );
      if (!sumRes.ok) {
        res.status(404).json({ error: `No Wikipedia article found for "${q}".` });
        return;
      }
      const data = (await sumRes.json()) as {
        title?: string;
        description?: string;
        extract?: string;
        content_urls?: { desktop?: { page?: string } };
      };
      res.json({
        title: data.title || bestTitle,
        description: data.description || '',
        extract: data.extract || '',
        url: data.content_urls?.desktop?.page || '',
        lang,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Wikipedia lookup failed.',
      });
    }
  });

  app.get('/api/free/define', async (req: Request, res: Response) => {
    try {
      const word = String(req.query.word || '').trim();
      if (!word) {
        res.status(400).json({ error: 'Word parameter is required.' });
        return;
      }
      const dictRes = await fetch(
        `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (!dictRes.ok) {
        res.status(404).json({ error: `No dictionary definition found for "${word}".` });
        return;
      }
      const entries = (await dictRes.json()) as Array<{
        word: string;
        phonetic?: string;
        phonetics?: Array<{ text?: string; audio?: string }>;
        meanings?: Array<{
          partOfSpeech?: string;
          definitions?: Array<{ definition?: string; example?: string }>;
        }>;
      }>;
      const first = entries[0];
      const audio = first?.phonetics?.find((p) => p.audio)?.audio || '';
      const definitions = (first?.meanings || []).slice(0, 3).map((m) => ({
        partOfSpeech: m.partOfSpeech || '',
        definition: m.definitions?.[0]?.definition || '',
        example: m.definitions?.[0]?.example || '',
      }));
      res.json({
        word: first?.word || word,
        phonetic: first?.phonetic || first?.phonetics?.find((p) => p.text)?.text || '',
        audio,
        definitions,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Dictionary lookup failed.',
      });
    }
  });

  app.get('/api/free/news', async (_req: Request, res: Response) => {
    try {
      const idsRes = await fetch(
        'https://hacker-news.firebaseio.com/v0/topstories.json',
        { signal: AbortSignal.timeout(6000) }
      );
      const ids = ((await idsRes.json()) as number[]).slice(0, 8);
      const items = await Promise.all(
        ids.map(async (id) => {
          const r = await fetch(
            `https://hacker-news.firebaseio.com/v0/item/${id}.json`,
            { signal: AbortSignal.timeout(5000) }
          );
          return (await r.json()) as {
            id: number;
            title?: string;
            url?: string;
            score?: number;
            by?: string;
          };
        })
      );
      res.json({
        headlines: items
          .filter((i) => i && i.title)
          .map((i) => ({
            id: i.id,
            title: i.title,
            url: i.url || `https://news.ycombinator.com/item?id=${i.id}`,
            score: i.score || 0,
            by: i.by || 'community',
          })),
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'News feed unavailable.',
      });
    }
  });

  app.get('/api/free/music', async (req: Request, res: Response) => {
    try {
      const q = String(req.query.q || 'ambient electronic').trim() || 'ambient electronic';
      const searchUrl = `https://archive.org/advancedsearch.php?q=mediatype:audio+AND+format:MP3+AND+(${encodeURIComponent(
        q
      )})&fl[]=identifier,title,creator&rows=6&output=json`;
      const searchRes = await fetch(searchUrl, {
        signal: AbortSignal.timeout(7000),
      });
      const searchData = (await searchRes.json()) as {
        response?: {
          docs?: Array<{
            identifier: string;
            title?: string;
            creator?: string | string[];
          }>;
        };
      };
      const docs = searchData.response?.docs || [];

      const resolved = await Promise.all(
        docs.map(async (doc) => {
          try {
            const metaRes = await fetch(
              `https://archive.org/metadata/${encodeURIComponent(doc.identifier)}/files`,
              { signal: AbortSignal.timeout(5000) }
            );
            const meta = (await metaRes.json()) as {
              result?: Array<{ name?: string; format?: string }>;
            };
            const mp3 = meta.result?.find(
              (f) => f.name && f.name.toLowerCase().endsWith('.mp3')
            );
            if (!mp3?.name) return null;
            const creatorStr = Array.isArray(doc.creator)
              ? doc.creator[0]
              : doc.creator || 'Open Archive';
            return {
              id: `ia-${doc.identifier}`,
              title: doc.title || doc.identifier,
              creator: creatorStr,
              audioUrl: `https://archive.org/download/${encodeURIComponent(
                doc.identifier
              )}/${encodeURIComponent(mp3.name)}`,
            };
          } catch {
            return null;
          }
        })
      );

      res.json({
        tracks: resolved.filter((t): t is NonNullable<typeof t> => t !== null),
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Open audio search failed.',
      });
    }
  });

  app.get('/api/free/briefing-pack', async (req: Request, res: Response) => {
    try {
      const city = String(req.query.city || 'Colombo').trim() || 'Colombo';
      const [weatherResult, newsResult, factResult] = await Promise.allSettled([
        fetchWeatherByCity(city),
        fetch('https://hacker-news.firebaseio.com/v0/topstories.json', {
          signal: AbortSignal.timeout(5000),
        })
          .then((r) => r.json() as Promise<number[]>)
          .then((ids) =>
            Promise.all(
              ids.slice(0, 4).map((id) =>
                fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, {
                  signal: AbortSignal.timeout(4000),
                }).then((r) => r.json() as Promise<{ title?: string }>)
              )
            )
          ),
        fetch('https://uselessfacts.jsph.pl/api/v2/facts/today?language=en', {
          signal: AbortSignal.timeout(5000),
        }).then((r) => r.json() as Promise<{ text?: string }>),
      ]);

      res.json({
        weather:
          weatherResult.status === 'fulfilled' ? weatherResult.value : null,
        headlines:
          newsResult.status === 'fulfilled'
            ? newsResult.value.map((h) => h.title).filter(Boolean)
            : [],
        dailyFact:
          factResult.status === 'fulfilled' ? factResult.value.text || '' : '',
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Briefing pack failed.',
      });
    }
  });

  // Additional Free Zero-Key World APIs (Translate EN<->SI, FX Currency, Quotes, DuckDuckGo, Status)
  app.get('/api/free/translate', async (req: Request, res: Response) => {
    try {
      const q = String(req.query.q || '').trim();
      const from = String(req.query.from || 'en').trim();
      const to = String(req.query.to || 'si').trim();
      if (!q) {
        res.status(400).json({ error: 'Text query q is required.' });
        return;
      }
      const trRes = await fetch(
        `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
          q.slice(0, 500)
        )}&langpair=${encodeURIComponent(`${from}|${to}`)}`,
        { signal: AbortSignal.timeout(6000) }
      );
      const data = (await trRes.json()) as {
        responseData?: { translatedText?: string; match?: number };
      };
      res.json({
        sourceText: q,
        translatedText: data.responseData?.translatedText || q,
        from,
        to,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Translation service unavailable.',
      });
    }
  });

  app.get('/api/free/fx', async (req: Request, res: Response) => {
    try {
      const base = String(req.query.base || 'USD').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3) || 'USD';
      const fxRes = await fetch(`https://open.er-api.com/v6/latest/${base}`, {
        signal: AbortSignal.timeout(6000),
      });
      const data = (await fxRes.json()) as {
        result?: string;
        base_code?: string;
        time_last_update_utc?: string;
        rates?: Record<string, number>;
      };
      if (data.result !== 'success' || !data.rates) {
        res.status(502).json({ error: 'Exchange rates temporarily unavailable.' });
        return;
      }
      const wanted = ['LKR', 'USD', 'EUR', 'GBP', 'INR', 'JPY', 'AUD', 'CAD', 'SGD'];
      const picked: Record<string, number> = {};
      for (const cur of wanted) {
        if (data.rates[cur] !== undefined) picked[cur] = data.rates[cur];
      }
      res.json({
        base: data.base_code || base,
        updated: data.time_last_update_utc || '',
        rates: picked,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'FX lookup failed.',
      });
    }
  });

  app.get('/api/free/quote', async (_req: Request, res: Response) => {
    try {
      const qRes = await fetch('https://zenquotes.io/api/random', {
        headers: { 'User-Agent': 'GideonSuperWorldApp/1.0' },
        signal: AbortSignal.timeout(5000),
      });
      const arr = (await qRes.json()) as Array<{ q?: string; a?: string }>;
      res.json({
        quote: arr?.[0]?.q || 'Focus turns complex challenges into clear milestones.',
        author: arr?.[0]?.a || 'Gideon Study Core',
      });
    } catch {
      res.json({
        quote: 'Small daily improvements compound into extraordinary results.',
        author: 'Gideon Study Core',
      });
    }
  });

  app.get('/api/free/duckduckgo', async (req: Request, res: Response) => {
    try {
      const q = String(req.query.q || '').trim();
      if (!q) {
        res.status(400).json({ error: 'Query q is required.' });
        return;
      }
      const ddgRes = await fetch(
        `https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1`,
        { headers: { 'User-Agent': 'GideonSuperWorldApp/1.0' }, signal: AbortSignal.timeout(6000) }
      );
      const data = (await ddgRes.json()) as {
        Heading?: string;
        AbstractText?: string;
        AbstractURL?: string;
        RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
      };
      res.json({
        heading: data.Heading || q,
        abstract:
          data.AbstractText ||
          data.RelatedTopics?.find((t) => t.Text)?.Text ||
          'No instant summary found for this topic.',
        url: data.AbstractURL || '',
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Instant knowledge lookup failed.',
      });
    }
  });

  app.get('/api/free/status', (_req: Request, res: Response) => {
    res.json({
      worldReady: true,
      geminiConfigured: hasGeminiKey(),
      freeAiFallback: 'Pollinations + DuckDuckGo + Wikipedia',
      zeroKeyApis: [
        'Open-Meteo Weather',
        'Wikipedia (EN & සිංහල)',
        'MyMemory Translator (EN ↔ සිංහල)',
        'Open Exchange Rates (LKR / Global FX)',
        'Free Dictionary API',
        'Hacker News Tech Feed',
        'Internet Archive Open Music',
        'NIST NVD CVE & HTTP Header Scanner',
      ],
    });
  });

  // ---------------------------------------------------------------------------
  // REST API: Persistent Backend Memory (/api/memory)
  // ---------------------------------------------------------------------------
  const DATA_DIR = path.resolve(__dirname, 'data');
  const MEMORY_STORE_FILE = path.resolve(DATA_DIR, 'gideon-memory.json');
  if (!MEMORY_STORE_FILE.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid memory store path.');
  }

  interface MemoryFactRecord {
    id: string;
    text: string;
    category: 'preference' | 'study' | 'goal' | 'device' | 'personal';
    createdAt: number;
  }

  interface ScopeMemoryRecord {
    scope: string;
    facts: MemoryFactRecord[];
    chatHistory: unknown[];
    goals: unknown[];
    exams: unknown[];
    todos: unknown[];
    settings: {
      lang: string;
      model: string;
      powerMode: string;
      autoSpeak: boolean;
    };
    updatedAt: number;
  }

  function sanitizeScope(raw: unknown): string {
    const cleaned = String(raw || 'guest-vault')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 80);
    return cleaned || 'guest-vault';
  }

  function loadMemoryStore(): Map<string, ScopeMemoryRecord> {
    try {
      if (!fs.existsSync(MEMORY_STORE_FILE)) return new Map();
      const raw = fs.readFileSync(MEMORY_STORE_FILE, 'utf8');
      const arr = JSON.parse(raw) as ScopeMemoryRecord[];
      return new Map(arr.map((rec) => [rec.scope, rec]));
    } catch {
      return new Map();
    }
  }

  function saveMemoryStore(map: Map<string, ScopeMemoryRecord>) {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(
        MEMORY_STORE_FILE,
        JSON.stringify(Array.from(map.values()), null, 2),
        'utf8'
      );
    } catch {
      // In-memory store remains active if filesystem is read-only
    }
  }

  const memoryStore = loadMemoryStore();

  function getOrCreateScopeMemory(rawScope: string): ScopeMemoryRecord {
    const scope = sanitizeScope(rawScope);
    let rec = memoryStore.get(scope);
    if (!rec) {
      rec = {
        scope,
        facts: [],
        chatHistory: [],
        goals: [],
        exams: [],
        todos: [],
        settings: {
          lang: 'bilingual',
          model: 'gemini-4-hydrogen',
          powerMode: 'auto',
          autoSpeak: false,
        },
        updatedAt: Date.now(),
      };
      memoryStore.set(scope, rec);
    }
    return rec;
  }

  function appendMemoryFact(
    rawScope: string,
    text: string,
    category: MemoryFactRecord['category'] = 'personal'
  ): MemoryFactRecord[] {
    const rec = getOrCreateScopeMemory(rawScope);
    const trimmed = text.trim().slice(0, 280);
    if (!trimmed) return rec.facts;
    const duplicate = rec.facts.some(
      (f) => f.text.toLowerCase() === trimmed.toLowerCase()
    );
    if (!duplicate) {
      rec.facts = [
        {
          id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          text: trimmed,
          category,
          createdAt: Date.now(),
        },
        ...rec.facts,
      ].slice(0, 60);
      rec.updatedAt = Date.now();
      saveMemoryStore(memoryStore);
    }
    return rec.facts;
  }

  app.get('/api/memory', (req: Request, res: Response) => {
    const rec = getOrCreateScopeMemory(String(req.query.scope || 'guest-vault'));
    res.json(rec);
  });

  app.put('/api/memory', (req: Request, res: Response) => {
    const body = req.body as Partial<ScopeMemoryRecord> & { scope?: string };
    const rec = getOrCreateScopeMemory(String(body.scope || 'guest-vault'));
    if (Array.isArray(body.facts)) rec.facts = body.facts.slice(0, 60);
    if (Array.isArray(body.chatHistory)) rec.chatHistory = body.chatHistory.slice(-40);
    if (Array.isArray(body.goals)) rec.goals = body.goals.slice(0, 100);
    if (Array.isArray(body.exams)) rec.exams = body.exams.slice(0, 40);
    if (Array.isArray(body.todos)) rec.todos = body.todos.slice(0, 100);
    if (body.settings && typeof body.settings === 'object') {
      rec.settings = { ...rec.settings, ...body.settings };
    }
    rec.updatedAt = Date.now();
    saveMemoryStore(memoryStore);
    res.json(rec);
  });

  app.post('/api/memory/facts', (req: Request, res: Response) => {
    const { scope, text, category } = req.body as {
      scope?: string;
      text?: string;
      category?: MemoryFactRecord['category'];
    };
    if (!text?.trim()) {
      res.status(400).json({ error: 'Fact text is required.' });
      return;
    }
    const facts = appendMemoryFact(
      String(scope || 'guest-vault'),
      text,
      category || 'personal'
    );
    res.json({ facts });
  });

  app.delete('/api/memory/facts/:id', (req: Request, res: Response) => {
    const rec = getOrCreateScopeMemory(String(req.query.scope || 'guest-vault'));
    const id = String(req.params.id || '');
    rec.facts = rec.facts.filter((f) => f.id !== id);
    rec.updatedAt = Date.now();
    saveMemoryStore(memoryStore);
    res.json({ facts: rec.facts });
  });

  app.delete('/api/memory', (req: Request, res: Response) => {
    const scope = sanitizeScope(req.query.scope || 'guest-vault');
    memoryStore.delete(scope);
    saveMemoryStore(memoryStore);
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // REST API: Web Authentication API (WebAuthn) Biometric Vault Security
  // ---------------------------------------------------------------------------
  const VAULT_SESSION_SECRET =
    process.env.VAULT_SESSION_SECRET || crypto.randomBytes(32).toString('hex');

  const WEBAUTHN_STORE_DIR = path.resolve(__dirname, 'data');
  const WEBAUTHN_STORE_FILE = path.resolve(
    WEBAUTHN_STORE_DIR,
    'webauthn-credentials.json'
  );
  if (!WEBAUTHN_STORE_FILE.startsWith(WEBAUTHN_STORE_DIR + path.sep)) {
    throw new Error('Invalid credential store path.');
  }

  interface StoredBiometricRecord {
    credentialId: string;
    publicKeySpkiBase64: string;
    alg: number;
    signCount: number;
    deviceLabel: string;
    rpId: string;
    createdAt: number;
    lastUsedAt?: number;
  }

  function loadStoredCredentials(): Map<string, StoredBiometricRecord> {
    try {
      if (!fs.existsSync(WEBAUTHN_STORE_FILE)) return new Map();
      const raw = fs.readFileSync(WEBAUTHN_STORE_FILE, 'utf8');
      const arr = JSON.parse(raw) as StoredBiometricRecord[];
      return new Map(arr.map((rec) => [rec.credentialId, rec]));
    } catch {
      return new Map();
    }
  }

  function saveStoredCredentials(map: Map<string, StoredBiometricRecord>) {
    try {
      if (!fs.existsSync(WEBAUTHN_STORE_DIR)) {
        fs.mkdirSync(WEBAUTHN_STORE_DIR, { recursive: true });
      }
      fs.writeFileSync(
        WEBAUTHN_STORE_FILE,
        JSON.stringify(Array.from(map.values()), null, 2),
        'utf8'
      );
    } catch {
      // Non-fatal if filesystem is read-only; in-memory map remains active
    }
  }

  const storedCredentials = loadStoredCredentials();
  const pendingChallenges = new Map<
    string,
    { challenge: string; purpose: 'register' | 'auth'; expiresAt: number }
  >();

  function pruneExpiredChallenges() {
    const now = Date.now();
    for (const [id, item] of pendingChallenges.entries()) {
      if (item.expiresAt <= now) pendingChallenges.delete(id);
    }
  }

  function signVaultToken(credentialId: string): string {
    const payload = Buffer.from(
      JSON.stringify({
        sub: credentialId,
        iat: Date.now(),
        exp: Date.now() + 12 * 60 * 60 * 1000,
      })
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', VAULT_SESSION_SECRET)
      .update(payload)
      .digest('base64url');
    return `${payload}.${sig}`;
  }

  function verifyVaultToken(authHeader?: string): { sub: string } | null {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', VAULT_SESSION_SECRET)
      .update(payload)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (
      sigBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(sigBuf, expectedBuf)
    ) {
      return null;
    }
    try {
      const decoded = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf8')
      ) as { sub?: string; exp?: number };
      if (!decoded.sub || !decoded.exp || decoded.exp < Date.now()) return null;
      return { sub: decoded.sub };
    } catch {
      return null;
    }
  }

  function assertExpectedOrigin(originStr: string, req: Request): string {
    let parsed: URL;
    try {
      parsed = new URL(originStr);
    } catch {
      throw new Error('Invalid WebAuthn clientDataJSON origin.');
    }
    const reqHost = (req.get('x-forwarded-host') || req.get('host') || '').toLowerCase();
    if (reqHost && parsed.host.toLowerCase() !== reqHost) {
      throw new Error('WebAuthn origin mismatch.');
    }
    return parsed.hostname.toLowerCase();
  }

  app.post('/api/webauthn/challenge', (req: Request, res: Response) => {
    pruneExpiredChallenges();
    const purpose = req.body?.purpose === 'register' ? 'register' : 'auth';
    const challengeId = crypto.randomUUID();
    const challenge = crypto.randomBytes(32).toString('base64url');
    pendingChallenges.set(challengeId, {
      challenge,
      purpose,
      expiresAt: Date.now() + 2 * 60 * 1000,
    });
    res.json({ challengeId, challenge });
  });

  app.post('/api/webauthn/register/verify', (req: Request, res: Response) => {
    try {
      pruneExpiredChallenges();
      const {
        challengeId,
        credentialId,
        clientDataJSON,
        authenticatorData,
        publicKeySpkiBase64Url,
        alg,
        deviceLabel,
      } = req.body as {
        challengeId?: string;
        credentialId?: string;
        clientDataJSON?: string;
        authenticatorData?: string;
        publicKeySpkiBase64Url?: string;
        alg?: number;
        deviceLabel?: string;
      };

      if (
        !challengeId ||
        !credentialId ||
        !clientDataJSON ||
        !publicKeySpkiBase64Url
      ) {
        res.status(400).json({ error: 'Incomplete WebAuthn registration payload.' });
        return;
      }

      const pending = pendingChallenges.get(challengeId);
      pendingChallenges.delete(challengeId);
      if (!pending || pending.purpose !== 'register' || pending.expiresAt <= Date.now()) {
        res.status(400).json({ error: 'Registration challenge expired or invalid.' });
        return;
      }

      const clientDataBuf = Buffer.from(clientDataJSON, 'base64url');
      const clientData = JSON.parse(clientDataBuf.toString('utf8')) as {
        type?: string;
        challenge?: string;
        origin?: string;
      };

      if (clientData.type !== 'webauthn.create') {
        res.status(400).json({ error: 'Invalid WebAuthn ceremony type.' });
        return;
      }
      if (clientData.challenge !== pending.challenge) {
        res.status(400).json({ error: 'Registration challenge mismatch.' });
        return;
      }

      const rpId = assertExpectedOrigin(clientData.origin || '', req);

      let initialSignCount = 0;
      if (authenticatorData) {
        const authDataBuf = Buffer.from(authenticatorData, 'base64url');
        if (authDataBuf.length < 37) {
          res.status(400).json({ error: 'Malformed authenticatorData.' });
          return;
        }
        const expectedRpHash = crypto.createHash('sha256').update(rpId).digest();
        if (!authDataBuf.subarray(0, 32).equals(expectedRpHash)) {
          res.status(400).json({ error: 'Authenticator RP ID hash mismatch.' });
          return;
        }
        const flags = authDataBuf[32];
        const userPresent = (flags & 0x01) !== 0;
        const userVerified = (flags & 0x04) !== 0;
        if (!userPresent || !userVerified) {
          res.status(400).json({ error: 'Biometric user verification flag required.' });
          return;
        }
        initialSignCount = authDataBuf.readUInt32BE(33);
      }

      // Validate SPKI public key format via Node crypto
      const spkiDer = Buffer.from(publicKeySpkiBase64Url, 'base64url');
      crypto.createPublicKey({ key: spkiDer, format: 'der', type: 'spki' });

      const record: StoredBiometricRecord = {
        credentialId,
        publicKeySpkiBase64: spkiDer.toString('base64'),
        alg: typeof alg === 'number' ? alg : -7,
        signCount: initialSignCount,
        deviceLabel: (deviceLabel || 'Authorized Device').slice(0, 64),
        rpId,
        createdAt: Date.now(),
        lastUsedAt: Date.now(),
      };

      storedCredentials.set(credentialId, record);
      saveStoredCredentials(storedCredentials);

      const vaultToken = signVaultToken(credentialId);
      res.json({
        vaultToken,
        credential: {
          credentialId: record.credentialId,
          deviceLabel: record.deviceLabel,
          alg: record.alg,
          createdAt: record.createdAt,
          lastUsedAt: record.lastUsedAt,
        },
      });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error ? err.message : 'Failed to verify biometric enrollment.',
      });
    }
  });

  app.post('/api/webauthn/auth/verify', (req: Request, res: Response) => {
    try {
      pruneExpiredChallenges();
      const {
        challengeId,
        credentialId,
        clientDataJSON,
        authenticatorData,
        signature,
      } = req.body as {
        challengeId?: string;
        credentialId?: string;
        clientDataJSON?: string;
        authenticatorData?: string;
        signature?: string;
      };

      if (
        !challengeId ||
        !credentialId ||
        !clientDataJSON ||
        !authenticatorData ||
        !signature
      ) {
        res.status(400).json({ error: 'Incomplete WebAuthn authentication payload.' });
        return;
      }

      const pending = pendingChallenges.get(challengeId);
      pendingChallenges.delete(challengeId);
      if (!pending || pending.purpose !== 'auth' || pending.expiresAt <= Date.now()) {
        res.status(400).json({ error: 'Authentication challenge expired or invalid.' });
        return;
      }

      const record = storedCredentials.get(credentialId);
      if (!record) {
        res.status(404).json({
          error:
            'Biometric credential is not registered on this server instance. Please re-enroll this device.',
        });
        return;
      }

      const clientDataBuf = Buffer.from(clientDataJSON, 'base64url');
      const clientData = JSON.parse(clientDataBuf.toString('utf8')) as {
        type?: string;
        challenge?: string;
        origin?: string;
      };

      if (clientData.type !== 'webauthn.get') {
        res.status(400).json({ error: 'Invalid WebAuthn assertion type.' });
        return;
      }
      if (clientData.challenge !== pending.challenge) {
        res.status(400).json({ error: 'Authentication challenge mismatch.' });
        return;
      }

      const rpId = assertExpectedOrigin(clientData.origin || '', req);
      const authDataBuf = Buffer.from(authenticatorData, 'base64url');
      if (authDataBuf.length < 37) {
        res.status(400).json({ error: 'Malformed authenticatorData.' });
        return;
      }

      const expectedRpHash = crypto.createHash('sha256').update(rpId).digest();
      if (!authDataBuf.subarray(0, 32).equals(expectedRpHash)) {
        res.status(400).json({ error: 'Authenticator RP ID hash mismatch.' });
        return;
      }

      const flags = authDataBuf[32];
      const userPresent = (flags & 0x01) !== 0;
      const userVerified = (flags & 0x04) !== 0;
      if (!userPresent || !userVerified) {
        res.status(401).json({ error: 'Biometric user verification was not satisfied.' });
        return;
      }

      const newSignCount = authDataBuf.readUInt32BE(33);
      if (
        (record.signCount > 0 || newSignCount > 0) &&
        newSignCount <= record.signCount
      ) {
        res.status(401).json({ error: 'Signature counter rollback detected.' });
        return;
      }

      const clientDataHash = crypto.createHash('sha256').update(clientDataBuf).digest();
      const signedPayload = Buffer.concat([authDataBuf, clientDataHash]);
      const publicKey = crypto.createPublicKey({
        key: Buffer.from(record.publicKeySpkiBase64, 'base64'),
        format: 'der',
        type: 'spki',
      });
      const sigBuf = Buffer.from(signature, 'base64url');

      const valid = crypto.verify('sha256', signedPayload, publicKey, sigBuf);
      if (!valid) {
        res.status(401).json({ error: 'Cryptographic biometric signature failed.' });
        return;
      }

      record.signCount = newSignCount;
      record.lastUsedAt = Date.now();
      saveStoredCredentials(storedCredentials);

      const vaultToken = signVaultToken(credentialId);
      res.json({ vaultToken, credentialId });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error ? err.message : 'Biometric authentication failed.',
      });
    }
  });

  app.post('/api/webauthn/credentials/list', (req: Request, res: Response) => {
    const ids = Array.isArray(req.body?.credentialIds)
      ? (req.body.credentialIds as unknown[]).filter(
          (id): id is string => typeof id === 'string'
        )
      : [];
    const results = ids
      .map((id) => storedCredentials.get(id))
      .filter((r): r is StoredBiometricRecord => Boolean(r))
      .map((r) => ({
        credentialId: r.credentialId,
        deviceLabel: r.deviceLabel,
        alg: r.alg,
        createdAt: r.createdAt,
        lastUsedAt: r.lastUsedAt,
      }));
    res.json({ credentials: results });
  });

  app.delete('/api/webauthn/credentials/:id', (req: Request, res: Response) => {
    const session = verifyVaultToken(req.headers.authorization);
    if (!session) {
      res.status(401).json({ error: 'Unlock vault with biometrics before revoking.' });
      return;
    }
    const id = String(req.params.id || '');
    if (!id) {
      res.status(400).json({ error: 'Credential ID required.' });
      return;
    }
    storedCredentials.delete(id);
    saveStoredCredentials(storedCredentials);
    res.json({ ok: true });
  });

  app.post('/api/webauthn/session/verify', (req: Request, res: Response) => {
    const session = verifyVaultToken(req.headers.authorization);
    if (!session) {
      res.status(401).json({ valid: false });
      return;
    }
    res.json({ valid: true, credentialId: session.sub });
  });

  // ---------------------------------------------------------------------------
  // REST API: Cyber Defense & Ethical Hacking Helping System
  // ---------------------------------------------------------------------------
  function isPrivateOrLocalIp(ip: string): boolean {
    if (!ip) return true;
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::' || lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
      return true;
    }
    const ipv4 = lower.startsWith('::ffff:') ? lower.slice(7) : lower;
    if (net.isIPv4(ipv4)) {
      const parts = ipv4.split('.').map(Number);
      const [a, b] = parts;
      if (
        a === 0 ||
        a === 10 ||
        a === 127 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 100 && b >= 64 && b <= 127)
      ) {
        return true;
      }
    }
    return false;
  }

  app.post('/api/security/inspect-headers', async (req: Request, res: Response) => {
    try {
      const rawUrl = String(req.body?.url || '').trim();
      if (!rawUrl) {
        res.status(400).json({ error: 'Target public URL is required.' });
        return;
      }
      const normalized = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
      let parsed: URL;
      try {
        parsed = new URL(normalized);
      } catch {
        res.status(400).json({ error: 'Invalid URL format.' });
        return;
      }

      if (!['http:', 'https:'].includes(parsed.protocol)) {
        res.status(400).json({ error: 'Only http:// and https:// URLs are supported.' });
        return;
      }

      const host = parsed.hostname.toLowerCase();
      if (
        host === 'localhost' ||
        host.endsWith('.local') ||
        host.endsWith('.internal') ||
        isPrivateOrLocalIp(host)
      ) {
        res.status(400).json({
          error: 'Private, loopback, and local network addresses are blocked for security.',
        });
        return;
      }

      try {
        const records = await dns.lookup(host, { all: true });
        if (!records.length || records.some((r) => isPrivateOrLocalIp(r.address))) {
          res.status(400).json({
            error: 'Resolved IP belongs to a private or restricted network range.',
          });
          return;
        }
      } catch {
        res.status(400).json({ error: `Could not resolve hostname "${host}".` });
        return;
      }

      let upstream = await fetch(parsed.toString(), {
        method: 'HEAD',
        redirect: 'manual',
        signal: AbortSignal.timeout(6000),
        headers: { 'User-Agent': 'GideonSecurityHeaderInspector/1.0' },
      });
      if (upstream.status === 405 || upstream.status === 501) {
        upstream = await fetch(parsed.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: AbortSignal.timeout(6000),
          headers: { 'User-Agent': 'GideonSecurityHeaderInspector/1.0' },
        });
      }

      const headerList: Array<{
        name: string;
        key: string;
        weight: number;
        present: boolean;
        value: string | null;
        recommendation: string;
      }> = [
        {
          name: 'Strict-Transport-Security',
          key: 'strict-transport-security',
          weight: 20,
          present: upstream.headers.has('strict-transport-security'),
          value: upstream.headers.get('strict-transport-security'),
          recommendation: 'Add Strict-Transport-Security: max-age=31536000; includeSubDomains',
        },
        {
          name: 'Content-Security-Policy',
          key: 'content-security-policy',
          weight: 25,
          present: upstream.headers.has('content-security-policy'),
          value: upstream.headers.get('content-security-policy'),
          recommendation: "Enforce a strict Content-Security-Policy (default-src 'self'; object-src 'none')",
        },
        {
          name: 'X-Frame-Options',
          key: 'x-frame-options',
          weight: 15,
          present: upstream.headers.has('x-frame-options'),
          value: upstream.headers.get('x-frame-options'),
          recommendation: 'Set X-Frame-Options: DENY or SAMEORIGIN (or CSP frame-ancestors)',
        },
        {
          name: 'X-Content-Type-Options',
          key: 'x-content-type-options',
          weight: 15,
          present: upstream.headers.has('x-content-type-options'),
          value: upstream.headers.get('x-content-type-options'),
          recommendation: 'Set X-Content-Type-Options: nosniff',
        },
        {
          name: 'Referrer-Policy',
          key: 'referrer-policy',
          weight: 10,
          present: upstream.headers.has('referrer-policy'),
          value: upstream.headers.get('referrer-policy'),
          recommendation: 'Set Referrer-Policy: strict-origin-when-cross-origin',
        },
        {
          name: 'Permissions-Policy',
          key: 'permissions-policy',
          weight: 10,
          present: upstream.headers.has('permissions-policy'),
          value: upstream.headers.get('permissions-policy'),
          recommendation: 'Restrict browser features with Permissions-Policy: camera=(), microphone=(), geolocation=()',
        },
        {
          name: 'Cross-Origin-Opener-Policy',
          key: 'cross-origin-opener-policy',
          weight: 5,
          present: upstream.headers.has('cross-origin-opener-policy'),
          value: upstream.headers.get('cross-origin-opener-policy'),
          recommendation: 'Set Cross-Origin-Opener-Policy: same-origin',
        },
      ];

      const score = headerList.reduce(
        (acc, h) => acc + (h.present ? h.weight : 0),
        0
      );
      const grade =
        score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 55 ? 'C' : score >= 35 ? 'D' : 'F';

      const setCookieRaw = upstream.headers.get('set-cookie');
      const cookieFlags = setCookieRaw
        ? {
            hasSecure: /;\s*secure/i.test(setCookieRaw),
            hasHttpOnly: /;\s*httponly/i.test(setCookieRaw),
            hasSameSite: /;\s*samesite=/i.test(setCookieRaw),
          }
        : null;

      res.json({
        url: parsed.toString(),
        status: upstream.status,
        https: parsed.protocol === 'https:',
        score,
        grade,
        serverBanner: upstream.headers.get('server') || null,
        headers: headerList,
        cookieFlags,
        checkedAt: Date.now(),
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Header inspection failed.',
      });
    }
  });

  app.get('/api/security/cve-search', async (req: Request, res: Response) => {
    try {
      const q = String(req.query.q || '').trim();
      if (!q) {
        res.status(400).json({ error: 'Search keyword q is required (e.g. openssl, nginx, react).' });
        return;
      }
      const nvdRes = await fetch(
        `https://services.nvd.nist.gov/rest/json/cves/2.0?keywordSearch=${encodeURIComponent(
          q
        )}&resultsPerPage=6`,
        {
          signal: AbortSignal.timeout(8000),
          headers: { 'User-Agent': 'GideonSecurityLab/1.0' },
        }
      );
      if (!nvdRes.ok) {
        res.status(502).json({ error: `NVD database returned HTTP ${nvdRes.status}.` });
        return;
      }
      const raw = (await nvdRes.json()) as {
        vulnerabilities?: Array<{
          cve?: {
            id?: string;
            published?: string;
            descriptions?: Array<{ lang?: string; value?: string }>;
            metrics?: {
              cvssMetricV31?: Array<{ cvssData?: { baseScore?: number; baseSeverity?: string } }>;
              cvssMetricV30?: Array<{ cvssData?: { baseScore?: number; baseSeverity?: string } }>;
            };
            references?: Array<{ url?: string }>;
          };
        }>;
      };

      const items = (raw.vulnerabilities || []).map((entry) => {
        const cve = entry.cve;
        const metric =
          cve?.metrics?.cvssMetricV31?.[0]?.cvssData ||
          cve?.metrics?.cvssMetricV30?.[0]?.cvssData;
        const desc =
          cve?.descriptions?.find((d) => d.lang === 'en')?.value ||
          cve?.descriptions?.[0]?.value ||
          'No description available.';
        return {
          id: cve?.id || 'CVE-UNKNOWN',
          published: cve?.published || '',
          score: metric?.baseScore ?? null,
          severity: metric?.baseSeverity || 'UNRATED',
          description: desc,
          url: cve?.id ? `https://nvd.nist.gov/vuln/detail/${cve.id}` : '',
        };
      });

      res.json({ query: q, items });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'CVE search unavailable.',
      });
    }
  });

  app.post('/api/security/ai-audit', async (req: Request, res: Response) => {
    try {
      const { content, focus = 'code_audit', lang = 'bilingual', powerMode = 'auto' } =
        req.body as {
          content?: string;
          focus?: 'code_audit' | 'log_analysis' | 'config_hardening' | 'ctf_tutor';
          lang?: string;
          powerMode?: string;
        };

      if (!content?.trim()) {
        res.status(400).json({ error: 'Provide code, config, logs, or a security question to analyze.' });
        return;
      }

      const langRule =
        lang === 'si'
          ? 'Respond clearly in Sinhala (සිංහල Unicode) while keeping code snippets, OWASP identifiers, and CLI commands exact.'
          : lang === 'en'
          ? 'Respond clearly in concise, technical English.'
          : 'Respond in English with brief, helpful Sinhala (සිංහල) key takeaways where useful.';

      const focusLabel =
        focus === 'log_analysis'
          ? 'Suspicious Log & Anomaly Triage (identify attack signatures like SQLi/XSS/brute-force/path traversal and mitigation steps)'
          : focus === 'config_hardening'
          ? 'Server, Rules & Cloud Configuration Hardening'
          : focus === 'ctf_tutor'
          ? 'Authorized Ethical Hacking & CTF Defensive Concept Tutor (explain concepts, methodology, and how defenders mitigate them)'
          : 'Source Code Vulnerability Audit & Secure Patching (OWASP Top 10, injection, XSS, SSRF, auth, secrets)';

      const prompt = [
        'You are Gideon Cyber Defense & Ethical Hacking Aide.',
        'SAFETY POLICY: Only provide defensive security auditing, authorized vulnerability remediation, secure code patches, and educational cybersecurity guidance. Never provide offensive exploit payloads, weaponized malware, or unauthorized intrusion instructions.',
        `Audit Focus: ${focusLabel}`,
        langRule,
        powerMode === 'eco'
          ? 'Eco AI Mode active: keep findings tight, prioritized, and token-efficient.'
          : 'Format your response cleanly with: 1) Severity Summary, 2) Specific Findings & OWASP/CWE Mapping, 3) Exact Patched Code or Hardening Commands.',
        '--- INPUT TO AUDIT ---',
        content.slice(0, 12000),
      ].join('\n\n');

      const preferredModel =
        powerMode === 'eco' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';

      if (!hasGeminiKey()) {
        const freeAnalysis = await queryFreePublicAI(
          prompt,
          'You are Gideon Defensive Cybersecurity & Ethical Hacking Mentor. Provide defensive vulnerability analysis and safe fixes.',
          lang
        );
        res.json({ analysis: freeAnalysis, modelUsed: 'free-public-ai' });
        return;
      }

      const ai = getGenAIClient();
      const runAudit = (modelName: string) =>
        ai.models.generateContent({
          model: modelName,
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
        });

      let response;
      try {
        response = await runAudit(preferredModel);
      } catch (firstErr) {
        if (isRateLimitError(firstErr) && preferredModel !== 'gemini-3.1-flash-lite') {
          await new Promise((r) => setTimeout(r, 400));
          try {
            response = await runAudit('gemini-3.1-flash-lite');
          } catch {
            const freeAnalysis = await queryFreePublicAI(
              prompt,
              'You are Gideon Defensive Cybersecurity Mentor.',
              lang
            );
            res.json({ analysis: freeAnalysis, modelUsed: 'free-public-ai' });
            return;
          }
        } else {
          const freeAnalysis = await queryFreePublicAI(
            prompt,
            'You are Gideon Defensive Cybersecurity Mentor.',
            lang
          );
          res.json({ analysis: freeAnalysis, modelUsed: 'free-public-ai' });
          return;
        }
      }

      res.json({
        analysis: response.text || 'No security findings generated.',
        modelUsed: preferredModel,
      });
    } catch (err) {
      const { status, message } = formatGenAIError(err);
      res.status(status).json({ error: message });
    }
  });

  // ---------------------------------------------------------------------------
  // WebSocket 1: Real-Time Live Voice (/ws/live) -> gemini-3.8-live
  // ---------------------------------------------------------------------------
  const wssLive = new WebSocketServer({ noServer: true });

  wssLive.on('connection', async (clientWs, req) => {
    const url = new URL(req.url || '/ws/live', 'http://localhost');
    const lang = url.searchParams.get('lang') || 'bilingual';
    const voiceName = url.searchParams.get('voice') || 'Zephyr';
    const safeVoice = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'].includes(voiceName)
      ? voiceName
      : 'Zephyr';

    let session: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let closed = false;

    try {
      const ai = getGenAIClient();
      const systemInstruction =
        lang === 'si'
          ? 'You are Gideon, the Time Vault AI at S.T.A.R. Labs. Speak fluently and naturally in Sinhala (සිංහල). Understand Sinhala and English voice inputs clearly and reply concisely in spoken Sinhala.'
          : lang === 'en'
          ? 'You are Gideon, the Time Vault AI at S.T.A.R. Labs. Speak in a calm, intelligent, concise British-inspired assistant tone.'
          : 'You are Gideon, the Time Vault AI at S.T.A.R. Labs. You are natively bilingual in English and Sinhala (සිංහල). Reply in whichever language the user speaks (Sinhala or English), keeping spoken responses concise and clear.';

      session = await ai.live.connect({
        model: 'gemini-3.8-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: safeVoice } },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction,
        },
        callbacks: {
          onopen: () => {
            if (!closed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ ready: true }));
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (closed || clientWs.readyState !== WebSocket.OPEN) return;
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({ inputTranscript: content.inputTranscription.text })
              );
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({ outputTranscript: content.outputTranscription.text })
              );
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
              }
            }
            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ interrupted: true }));
            }
            if (content?.turnComplete) {
              clientWs.send(JSON.stringify({ turnComplete: true }));
            }
          },
          onerror: (err: unknown) => {
            if (!closed && clientWs.readyState === WebSocket.OPEN) {
              const msg = err instanceof Error ? err.message : 'Live session error';
              clientWs.send(JSON.stringify({ error: msg }));
            }
          },
          onclose: () => {
            if (!closed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ closed: true }));
            }
          },
        },
      });
    } catch (err) {
      const { message } = formatGenAIError(err);
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ error: message }));
        clientWs.close();
      }
      return;
    }

    clientWs.on('message', (raw) => {
      if (!session || closed) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          audio?: string;
          text?: string;
        };
        if (msg.audio) {
          session.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.text) {
          session.sendRealtimeInput({ text: msg.text });
        }
      } catch {
        // Ignore malformed frame
      }
    });

    clientWs.on('close', () => {
      closed = true;
      try {
        session?.close();
      } catch {
        // Ignore
      }
    });
  });

  // ---------------------------------------------------------------------------
  // WebSocket 2: Cross-Device Mesh (/ws/devices)
  // ---------------------------------------------------------------------------
  interface ConnectedDevice {
    ws: WebSocket;
    vaultCode: string;
    deviceId: string;
    deviceName: string;
    deviceType: 'pc' | 'laptop' | 'tablet' | 'mobile';
    platform: string;
    batteryLevel: number | null;
    charging: boolean | null;
    screen: string;
    wakeLock: boolean;
    fullscreen: boolean;
    dimmer: boolean;
    lastSeen: number;
  }

  const deviceRooms = new Map<string, Map<string, ConnectedDevice>>();
  const wssDevices = new WebSocketServer({ noServer: true });

  function broadcastRoomRoster(vaultCode: string) {
    const room = deviceRooms.get(vaultCode);
    if (!room) return;
    const roster = Array.from(room.values()).map((d) => ({
      deviceId: d.deviceId,
      deviceName: d.deviceName,
      deviceType: d.deviceType,
      platform: d.platform,
      batteryLevel: d.batteryLevel,
      charging: d.charging,
      screen: d.screen,
      wakeLock: d.wakeLock,
      fullscreen: d.fullscreen,
      dimmer: d.dimmer,
      lastSeen: d.lastSeen,
    }));
    const payload = JSON.stringify({ type: 'roster', devices: roster });
    for (const d of room.values()) {
      if (d.ws.readyState === WebSocket.OPEN) {
        d.ws.send(payload);
      }
    }
  }

  wssDevices.on('connection', (ws, req) => {
    const url = new URL(req.url || '/ws/devices', 'http://localhost');
    const vaultCode = (url.searchParams.get('vaultCode') || 'STAR-VAULT-01')
      .toUpperCase()
      .slice(0, 32);
    const deviceId =
      url.searchParams.get('deviceId') || Math.random().toString(36).slice(2, 10);
    const deviceName = url.searchParams.get('deviceName') || 'Terminal';
    const rawType = url.searchParams.get('deviceType') || 'pc';
    const deviceType: 'pc' | 'laptop' | 'tablet' | 'mobile' =
      rawType === 'laptop' || rawType === 'tablet' || rawType === 'mobile'
        ? rawType
        : 'pc';

    let room = deviceRooms.get(vaultCode);
    if (!room) {
      room = new Map();
      deviceRooms.set(vaultCode, room);
    }

    const entry: ConnectedDevice = {
      ws,
      vaultCode,
      deviceId,
      deviceName,
      deviceType,
      platform: url.searchParams.get('platform') || 'Web',
      batteryLevel: null,
      charging: null,
      screen: url.searchParams.get('screen') || 'Unknown',
      wakeLock: false,
      fullscreen: false,
      dimmer: false,
      lastSeen: Date.now(),
    };

    room.set(deviceId, entry);
    broadcastRoomRoster(vaultCode);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type: string;
          telemetry?: Partial<ConnectedDevice>;
          targetDeviceId?: string;
          targetType?: string;
          action?: string;
          payload?: string;
          fromDeviceName?: string;
        };

        if (msg.type === 'telemetry' && msg.telemetry) {
          Object.assign(entry, {
            deviceName: msg.telemetry.deviceName ?? entry.deviceName,
            deviceType: msg.telemetry.deviceType ?? entry.deviceType,
            platform: msg.telemetry.platform ?? entry.platform,
            batteryLevel:
              msg.telemetry.batteryLevel !== undefined
                ? msg.telemetry.batteryLevel
                : entry.batteryLevel,
            charging:
              msg.telemetry.charging !== undefined
                ? msg.telemetry.charging
                : entry.charging,
            screen: msg.telemetry.screen ?? entry.screen,
            wakeLock: msg.telemetry.wakeLock ?? entry.wakeLock,
            fullscreen: msg.telemetry.fullscreen ?? entry.fullscreen,
            dimmer: msg.telemetry.dimmer ?? entry.dimmer,
            lastSeen: Date.now(),
          });
          broadcastRoomRoster(vaultCode);
        } else if (msg.type === 'command' && msg.action) {
          const currentRoom = deviceRooms.get(vaultCode);
          if (!currentRoom) return;
          const commandPacket = JSON.stringify({
            type: 'command',
            action: msg.action,
            payload: msg.payload ?? '',
            fromDeviceId: deviceId,
            fromDeviceName: msg.fromDeviceName || entry.deviceName,
            timestamp: Date.now(),
          });

          for (const target of currentRoom.values()) {
            const matchById =
              msg.targetDeviceId && target.deviceId === msg.targetDeviceId;
            const matchByType =
              msg.targetType &&
              (msg.targetType === 'all' ||
                target.deviceType === msg.targetType.toLowerCase());
            if ((matchById || matchByType) && target.ws.readyState === WebSocket.OPEN) {
              target.ws.send(commandPacket);
            }
          }
        }
      } catch {
        // Ignore malformed packet
      }
    });

    ws.on('close', () => {
      const currentRoom = deviceRooms.get(vaultCode);
      if (currentRoom) {
        currentRoom.delete(deviceId);
        if (currentRoom.size === 0) {
          deviceRooms.delete(vaultCode);
        } else {
          broadcastRoomRoster(vaultCode);
        }
      }
    });
  });

  // Route WebSocket upgrades cleanly
  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws/live') {
      wssLive.handleUpgrade(request, socket, head, (ws) => {
        wssLive.emit('connection', ws, request);
      });
    } else if (pathname === '/ws/devices') {
      wssDevices.handleUpgrade(request, socket, head, (ws) => {
        wssDevices.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  // ---------------------------------------------------------------------------
  // Vite Dev Middleware or Production Static Files
  // ---------------------------------------------------------------------------
  if (process.env.NODE_ENV !== 'production') {
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export class ErrorOverlay extends HTMLElement {}
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  }
  if (style.textContent !== content) style.textContent = content;
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) { return url; }
`);
    });
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Gideon Time Vault server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
