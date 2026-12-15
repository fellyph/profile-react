// Exercise the packaged Spacefast handlers alongside the real static assets.
import { createServer } from 'node:http';
import httpServer from 'http-server';
import { readFileSync } from 'node:fs';
import * as blog from '../build/functions/blog-posts.mjs';
import * as profile from '../build/functions/profile.mjs';
import * as mcp from '../build/functions/mcp.mjs';
import * as a2a from '../build/functions/a2a.mjs';

const routes = new Map([['/blog-posts', blog], ['/profile', profile], ['/mcp', mcp], ['/a2a', a2a]]);
for (const rule of readFileSync('build/_redirects', 'utf8').trim().split('\n')) {
  const [from, to, status] = rule.split(' ');
  if (status === '200!') routes.set(from, routes.get(to));
}

const assets = httpServer.createServer({ root: 'build', cache: -1 }).server;
export const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1:4173');
  const route = routes.get(url.pathname);
  if (!route) return assets.emit('request', req, res);
  const handle = route[req.method];
  if (!handle) return res.writeHead(405).end();
  const request = new Request(url, {
    method: req.method, headers: req.headers,
    ...(req.method === 'POST' && { body: req, duplex: 'half' }),
  });
  const response = await handle(request);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(4173, '127.0.0.1');
