import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Navbar } from '../src/components/navbar';

test('NandaHack links directly to the current site above both archived events', () => {
  const html = renderToStaticMarkup(
    createElement(PathnameContext.Provider, { value: '/' }, createElement(Navbar))
  );
  const [before, archive] = html.split('Archived NandaHacks</span>');
  assert.ok(before.includes('href="https://nandahack.projectnanda.org"'));
  assert.ok(before.includes('>NandaHack</a>'));
  assert.ok(archive);
  const events = archive.split('</ul>')[0];
  assert.ok(events.includes('href="https://nandahack.media.mit.edu"'));
  assert.ok(events.includes('href="/pravahack"'));
});
