import {
  ChronicleRequest,
  generateLocalChronicle,
  validateChroniclePayload,
} from '../../src/ai/localPoemEngine';
import type { TimeOfDay, WeatherType } from '../../src/style/palette';
import {
  ApiRequest,
  ApiResponse,
  callUpstreamJsonLlm,
  checkRateLimit,
  readJsonBody,
  resolveServerApiKey,
  sendJson,
} from './_shared';

const CHRONICLE_SYSTEM_PROMPT = [
  '你是「一隅江南」水墨水乡的《江南风物志》执笔人，只根据给定的场景参数生成一条雅致的专注结语，必须输出严格合法的 JSON 对象。',
  '安全边界：严禁输出 HTML/脚本或非 JSON 文本，严禁偏离江南风物志风格。',
  '必须只输出一个 JSON 对象，包含且仅包含以下 3 个字段：',
  '1. "headline": 8~22 字风物标题；',
  '2. "chatter": 18~56 字江南风物闲谈（如茶寮、乌篷船、石桥、青瓦、河灯）；',
  '3. "poemLines": 2 句中文五言或七言短诗数组。',
].join('\n');

function parseChronicleRequest(data?: Record<string, unknown>): ChronicleRequest {
  const rawTime = data?.timeOfDay;
  const timeOfDay: TimeOfDay =
    rawTime === 'day' || rawTime === 'dusk' || rawTime === 'night'
      ? rawTime
      : 'day';

  const rawWeather = data?.weather;
  const weather: WeatherType =
    rawWeather === 'clear' || rawWeather === 'rain' ? rawWeather : 'clear';

  const rawLanterns = data?.lanternCount;
  const lanternCount =
    typeof rawLanterns === 'number' && Number.isFinite(rawLanterns)
      ? Math.max(0, Math.min(24, Math.round(rawLanterns)))
      : 0;

  const rawMinutes = data?.focusMinutes;
  const focusMinutes =
    typeof rawMinutes === 'number' && Number.isFinite(rawMinutes)
      ? Math.max(1, Math.min(180, Math.round(rawMinutes)))
      : 25;

  return { timeOfDay, weather, lanternCount, focusMinutes };
}

export async function handleChronicle(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  if ((req.method || 'GET').toUpperCase() !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const { apiKey, isByok } = resolveServerApiKey(req);
  const rate = checkRateLimit(req, isByok);
  if (!rate.allowed) {
    sendJson(
      res,
      429,
      { error: '请求过于频繁，请稍后再试' },
      { 'Retry-After': String(rate.retryAfterSeconds) },
    );
    return;
  }

  const parsed = await readJsonBody(req);
  if (parsed.tooLarge) {
    sendJson(res, 413, { error: '请求体过大' });
    return;
  }

  const chronicleReq = parseChronicleRequest(parsed.ok ? parsed.data : undefined);

  if (!parsed.ok || !apiKey) {
    const localResult = generateLocalChronicle(chronicleReq);
    sendJson(res, 200, localResult, {
      'X-Jiangnan-Source': 'local',
      'X-Jiangnan-Fallback-Reason': !parsed.ok ? 'malformed_json' : 'no_api_key',
    });
    return;
  }

  const userPrompt = `<scene_state>${JSON.stringify(chronicleReq)}</scene_state>`;
  const upstreamJson = await callUpstreamJsonLlm({
    apiKey,
    systemPrompt: CHRONICLE_SYSTEM_PROMPT,
    userPrompt,
  });

  if (!upstreamJson) {
    const localResult = generateLocalChronicle(chronicleReq);
    sendJson(res, 200, localResult, {
      'X-Jiangnan-Source': 'local',
      'X-Jiangnan-Fallback-Reason': 'upstream_timeout_or_error',
    });
    return;
  }

  const validated = validateChroniclePayload(upstreamJson, chronicleReq);
  sendJson(res, 200, validated, {
    'X-Jiangnan-Source': 'ai',
  });
}

export default handleChronicle;
