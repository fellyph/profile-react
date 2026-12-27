import data from './_data.json' with { type: 'json' };
import { failure, rpc } from './_rpc.mjs';
import { searchTalks } from './_search.ts';

export function POST(request) {
  return rpc(request, ({ id, method, params }) => {
    if (id === undefined) return failure(null, -32600, 'Request ID required');
    if (method !== 'SendMessage') return failure(id, -32601, 'Method not found');
    const message = params?.message;
    if (message?.role !== 'ROLE_USER' || typeof message.messageId !== 'string' || !message.messageId ||
        (message.contextId !== undefined && typeof message.contextId !== 'string') || !Array.isArray(message.parts) ||
        !message.parts.length || message.parts.some(part => typeof part?.text !== 'string')) {
      return failure(id, -32602, 'Send a user message with text search terms.');
    }
    const terms = message.parts.map(part => part.text).join(' ').trim();
    const page = terms.match(/(?:^|\s)page:(\d+)$/);
    const query = page ? terms.slice(0, page.index) : terms;
    const result = searchTalks(data.talks, { query, page: page ? Number(page[1]) : 1 });
    if (result.error) return failure(id, -32602, result.error);
    const lines = result.results.map(talk =>
      [talk.title, talk.event, talk.city, talk.country, talk.month + ' ' + talk.year, talk.url].filter(Boolean).join(' — '));
    if (result.hint) lines.push(result.hint);
    if (result.total_count > result.page * result.page_size) lines.push('More results with page:' + (result.page + 1));
    return { message: {
      role: 'ROLE_AGENT', messageId: crypto.randomUUID(), contextId: message.contextId || crypto.randomUUID(),
      parts: [{ text: lines.join('\n') }],
    } };
  });
}
