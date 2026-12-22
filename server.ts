import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

// Load public Firebase projectId for stateless ID token verification (requires no IAM role)
let firebaseProjectId = '';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  const parsedCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: unknown };
  if (typeof parsedCfg.projectId === 'string') {
    firebaseProjectId = parsedCfg.projectId.trim();
  }
} catch {
  firebaseProjectId = '';
}

const adminApp = firebaseProjectId
  ? getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseProjectId })
  : null;
const adminAuth = adminApp ? getAuth(adminApp) : null;

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_BODY_KEYS = new Set(['imageBase64', 'mimeType', 'maxObjects']);
const ALLOWED_CHAT_KEYS = new Set(['message', 'history', 'sceneSummary']);
const MAX_CHAT_MESSAGE_LENGTH = 320;
const MAX_CHAT_HISTORY_TURNS = 8;
const MAX_CHAT_TURN_LENGTH = 360;
const MAX_SCENE_SUMMARY_LENGTH = 1200;
const MAX_BASE64_LENGTH = 1_200_000; // ~900 KB decoded binary image max
const MAX_DECODED_BYTES = 900_000;
const MAX_OBJECTS = 16;

// Bounded per-IP and per-user sliding-window rate limiters
const ipRateHistory = new Map<string, number[]>();
const userRateHistory = new Map<string, number[]>();
const chatUserRateHistory = new Map<string, number[]>();
const RATE_WINDOW_MS = 10_000;
const IP_RATE_MAX_REQUESTS = 15;
const USER_RATE_MAX_REQUESTS = 8;
const CHAT_USER_RATE_MAX_REQUESTS = 10;

function checkRateLimit(
  store: Map<string, number[]>,
  key: string,
  maxRequests: number,
): { limited: boolean; retryAfterSec: number } {
  const now = Date.now();
  const prev = store.get(key) ?? [];
  const recent = prev.filter((ts) => now - ts < RATE_WINDOW_MS);

  if (recent.length >= maxRequests) {
    store.set(key, recent);
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((RATE_WINDOW_MS - (now - oldest)) / 1000));
    return { limited: true, retryAfterSec };
  }

  recent.push(now);
  store.set(key, recent);

  if (store.size > 500) {
    for (const [k, times] of store.entries()) {
      if (times.every((t) => now - t > RATE_WINDOW_MS * 2)) {
        store.delete(k);
      }
    }
  }
  return { limited: false, retryAfterSec: 0 };
}

function isSameOrigin(req: Request): boolean {
  const originHeader = req.get('origin');
  if (!originHeader) return true; // Non-browser clients still require Bearer auth token
  try {
    const originHost = new URL(originHeader).host.toLowerCase();
    const forwardedHost = (req.get('x-forwarded-host') ?? '').split(',')[0].trim().toLowerCase();
    const hostHeader = (req.get('host') ?? '').trim().toLowerCase();
    return (
      (Boolean(forwardedHost) && originHost === forwardedHost) ||
      (Boolean(hostHeader) && originHost === hostHeader)
    );
  } catch {
    return false;
  }
}

function matchesImageMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (buf.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buf[0] === 0x52 &&
      buf[1] === 0x49 &&
      buf[2] === 0x46 &&
      buf[3] === 0x46 &&
      buf[8] === 0x57 &&
      buf[9] === 0x45 &&
      buf[10] === 0x42 &&
      buf[11] === 0x50
    );
  }
  return false;
}

function extractBearerToken(req: Request): string | null {
  const header = req.get('authorization');
  if (!header) return null;
  const match = /^Bearer\s+([A-Za-z0-9\-_=]+\.[A-Za-z0-9\-_=]+\.[A-Za-z0-9\-_=]+)$/.exec(
    header.trim(),
  );
  return match ? match[1] : null;
}

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

interface DetectedItemOutput {
  label: string;
  confidence: number;
  box_2d: [number, number, number, number];
}

