import data from './_data.json' with { type: 'json' };
import { failure, rpc } from './_rpc.mjs';
import { searchTalks } from './_search.ts';

const protocolVersion = '2025-11-25';

export function POST(request) {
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
        if (params?.name !== data.tools[0].name) return failure(id, -32602, 'Unknown tool');
        const result = searchTalks(data.talks, params.arguments === undefined ? {} : params.arguments);
        return { content: [{ type: 'text', text: JSON.stringify(result) }], isError: !!result.error };
      }
      default:
        return failure(id, -32601, 'Method not found');
    }
  });
}
