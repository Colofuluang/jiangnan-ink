export interface ApiRequest {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
  body?: unknown;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  destroy?: () => void;
}

export interface ApiResponse {
  statusCode: number;
  setHeader: (name: string, value: string) => void;
  end: (chunk?: string) => void;
}

export interface ParsedBodyResult {
  ok: boolean;
  tooLarge?: boolean;
  malformed?: boolean;
  data?: Record<string, unknown>;
}

const MAX_BODY_BYTES = 4096;
const UPSTREAM_TIMEOUT_MS = 10_000;
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT_DEFAULT = 20;
const RATE_LIMIT_BYOK = 30;
const DEFAULT_UPSTREAM_URL = 'https://api.deepseek.com/chat/completions';
const DEFAULT_UPSTREAM_MODEL = 'deepseek-chat';

const ipRateBuckets = new Map<string, number[]>();

function getServerEnv(): Record<string, string | undefined> {
  const maybeProcess = (
    globalThis as { process?: { env?: Record<string, string | undefined> } }
  ).process;
  return maybeProcess?.env ?? {};
}

function getHeaderValue(
  headers: Record<string, string | string[] | undefined> | undefined,
  key: string,
): string {
  if (!headers) {
    return '';
  }
  const raw = headers[key] ?? headers[key.toLowerCase()];
  if (Array.isArray(raw)) {
    return raw[0]?.trim() ?? '';
  }
  return typeof raw === 'string' ? raw.trim() : '';
}

export function getClientIp(req: ApiRequest): string {
  const forwarded = getHeaderValue(req.headers, 'x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) {
      return first;
    }
  }
  const realIp = getHeaderValue(req.headers, 'x-real-ip');
  if (realIp) {
    return realIp;
  }
  return req.socket?.remoteAddress || '127.0.0.1';
}

export function checkRateLimit(
  req: ApiRequest,
  hasByok: boolean,
): { allowed: boolean; retryAfterSeconds: number } {
  const ip = getClientIp(req);
  const now = Date.now();
  const limit = hasByok ? RATE_LIMIT_BYOK : RATE_LIMIT_DEFAULT;

  // Periodic lightweight cleanup to keep memory bounded
  if (ipRateBuckets.size > 500) {
    for (const [k, stamps] of ipRateBuckets.entries()) {
      const fresh = stamps.filter((ts) => now - ts < RATE_WINDOW_MS);
      if (fresh.length === 0) {
        ipRateBuckets.delete(k);
      } else {
        ipRateBuckets.set(k, fresh);
      }
    }
  }

  const existing = ipRateBuckets.get(ip) ?? [];
  const recent = existing.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= limit) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((RATE_WINDOW_MS - (now - oldest)) / 1000),
    );
    ipRateBuckets.set(ip, recent);
    return { allowed: false, retryAfterSeconds };
  }

  recent.push(now);
  ipRateBuckets.set(ip, recent);
  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Extracts API key strictly on the server:
 * 1) Optional per-request BYOK header (x-ai-api-key), never persisted or logged;
 * 2) Server environment variable (DEEPSEEK_API_KEY / AI_API_KEY).
 */
export function resolveServerApiKey(req: ApiRequest): {
  apiKey: string;
  isByok: boolean;
} {
  const byok = getHeaderValue(req.headers, 'x-ai-api-key');
  if (byok && byok.length >= 8 && byok.length <= 256) {
    return { apiKey: byok, isByok: true };
  }
  const env = getServerEnv();
  const envKey = (env.DEEPSEEK_API_KEY || env.AI_API_KEY || '').trim();
  return { apiKey: envKey, isByok: false };
}

/**
 * Reads and parses POST JSON body with strict <= 4KB limit.
 */