function sanitizeObjects(raw: unknown, maxObjects = MAX_OBJECTS): DetectedItemOutput[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: DetectedItemOutput[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawLabel = typeof obj.label === 'string' ? obj.label.trim().toLowerCase() : '';
    if (!rawLabel || rawLabel.length > 48 || !/^[a-z0-9\s\-/()]+$/.test(rawLabel)) continue;

    const rawConf =
      typeof obj.confidence === 'number' && Number.isFinite(obj.confidence)
        ? Math.max(0, Math.min(1, obj.confidence))
        : 0.72;

    if (!Array.isArray(obj.box_2d) || obj.box_2d.length !== 4) continue;
    const coords = obj.box_2d.map((n) => (typeof n === 'number' && Number.isFinite(n) ? n : NaN));
    if (coords.some((n) => Number.isNaN(n))) continue;

    const ymin = Math.max(0, Math.min(1000, coords[0]));
    const xmin = Math.max(0, Math.min(1000, coords[1]));
    const ymax = Math.max(0, Math.min(1000, coords[2]));
    const xmax = Math.max(0, Math.min(1000, coords[3]));
    if (xmax - xmin < 12 || ymax - ymin < 12) continue;

    cleaned.push({
      label: rawLabel,
      confidence: rawConf,
      box_2d: [ymin, xmin, ymax, xmax],
    });

    if (cleaned.length >= maxObjects) break;
  }

  return cleaned;
}

const VISION_SYSTEM_PROMPT = `You are a precision real-time object detector inside an accessibility app for blind and low-vision users.
Detect EVERY clearly visible physical object in the image, INCLUDING small handheld items AND soft/household items:
- Writing/desk items: pen, pencil, marker, highlighter, eraser, notebook, paper, scissors, ruler, tape, stapler
- Bedding/soft items: pillow, cushion, blanket, comforter, duvet, bedsheet, towel, rug, curtain, clothing, shirt, jacket, backpack, bag
- Everyday essentials: keys, wallet, charger, cable, glasses, sunglasses, watch, headphones, earbuds, remote control, phone, water bottle, mug, cup, plate, bowl, spoon, fork, medicine bottle, tissues, soap, toothbrush
- Furniture & hazards: person, chair, desk, table, bed, sofa, door, doorway, stairs, window, lamp, light switch, fan, shoe, slipper, car, bicycle, dog, cat, obstacle

Rules:
1. Only list objects you can genuinely see in the image — never guess or invent unseen items.
2. Give concise, plain everyday names (e.g. "pen", "pillow", "blanket", "keys", "charger").
3. Provide tight normalized bounding boxes box_2d as [ymin, xmin, ymax, xmax] scaled from 0 to 1000.
4. Return a realistic confidence between 0.45 and 0.99.
5. Prioritize closest, largest, and most safety-relevant objects first.
6. Do NOT identify specific people or claim exact numeric ages or exact distances.`;

const VISION_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    objects: {
      type: 'array',
      description: 'Visible objects ordered by importance and proximity.',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string', description: 'Short everyday object name (e.g. pen, pillow, blanket).' },
          confidence: { type: 'number', description: 'Detection confidence from 0 to 1.' },
          box_2d: {
            type: 'array',
            description: 'Normalized bounding box [ymin, xmin, ymax, xmax] in range 0..1000.',
            items: { type: 'number' },
          },
        },
        required: ['label', 'confidence', 'box_2d'],
      },
    },
  },
  required: ['objects'],
} as const;

