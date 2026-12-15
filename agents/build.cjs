const { createHash } = require('node:crypto');
const { cpSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { dirname } = require('node:path');
const { JSDOM } = require('jsdom');
const { RECENT_TALKS: talks } = require('../app/assets/js/globe/talksData.ts');
const { WORDPRESS_POSTS_URL } = require('../app/assets/js/feeds/feedClients.ts');
const { version } = require('../package.json');
const { tools } = require('./schema.json');

function emit(path, value) {
  mkdirSync(dirname('build/' + path), { recursive: true });
  writeFileSync('build/' + path, typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n');
}

const html = readFileSync('build/index.html', 'utf8');
const { document } = new JSDOM(html).window;
const canonical = document.querySelector('link[rel=canonical]')?.href ?? 'https://fellyph.com.br/';
const { origin } = new URL(canonical);
const text = selector => document.querySelector(selector).textContent.trim();
const links = [...document.querySelectorAll('footer nav a, .actions a[itemprop=sameAs]')];
const markdown = [
  '# ' + text('h1'), '', text('.role'), '', text('.bio'), '',
  '## Skills', '', [...document.querySelectorAll('.skills li')].map(li => li.textContent).join(', '), '',
  '## Recent talks', '',
  ...talks.map(({ title, url, event, city, country, year }) =>
    '- ' + (url ? '[' + title + '](' + url + ')' : title) + ' — ' + [event, city, country, year].join(', ')),
  '', '## Links', '', ...links.map(a => '- [' + a.textContent.trim() + '](' + a.href + ')'), '',
].join('\n');
emit('index.md', markdown);
const robots = readFileSync('agents/robots.txt', 'utf8');
const contentSignal = robots.match(/^Content-Signal: (.+)$/m)[1];
emit('robots.txt', robots + '\nSitemap: ' + origin + '/sitemap.xml\n');
emit('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${canonical}</loc></url>
</urlset>
`);

const skill = readFileSync('agents/SKILL.md', 'utf8');
const name = skill.match(/^name: (.+)$/m)[1];
const description = skill.match(/^description: (.+)$/m)[1];
const url = '/.well-known/agent-skills/' + name + '/SKILL.md';
emit(url.slice(1), skill);
emit('.well-known/agent-skills/index.json', {
  $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
  skills: [{ name, description, type: 'skill-md', url,
    digest: 'sha256:' + createHash('sha256').update(skill).digest('hex') }],
});

const serverInfo = { name: 'fellyph-talks', version };
const capabilities = { tools: {} };
emit('.well-known/mcp/server-card.json', {
  serverInfo, description, url: origin + '/mcp',
  transport: { type: 'streamable-http', endpoint: origin + '/mcp' }, capabilities,
});
emit('.well-known/agent-card.json', {
  name: 'Fellyph Cintra’s talks', description, version,
  supportedInterfaces: [{ url: origin + '/a2a', protocolBinding: 'JSONRPC', protocolVersion: '1.0' }],
  capabilities: { streaming: false, pushNotifications: false },
  defaultInputModes: ['text/plain'], defaultOutputModes: ['text/plain'],
  skills: [{ id: name, name: 'Find talks', description, tags: ['talks', 'workshops'], examples: ['WebMCP', 'Portugal 2026'] }],
});

// Spacefast's shared cache ignores Vary. Keep one format per static URL.
const profileHeaders = {
  Link: [
    '<' + canonical + '>; rel="canonical"',
    '</index.md>; rel="alternate"; type="text/markdown"',
    '</.well-known/agent-skills/index.json>; rel="describedby"; type="application/json"',
    '</.well-known/mcp/server-card.json>; rel="service-desc"; type="application/json"',
    '</.well-known/agent-card.json>; rel="service-desc"; type="application/json"',
  ].join(', '),
  'Content-Signal': contentSignal,
};
const headers = Object.entries(profileHeaders).map(([key, value]) => '  ' + key + ': ' + value);
emit('_headers', ['/', '/index.html', '/index.md'].flatMap(path => [path, ...headers]).join('\n') + '\n');
cpSync('agents/functions', 'build/functions', { recursive: true });
emit('functions/_data.json', { blogPostsUrl: WORDPRESS_POSTS_URL, html, markdown, profileHeaders, origin, serverInfo, capabilities, tools, talks });
