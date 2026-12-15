import Negotiator from 'negotiator';
import data from './_data.json' with { type: 'json' };

export function GET(request) {
  const accept = request.headers.get('Accept') || '*/*';
  const type = new Negotiator({ headers: { accept } }).mediaType([
    'text/html; charset=utf-8', 'text/markdown; charset=utf-8',
  ]);
  const headers = { ...data.profileHeaders, Vary: 'Accept', 'Cache-Control': 'no-store' };
  if (!type) return new Response(null, { status: 406, headers });
  headers['Content-Type'] = type;
  const body = type.startsWith('text/markdown') ? data.markdown : data.html;
  return new Response(request.method === 'HEAD' ? null : body, { headers });
}

export const HEAD = GET;