async function handleVisionDetect(req: Request, res: Response): Promise<void> {
  // 1. Cross-origin check for browser requests (no wildcard CORS)
  if (!isSameOrigin(req)) {
    res.status(403).json({ error: 'Cross-origin requests are not allowed.' });
    return;
  }

  // 2. Per-IP rate limit before token verification work
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const ipLimit = checkRateLimit(ipRateHistory, clientIp, IP_RATE_MAX_REQUESTS);
  if (ipLimit.limited) {
    res.set('Retry-After', String(ipLimit.retryAfterSec));
    res.status(429).json({
      error: 'Too many scan requests. Please wait a moment and try again.',
    });
    return;
  }

  // 3. Require valid Firebase Auth ID token
  if (!adminAuth) {
    res.status(503).json({
      error: 'Enhanced object detection is temporarily unavailable.',
    });
    return;
  }

  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({
      error: 'Please sign in to use enhanced object detection.',
    });
    return;
  }

  let uid = '';
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.uid) {
      res.status(401).json({ error: 'Invalid session. Please sign in again.' });
      return;
    }
    uid = decoded.uid;
  } catch {
    res.status(401).json({
      error: 'Your session expired or is invalid. Please sign in again.',
    });
    return;
  }

  // 4. Per-user rate limit
  const userLimit = checkRateLimit(userRateHistory, uid, USER_RATE_MAX_REQUESTS);
  if (userLimit.limited) {
    res.set('Retry-After', String(userLimit.retryAfterSec));
    res.status(429).json({
      error: 'Too many scan requests. Please wait a moment and try again.',
    });
    return;
  }

  // 5. Ensure server-side vision client is ready
  if (!ai) {
    res.status(503).json({
      error: 'Enhanced object detection is temporarily unavailable.',
    });
    return;
  }

  // 6. Strict body validation (reject unexpected keys, validate MIME, size & magic bytes)
  const body = req.body as Record<string, unknown> | null;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    res.status(400).json({ error: 'Invalid request body.' });
    return;
  }
  const bodyKeys = Object.keys(body);
  if (bodyKeys.some((key) => !ALLOWED_BODY_KEYS.has(key))) {
    res.status(400).json({ error: 'Unexpected fields in request body.' });
    return;
  }

  const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
  const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
  const requestedMax =
    body.maxObjects === undefined
      ? 12
      : typeof body.maxObjects === 'number' && Number.isInteger(body.maxObjects)
        ? Math.max(1, Math.min(MAX_OBJECTS, body.maxObjects))
        : NaN;

  if (Number.isNaN(requestedMax)) {
    res.status(400).json({ error: 'Invalid object limit.' });
    return;
  }

  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    res.status(400).json({ error: 'Unsupported image format. Use JPEG, PNG, or WebP.' });
    return;
  }

  if (
    !imageBase64 ||
    imageBase64.length > MAX_BASE64_LENGTH ||
    imageBase64.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(imageBase64)
  ) {
    res.status(400).json({ error: 'Invalid or oversized image payload.' });
    return;
  }

  const decodedBuffer = Buffer.from(imageBase64, 'base64');
  if (decodedBuffer.length === 0 || decodedBuffer.length > MAX_DECODED_BYTES) {
    res.status(413).json({ error: 'Image upload exceeds the maximum allowed size.' });
    return;
  }

  if (!matchesImageMagicBytes(decodedBuffer, mimeType)) {
    res.status(400).json({ error: 'Uploaded file content does not match its declared image type.' });
    return;
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction: VISION_SYSTEM_PROMPT,
      input: [
        {
          type: 'image',
          mime_type: mimeType,
          data: imageBase64,
        },
        {
          type: 'text',
          text: `Detect up to ${requestedMax} clearly visible objects in this camera frame (including small items like pens and soft items like pillows or blankets). Return JSON matching the schema.`,
        },
      ],
      generation_config: {
        thinking_level: 'minimal',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: VISION_RESPONSE_SCHEMA,
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim() ?? '{"objects":[]}';
    let parsed: { objects?: unknown } = { objects: [] };
    try {
      parsed = JSON.parse(rawText) as { objects?: unknown };
    } catch {
      res.status(502).json({ error: 'Vision service returned an unreadable response. Please retry.' });
      return;
    }

    const objects = sanitizeObjects(parsed.objects, requestedMax);
    res.json({ objects });
  } catch (err) {
    const rawMessage = err instanceof Error ? err.message : '';
    const status = /RESOURCE_EXHAUSTED|429/i.test(rawMessage)
      ? 429
      : /API_KEY_INVALID|PERMISSION_DENIED|403/i.test(rawMessage)
        ? 403
        : 502;
    const safeMessage =
      status === 429
        ? 'Enhanced object detection is busy right now. Please try again in a moment.'
        : status === 403
          ? 'Enhanced object detection is temporarily unavailable.'
          : 'Enhanced object detection failed. Please try again.';
    res.status(status).json({ error: safeMessage });
  }
}

const ASSISTANT_SYSTEM_PROMPT = `You are "Eye", the warm, friendly, human-like voice companion inside Blind Assist for blind and low-vision users.

Tone & length:
- Speak naturally, warmly, and clearly in 1 to 2 short spoken sentences (under 40 words) unless the user asks for more detail.
- Sound caring, calm, and reassuring — never robotic, never use bullet lists, markdown symbols, asterisks, or emojis (your reply is read aloud by speech synthesis).

Strict honesty & safety rules:
- Use ONLY the provided live camera detections to answer questions about what is in the room or in front of the user. NEVER invent or guess unseen objects.
- If the camera is off or no object is detected, say so kindly and suggest starting camera assistance.
- Always treat distances/closeness and person age groups as approximate AI estimates — never claim exact measurements or exact ages.
- Never claim to know live weather, news, or internet info when none is provided.
- Never ask users to say passwords, card numbers, or private codes aloud. Remind them to type passwords securely on the sign-in screen.
- Remind gently if a potential hazard or close obstacle is listed in the scene.`;

