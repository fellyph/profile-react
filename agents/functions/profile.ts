import Negotiator from 'negotiator';
import data from './_data.json' with { type: 'json' };

const links = [
  '<' + data.canonical + '>; rel="canonical"',
  '</index.md>; rel="alternate"; type="text/markdown"',
  '</.well-known/agent-skills/index.json>; rel="describedby"; type="application/json"',
  '</.well-known/mcp/server-card.json>; rel="service-desc"; type="application/json"',
  '</.well-known/agent-card.json>; rel="service-desc"; type="application/json"',
].join(', ');

export function GET(request: Request) {
  const accept = request.headers.get('Accept') || '*/*';
  const type = new Negotiator({ headers: { accept } }).mediaType([
    'text/html; charset=utf-8', 'text/markdown; charset=utf-8',
  ]);
  const headers = { Link: links, Vary: 'Accept', 'Content-Signal': data.contentSignal, 'Cache-Control': 'no-store' };
  if (!type) return new Response(null, { status: 406, headers });
  const body = type.startsWith('text/markdown') ? data.markdown : data.html;
  return new Response(request.method === 'HEAD' ? null : body, {
    headers: { ...headers, 'Content-Type': type },
  });
}

export const HEAD = GET;
