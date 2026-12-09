import type { ApiRequest, ApiResponse } from '../../api/ai/_shared';

type NodeApiHandler = (req: ApiRequest, res: ApiResponse) => Promise<void>;

export async function bridgeNetlifyRequest(
  request: Request,
  handler: NodeApiHandler,
): Promise<Response> {
  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });

  if (!headers['x-forwarded-for'] && headers['x-nf-client-connection-ip']) {
    headers['x-forwarded-for'] = headers['x-nf-client-connection-ip'];
  }

  const method = request.method.toUpperCase();
  const rawBody =
    method !== 'GET' && method !== 'HEAD' ? await request.text() : undefined;

  const responseHeaders = new Headers();
  let responseBody = '';

  const apiReq: ApiRequest = {
    method,
    headers,
    body: rawBody,
    socket: {
      remoteAddress: headers['x-nf-client-connection-ip'] || '127.0.0.1',
    },
  };

  const apiRes: ApiResponse = {
    statusCode: 200,
    setHeader(name: string, value: string) {
      responseHeaders.set(name, value);
    },
    end(chunk?: string) {
      responseBody = chunk ?? '';
    },
  };

  await handler(apiReq, apiRes);

  return new Response(responseBody, {
    status: apiRes.statusCode,
    headers: responseHeaders,
  });
}