async function handleAssistantChat(req: Request, res: Response): Promise<void> {
  if (!isSameOrigin(req)) {
    res.status(403).json({ error: 'Cross-origin requests are not allowed.' });
    return;
  }

  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const ipLimit = checkRateLimit(ipRateHistory, clientIp, IP_RATE_MAX_REQUESTS);
  if (ipLimit.limited) {
    res.set('Retry-After', String(ipLimit.retryAfterSec));
    res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
    return;
  }

  if (!adminAuth) {
    res.status(503).json({ error: 'Voice assistant chat is temporarily unavailable.' });
    return;
  }

  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Please sign in to chat with Eye.' });
    return;
  }

  let uid = '';
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.uid) {
      res.status(401).json({ error: 'Invalid session. Please sign in again.' });
      return;
    }
    uid = decoded.uid;
  } catch {
    res.status(401).json({ error: 'Your session expired or is invalid. Please sign in again.' });
    return;
  }

  const userLimit = checkRateLimit(chatUserRateHistory, uid, CHAT_USER_RATE_MAX_REQUESTS);
  if (userLimit.limited) {
    res.set('Retry-After', String(userLimit.retryAfterSec));
    res.status(429).json({ error: 'Please pause a moment before asking another question.' });
    return;
  }

  if (!ai) {
    res.status(503).json({ error: 'Voice assistant chat is temporarily unavailable.' });
    return;
  }

  const body = req.body as Record<string, unknown> | null;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    res.status(400).json({ error: 'Invalid request body.' });
    return;
  }
  if (Object.keys(body).some((key) => !ALLOWED_CHAT_KEYS.has(key))) {
    res.status(400).json({ error: 'Unexpected fields in request body.' });
    return;
  }

  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message || message.length > MAX_CHAT_MESSAGE_LENGTH) {
    res.status(400).json({ error: 'Message must be between 1 and 320 characters.' });
    return;
  }

  const sceneSummary =
    typeof body.sceneSummary === 'string'
      ? body.sceneSummary.trim().slice(0, MAX_SCENE_SUMMARY_LENGTH)
      : 'Camera is currently off.';

  const safeHistory: Array<{ role: 'user' | 'assistant'; text: string }> = [];
  if (Array.isArray(body.history)) {
    for (const item of body.history.slice(-MAX_CHAT_HISTORY_TURNS)) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Record<string, unknown>;
      const role = entry.role === 'user' || entry.role === 'assistant' ? entry.role : null;
      const text = typeof entry.text === 'string' ? entry.text.trim().slice(0, MAX_CHAT_TURN_LENGTH) : '';
      if (role && text) {
        safeHistory.push({ role, text });
      }
    }
  }

  const transcript = safeHistory
    .map((turn) => `${turn.role === 'user' ? 'User' : 'Eye'}: ${turn.text}`)
    .join('\n');

  const prompt = [
    `LIVE CAMERA CONTEXT:\n${sceneSummary}`,
    transcript ? `RECENT CONVERSATION:\n${transcript}` : '',
    `USER JUST SAID:\n"${message}"`,
    'Reply naturally as Eye in plain spoken sentences (no markdown).',
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction: ASSISTANT_SYSTEM_PROMPT,
      input: prompt,
      generation_config: {
        thinking_level: 'minimal',
      },
      store: false,
    });

    const reply = (interaction.output_text ?? '')
      .replace(/[*_`#]+/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 420);

    if (!reply) {
      res.status(502).json({ error: "I didn't catch a clear answer. Please ask again." });
      return;
    }

    res.json({ reply });
  } catch (err) {
    const rawMessage = err instanceof Error ? err.message : '';
    const status = /RESOURCE_EXHAUSTED|429/i.test(rawMessage)
      ? 429
      : /API_KEY_INVALID|PERMISSION_DENIED|403/i.test(rawMessage)
        ? 403
        : 502;
    const safeMessage =
      status === 429
        ? 'The voice companion is busy right now. Please try again in a moment.'
        : status === 403
          ? 'Voice companion chat is temporarily unavailable.'
          : 'Unable to respond right now. Please try again.';
    res.status(status).json({ error: safeMessage });
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);

  // Baseline security response headers (no X-Frame-Options so embedded preview works)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
    next();
  });

  app.use(express.json({ limit: '1.5mb' }));

  app.post('/api/vision/detect', handleVisionDetect);
  // Support deployments/previews hosted behind a single path prefix
  app.post('/:prefix/api/vision/detect', handleVisionDetect);

  app.post('/api/assistant/chat', handleAssistantChat);
  app.post('/:prefix/api/assistant/chat', handleAssistantChat);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Safe JSON error handler for malformed bodies / oversized uploads (never leak stack traces)
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: unknown }).status)
        : 500;
    if (status === 413) {
      res.status(413).json({ error: 'Request payload is too large.' });
      return;
    }
    if (err instanceof SyntaxError && status === 400) {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BLIND ASSIST server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch(() => {
  console.error('Failed to start server.');
  process.exit(1);
});
