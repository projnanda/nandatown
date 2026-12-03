'use client';

import { useSyncExternalStore } from 'react';

function mediaQuery() {
  // The homepage frame is narrower than the desktop window that contains it.
  const viewport = window.frameElement ? window.parent : window;
  return viewport.matchMedia('(min-width: 1024px) and (hover: hover) and (pointer: fine)');
}

function subscribe(onChange) {
  const query = mediaQuery();
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

const getSnapshot = () => mediaQuery().matches;
const getServerSnapshot = () => false;

export function useDesktopPreview() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
