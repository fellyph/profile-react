import data from './_data.json' with { type: 'json' };
import { failure, isObject, rpc } from './_rpc.ts';
import { searchTalks } from './_search.ts';

interface UserMessage {
  role: 'ROLE_USER';
  messageId: string;
  contextId?: string;
  parts: { text: string }[];
}

function isUserMessage(value: unknown): value is UserMessage {
  return isObject(value) && value.role === 'ROLE_USER' &&
    typeof value.messageId === 'string' && value.messageId !== '' &&
    (value.contextId === undefined || typeof value.contextId === 'string') &&
    Array.isArray(value.parts) && value.parts.length > 0 &&
    value.parts.every(part => isObject(part) && typeof part.text === 'string');
}

export function POST(request: Request) {
  return rpc(request, ({ id, method, params }) => {
    if (id === undefined) return failure(null, -32600, 'Request ID required');
    if (method !== 'SendMessage') return failure(id, -32601, 'Method not found');
    if (!isObject(params) || !isUserMessage(params.message)) {
      return failure(id, -32602, 'Send a user message with text search terms.');
    }
    const { contextId, parts } = params.message;
    const terms = parts.map(part => part.text).join(' ').trim();
    const page = terms.match(/(?:^|\s)page:(\d+)$/);
    const query = page ? terms.slice(0, page.index) : terms;
    const found = searchTalks(data.talks, { query, page: page ? Number(page[1]) : 1 });
    if ('error' in found) return failure(id, -32602, found.error);
    const lines = found.results.map(talk =>
      [talk.title, talk.event, talk.city, talk.country, talk.month + ' ' + talk.year, talk.url].filter(Boolean).join(' — '));
    if (found.hint) lines.push(found.hint);
    if (found.total_count > found.page * found.page_size) lines.push('More results with page:' + (found.page + 1));
    return { message: {
      role: 'ROLE_AGENT', messageId: crypto.randomUUID(), contextId: contextId || crypto.randomUUID(),
      parts: [{ text: lines.join('\n') }],
    } };
  });
}
