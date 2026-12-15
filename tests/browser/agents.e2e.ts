import { test, expect } from './fixtures';
import { createHash } from 'node:crypto';

test.use({ launchOptions: { args: ['--enable-features=WebMCP'] } });

test('publishes the canonical page, crawler policies and an intact skill', async ({ request }) => {
  const robots = await request.get('/robots.txt');
  expect(robots.status()).toBe(200);
  expect(robots.headers()['content-type']).toContain('text/plain');
  const rules = await robots.text();
  for (const bot of ['*', 'OAI-SearchBot', 'Claude-SearchBot', 'PerplexityBot', 'GPTBot', 'ClaudeBot', 'Google-Extended']) {
    expect(rules).toContain('User-agent: ' + bot + '\n');
  }
  expect(rules).toContain('Content-Signal: ai-train=no, search=yes, ai-input=no');
  expect(rules).toContain('Sitemap: https://fellyph.com.br/sitemap.xml');
  const sitemap = await request.get('/sitemap.xml');
  expect(sitemap.status()).toBe(200);
  expect(sitemap.headers()['content-type']).toContain('xml');
  expect(await sitemap.text()).toContain('<loc>https://fellyph.com.br/</loc>');
  const index = await (await request.get('/.well-known/agent-skills/index.json')).json();
  expect(index.$schema).toBe('https://schemas.agentskills.io/discovery/0.2.0/schema.json');
  const [skill] = index.skills;
  const bytes = await (await request.get(skill.url)).body();
  expect(skill.digest).toBe('sha256:' + createHash('sha256').update(bytes).digest('hex'));
  expect(bytes.toString()).toContain('name: ' + skill.name);
});

test('static profile URLs keep the same format regardless of Accept', async ({ request }) => {
  for (const path of ['/', '/index.html', '/index.md']) {
    const markdown = path === '/index.md';
    const response = await request.get(path, { headers: { accept: markdown ? 'text/html' : 'text/markdown' } });
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain(markdown ? 'text/markdown' : 'text/html');
    expect(response.headers()['cache-control']).not.toContain('no-store');
    expect(response.headers().link).toContain('</index.md>; rel="alternate"; type="text/markdown"');
    expect(response.headers().link).toContain('</.well-known/agent-skills/index.json>');
    expect(response.headers()['content-signal']).toContain('ai-train=no');
    expect(await response.text()).toContain(markdown ? '# Fellyph Cintra' : '<html');
  }
});

test('the uncached profile endpoint negotiates HTML and Markdown', async ({ request }) => {
  for (const [accept, type] of [
    ['*/*', 'text/html'], ['text/markdown;q=0, */*', 'text/html'],
    ['text/markdown, text/html;q=0.5', 'text/markdown'], ['text/markdown', 'text/markdown'],
  ]) {
    const response = await request.get('/profile', { headers: { accept } });
    expect(response.status()).toBe(200);
    expect(response.headers()['cache-control']).toBe('no-store');
    expect(response.headers()['content-type']).toContain(type);
    expect(response.headers()['content-signal']).toContain('ai-train=no');
    expect(response.headers().vary).toContain('Accept');
    expect(response.headers().link).toContain('<https://fellyph.com.br/>; rel="canonical"');
    expect(response.headers().link).toContain('</.well-known/agent-skills/index.json>; rel="describedby"');
    expect(await response.text()).toContain(type === 'text/html' ? '<html' : '# Fellyph Cintra');
  }
  const head = await request.head('/profile', { headers: { accept: 'text/markdown' } });
  expect(head.headers()['content-type']).toContain('text/markdown');
  expect(await head.body()).toHaveLength(0);
});

test('MCP and A2A discovery leads to the same talk', async ({ request }) => {
  const server = await (await request.get('/.well-known/mcp/server-card.json')).json();
  const agent = await (await request.get('/.well-known/agent-card.json')).json();
  expect(server.url).toBe(server.transport.endpoint);
  const mcp = new URL(server.transport.endpoint).pathname;
  const a2a = new URL(agent.supportedInterfaces[0].url).pathname;
  const rpc = (path: string, method: string, params = {}) => request.post(path, {
    data: { jsonrpc: '2.0', id: 1, method, params },
    headers: { accept: 'application/json, text/event-stream' },
  });
  const init = await (await rpc(mcp, 'initialize', {
    protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' },
  })).json();
  expect(init.result.serverInfo).toEqual(server.serverInfo);
  expect(init.result.capabilities).toEqual(server.capabilities);
  const ready = await request.post(mcp, { data: { jsonrpc: '2.0', method: 'notifications/initialized' } });
  expect(ready.status()).toBe(202);
  const { result: { tools } } = await (await rpc(mcp, 'tools/list')).json();
  expect(tools[0].name).toBe('search_talks');
  const call = await (await rpc(mcp, 'tools/call', { name: tools[0].name, arguments: { query: 'Faro' } })).json();
  const [talk] = JSON.parse(call.result.content[0].text).results;
  expect(talk.city).toBe('Faro');
  const answer = await (await rpc(a2a, 'SendMessage', {
    message: { role: 'ROLE_USER', messageId: 'test', parts: [{ text: 'Faro' }] },
  })).json();
  expect(answer.result.message.role).toBe('ROLE_AGENT');
  expect(answer.result.message.parts[0].text).toContain(talk.title);
  expect((await (await rpc(a2a, 'SendMessage')).json()).error.code).toBe(-32602);
  expect((await (await rpc(mcp, 'tools/call', { name: 'missing' })).json()).error.code).toBe(-32602);
  const foreign = await request.post(mcp, { headers: { origin: 'https://other.invalid' }, data: {} });
  expect(foreign.status()).toBe(403);
  expect((await request.get(mcp)).status()).toBe(405);
});

test('the built page registers a read-only talk search at load', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const context = document.modelContext;
    if (!context?.getTools) return null;
    const tool = (await context.getTools()).find(tool => tool.name === 'search_talks');
    if (!tool) throw new Error('Missing talk search');
    return context.executeTool(tool, { query: 'WebMCP' });
  });
  test.skip(result === null, 'This Chrome build lacks WebMCP discovery');
  expect(result).toContain('Rotterdam');
  expect(result).toContain('Faro');
});