export async function readJsonBody(req: ApiRequest): Promise<ParsedBodyResult> {
  // Some serverless runtimes pre-parse req.body
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      if (new TextEncoder().encode(req.body).length > MAX_BODY_BYTES) {
        return { ok: false, tooLarge: true };
      }
      try {
        const parsed: unknown = JSON.parse(req.body);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return { ok: true, data: parsed as Record<string, unknown> };
        }
        return { ok: false, malformed: true };
      } catch {
        return { ok: false, malformed: true };
      }
    }
    if (typeof req.body === 'object' && req.body !== null && !Array.isArray(req.body)) {
      const serialized = JSON.stringify(req.body);
      if (new TextEncoder().encode(serialized).length > MAX_BODY_BYTES) {
        return { ok: false, tooLarge: true };
      }
      return { ok: true, data: req.body as Record<string, unknown> };
    }
    return { ok: false, malformed: true };
  }

  if (typeof req.on !== 'function') {
    return { ok: false, malformed: true };
  }

  const contentLengthHeader = getHeaderValue(req.headers, 'content-length');
  if (contentLengthHeader) {
    const declared = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      return { ok: false, tooLarge: true };
    }
  }

  return new Promise<ParsedBodyResult>((resolve) => {
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    let settled = false;

    const finish = (result: ParsedBodyResult): void => {
      if (!settled) {
        settled = true;
        resolve(result);
      }
    };

    req.on?.('data', (chunk: unknown) => {
      if (settled) {
        return;
      }
      let bytes: Uint8Array;
      if (chunk instanceof Uint8Array) {
        bytes = chunk;
      } else if (typeof chunk === 'string') {
        bytes = new TextEncoder().encode(chunk);
      } else {
        return;
      }
      totalBytes += bytes.byteLength;
      if (totalBytes > MAX_BODY_BYTES) {
        finish({ ok: false, tooLarge: true });
        req.destroy?.();
        return;
      }
      chunks.push(bytes);
    });

    req.on?.('end', () => {
      if (settled) {
        return;
      }
      if (totalBytes === 0) {
        finish({ ok: true, data: {} });
        return;
      }
      const merged = new Uint8Array(totalBytes);
      let offset = 0;
      for (const c of chunks) {
        merged.set(c, offset);
        offset += c.byteLength;
      }
      const rawText = new TextDecoder('utf-8', { fatal: false }).decode(merged);
      try {
        const parsed: unknown = JSON.parse(rawText);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          finish({ ok: true, data: parsed as Record<string, unknown> });
        } else {
          finish({ ok: false, malformed: true });
        }
      } catch {
        finish({ ok: false, malformed: true });
      }
    });

    req.on?.('error', () => {
      finish({ ok: false, malformed: true });
    });
  });
}

export function sendJson(
  res: ApiResponse,
  statusCode: number,
  payload: unknown,
  extraHeaders?: Record<string, string>,
): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.setHeader(k, v);
    }
  }
  res.end(JSON.stringify(payload));
}

export interface LlmCallOptions {
  apiKey: string;
  systemPrompt: string;
  userPrompt: string;
  timeoutMs?: number;
}

/**
 * Calls OpenAI-compatible JSON-mode LLM endpoint (default DeepSeek) with a strict 10s timeout.
 * Never logs or returns any API key fragment.
 */
export async function callUpstreamJsonLlm(
  options: LlmCallOptions,
): Promise<unknown | null> {
  const env = getServerEnv();
  const endpoint = (env.AI_API_BASE_URL || DEFAULT_UPSTREAM_URL).trim();
  const model = (env.AI_MODEL || DEFAULT_UPSTREAM_MODEL).trim();
  const timeoutMs = options.timeoutMs ?? UPSTREAM_TIMEOUT_MS;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${options.apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.7,
        max_tokens: 320,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: options.systemPrompt },
          { role: 'user', content: options.userPrompt },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return null;
    }

    const body: unknown = await response.json();
    if (!body || typeof body !== 'object') {
      return null;
    }
    const choices = (body as { choices?: unknown }).choices;
    if (!Array.isArray(choices) || choices.length === 0) {
      return null;
    }
    const first = choices[0] as { message?: { content?: unknown } };
    const content = first?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      return null;
    }

    return JSON.parse(content) as unknown;
  } catch {
    // Deliberately swallow upstream/timeout errors without logging secrets so caller falls back cleanly
    return null;
  } finally {
    clearTimeout(timer);
  }
}
