import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import config from '../next.config';
import sitemap from '../src/app/sitemap';

test('Contribute resolves to the standalone page without a homepage redirect', async () => {
  const redirects = await config.redirects!();
  assert.ok(!redirects.some(route => route.source === '/contribute'));
  // A filesystem page takes precedence over an afterFiles rewrite.
  assert.equal(existsSync('src/app/contribute/page.tsx'), false);
  const routes = await config.rewrites!();
  assert.ok(Array.isArray(routes));
  assert.ok(routes.some(route => route.source === '/contribute' && route.destination === '/contribute/index.html'));
  assert.ok(sitemap().some(entry => entry.url === 'https://nandatown.projectnanda.org/contribute'));
});

test('Contribute loads assets at the slashless URL and includes a names-only roster', () => {
  const html = readFileSync('public/contribute/index.html', 'utf8');
  assert.match(html, /src="\/contribute\/assets\/townsim\.js"/);
  assert.match(html, /Current core contributors/);
  const names = html.match(/<ul id="contributors">([\s\S]*?)<\/ul>/)?.[1];
  assert.ok(names);
  const entries = Array.from(names.matchAll(/<li>([^<]+)<\/li>/g), m => m[1]);
  assert.ok(entries.length > 0);
  assert.equal(entries.length, new Set(entries).size);
  assert.doesNotMatch(names, /@|\d|https?:/);
});

test('Contribute footer links to the Nanda Town OSS repository', () => {
  const html = readFileSync('public/contribute/index.html', 'utf8');
  const footer = html.match(/<footer>[\s\S]*?<\/footer>/)?.[0];
  assert.ok(footer);
  assert.match(footer, /href="https:\/\/github\.com\/projnanda\/nandatown-oss"[^>]*>github\.com\/projnanda\/nandatown-oss/);
  assert.doesNotMatch(footer, /nasiko/i);
});
