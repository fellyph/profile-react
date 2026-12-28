import data from './_data.json' with { type: 'json' };

type RpcId = string | number;

export interface RpcCall {
  /** Missing when the caller expects no answer. */
  id?: RpcId;
  method: string;
  params?: unknown;
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isRpcCall(value: unknown): value is RpcCall {
  return isObject(value) && value.jsonrpc === '2.0' && typeof value.method === 'string' &&
    (value.id === undefined || typeof value.id === 'number' || typeof value.id === 'string');
}

export function failure(id: RpcId | null, code: number, message: string) {
  return Response.json({ jsonrpc: '2.0', id, error: { code, message } });
}

/** Answers one JSON-RPC call. The handler returns a result, or a Response to send as it is. */
export async function rpc(request: Request, handle: (call: RpcCall) => object) {
  const origin = request.headers.get('Origin');
  if (origin && origin !== data.origin) return new Response(null, { status: 403 });
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return new Response(null, { status: 415 });
  }
  // Limit streamed bodies too, even when Content-Length is absent.
  let body = '';
  for await (const chunk of request.body?.pipeThrough(new TextDecoderStream()) ?? []) {
    body += chunk;
    if (body.length > 16384) return new Response(null, { status: 413 });
  }
  let call: unknown;
  try {
    call = JSON.parse(body);
  } catch {
    return failure(null, -32700, 'Parse error');
  }
  if (!isRpcCall(call)) return failure(null, -32600, 'Invalid request');
  const result = handle(call);
  return result instanceof Response ? result : Response.json({ jsonrpc: '2.0', id: call.id, result });
}
