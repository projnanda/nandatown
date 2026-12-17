import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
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

test('Contribute marks one challenge as a good first challenge and links it to its starter issue', () => {
  const script = readFileSync('public/contribute/site.js', 'utf8');
  const list = script.match(/const challenges = (\[[\s\S]*?\n\]);/)?.[1];
  assert.ok(list);
  const challenges: { title: string; path: string; starter?: boolean }[] = runInNewContext(list);
  const starters = challenges.filter(challenge => challenge.starter);
  assert.equal(starters.length, 1);
  assert.equal(starters[0].title, 'Turn an API into a skill');
  assert.equal(starters[0].path, 'issues/48');
  assert.match(script, /challenge\.starter\s*\?\s*' · Good first challenge'/);
});

test('Contribute links to finished research and design contributions', () => {
  const html = readFileSync('public/contribute/index.html', 'utf8');
  const section = html.match(/<section class="wrap process" id="process">[\s\S]*?<\/section>/)?.[0];
  assert.ok(section);
  assert.match(section, /href="https:\/\/github\.com\/projnanda\/nandatown\/pull\/300"[^>]*>research</);
  assert.match(section, /href="https:\/\/github\.com\/projnanda\/nandatown\/pull\/377"[^>]*>design</);
});
