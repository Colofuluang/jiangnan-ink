import {
  ChronicleRequest,
  ChronicleResult,
  generateLocalChronicle,
  generateLocalPoemToScene,
  PoemToSceneResult,
  sanitizeUserPoemInput,
  validateChroniclePayload,
  validatePoemToScenePayload,
} from './localPoemEngine';

export interface PoemSceneResponse {
  result: PoemToSceneResult;
  source: 'ai' | 'local';
  fallbackReason?: string;
}

export interface ChronicleResponse {
  result: ChronicleResult;
  source: 'ai' | 'local';
}

const CLIENT_TIMEOUT_MS = 10_500;

/**
 * Optional BYOK API key stored strictly in memory for the current page session.
 * Never persisted to localStorage, sessionStorage, cookies, or URLs, and never logged.
 */
let memoryApiKey = '';

export function setMemoryApiKey(rawKey: string): void {
  const trimmed = rawKey.trim();
  memoryApiKey = trimmed.length <= 256 ? trimmed : trimmed.slice(0, 256);
}

export function hasMemoryApiKey(): boolean {
  return memoryApiKey.length > 0;
}

export function clearMemoryApiKey(): void {
  memoryApiKey = '';
}

function buildHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (memoryApiKey) {
    headers['X-AI-Api-Key'] = memoryApiKey;
  }
  return headers;
}

export async function requestPoemToScene(
  rawText: string,
): Promise<PoemSceneResponse> {
  const sanitized = sanitizeUserPoemInput(rawText);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS);

  try {
    const response = await fetch('/api/ai/poem-to-scene', {
      method: 'POST',
      headers: buildHeaders(),
      body: JSON.stringify({ text: sanitized.cleanText }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        result: generateLocalPoemToScene(sanitized.cleanText),
        source: 'local',
        fallbackReason: response.status === 429 ? 'rate_limited' : 'http_error',
      };
    }

    const payload: unknown = await response.json();
    const validated = validatePoemToScenePayload(payload, sanitized.cleanText);
    const sourceHeader = response.headers.get('X-Jiangnan-Source');
    const reasonHeader = response.headers.get('X-Jiangnan-Fallback-Reason') ?? undefined;

    return {
      result: validated,
      source: sourceHeader === 'ai' ? 'ai' : 'local',
      fallbackReason: reasonHeader,
    };
  } catch {
    return {
      result: generateLocalPoemToScene(sanitized.cleanText),
      source: 'local',
      fallbackReason: 'network_or_timeout',
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function requestChronicle(
  req: ChronicleRequest,
): Promise<ChronicleResponse> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS);

  try {
    const response = await fetch('/api/ai/chronicle', {
      method: 'POST',
      headers: buildHeaders(),
      body: JSON.stringify(req),
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        result: generateLocalChronicle(req),
        source: 'local',
      };
    }

    const payload: unknown = await response.json();
    const validated = validateChroniclePayload(payload, req);
    const sourceHeader = response.headers.get('X-Jiangnan-Source');

    return {
      result: validated,
      source: sourceHeader === 'ai' ? 'ai' : 'local',
    };
  } catch {
    return {
      result: generateLocalChronicle(req),
      source: 'local',
    };
  } finally {
    window.clearTimeout(timer);
  }
}
