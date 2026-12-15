import data from './_data.json' with { type: 'json' };

export function failure(id, code, message) {
  return Response.json({ jsonrpc: '2.0', id, error: { code, message } });
}

export async function rpc(request, handle) {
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
  let call;
  try {
    call = JSON.parse(body);
  } catch {
    return failure(null, -32700, 'Parse error');
  }
  if (call?.jsonrpc !== '2.0' || typeof call.method !== 'string' ||
      (call.id !== undefined && !['number', 'string'].includes(typeof call.id))) {
    return failure(null, -32600, 'Invalid request');
  }
  const result = handle(call);
  return result instanceof Response ? result : Response.json({ jsonrpc: '2.0', id: call.id, result });
}
