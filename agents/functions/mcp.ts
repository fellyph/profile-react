import data from './_data.json' with { type: 'json' };
import { failure, isObject, rpc } from './_rpc.ts';
import { searchTalks } from './_search.ts';

const protocolVersion = '2025-11-25';

export function POST(request: Request) {
  return rpc(request, ({ id, method, params }) => {
    if (id === undefined) return new Response(null, { status: 202 });
    const version = request.headers.get('MCP-Protocol-Version');
    if (version && version !== protocolVersion && method !== 'initialize') {
      return new Response(null, { status: 400 });
    }
    switch (method) {
      case 'initialize':
        return { protocolVersion, serverInfo: data.serverInfo, capabilities: data.capabilities };
      case 'ping':
        return {};
      case 'tools/list':
        return { tools: data.tools };
      case 'tools/call': {
        if (!isObject(params) || params.name !== data.tools[0].name) return failure(id, -32602, 'Unknown tool');
        const result = searchTalks(data.talks, params.arguments === undefined ? {} : params.arguments);
        return { content: [{ type: 'text', text: JSON.stringify(result) }], isError: 'error' in result };
      }
      default:
        return failure(id, -32601, 'Method not found');
    }
  });
}
