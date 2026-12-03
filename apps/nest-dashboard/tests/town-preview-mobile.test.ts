import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TownPreview } from '../src/components/town-preview';

test('the initial page does not load the town before desktop capability is known', () => {
  const html = renderToStaticMarkup(createElement(TownPreview));
  assert.doesNotMatch(html, /<iframe\b/);
  assert.doesNotMatch(html, /<canvas\b/);
  assert.match(html, /Please view this conceptual preview on a desktop\./);
  assert.match(html, /not a working version/i);
});
