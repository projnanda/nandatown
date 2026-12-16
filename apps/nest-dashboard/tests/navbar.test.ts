import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Navbar } from '../src/components/navbar';

test('NandaHack links directly to the current site above a closed archive dropdown', () => {
  const html = renderToStaticMarkup(
    createElement(PathnameContext.Provider, { value: '/' }, createElement(Navbar))
  );
  const [before, archive] = html.split('<details');
  assert.ok(before.includes('href="https://nandahack.projectnanda.org"'));
  assert.ok(before.includes('>NandaHack</a>'));
  assert.ok(archive);
  const events = archive.split('</details>')[0];
  assert.doesNotMatch(events.split('>')[0], /\bopen\b/);
  assert.match(events, /<summary[^>]*>Archived NandaHacks<\/summary>/);
  assert.ok(events.includes('href="https://nandahack.media.mit.edu"'));
  assert.ok(events.includes('href="/pravahack"'));
});
