'use client';

import { useDesktopPreview } from '../interactive-town/use-desktop-preview';

const VIDEO_URL = 'https://drive.google.com/file/d/1MTukd5IpWfpQNIt_XxaYQzL3WX3pBUvh/view';

export function TownPreview() {
  const desktop = useDesktopPreview();
  if (!desktop) {
    return (
      <section aria-labelledby="town-preview-title" className="rounded-2xl border border-cream-400/70 bg-cream-50 px-5 py-6 sm:px-6">
        <h2 id="town-preview-title" className="font-display text-2xl leading-tight text-ink-900 sm:text-3xl">The next generation of Nanda Town</h2>
        <p className="mt-3 text-base leading-relaxed text-ink-500">An upcoming conceptual visual mockup, not a working version.</p>
        <p className="town-preview-mobile-notice mt-4 text-base font-medium leading-relaxed text-ink-900">Please view this conceptual preview on a desktop.</p>
        <div className="town-preview-desktop-fallback mt-4 space-y-3 text-base text-ink-600">
          <p>Loading the conceptual preview...</p>
          <noscript>Enable JavaScript to explore the interactive mockup.</noscript>
          <a href={VIDEO_URL} target="_blank" rel="noopener noreferrer" className="inline-block font-medium underline underline-offset-4">Watch the video walkthrough</a>
        </div>
      </section>
    );
  }
  return (
    <section aria-labelledby="town-preview-title" className="overflow-hidden rounded-2xl border border-cream-400/70 bg-cream-50 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-6">
        <div>
          <h2 id="town-preview-title" className="font-display text-2xl leading-tight text-ink-900 sm:text-3xl">The next generation of Nanda Town</h2>
          <p className="mt-2 max-w-xl text-base text-ink-500">A conceptual visual mockup of the upcoming Nanda Town experience. Select agents or buildings, change the examples, or drag to rotate.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="rounded-full border border-amber/40 bg-amber/10 px-3 py-1 font-medium text-ink-600">Upcoming concept</span>
          <a href="/town-preview/index.html" target="_blank" rel="noopener noreferrer" className="font-medium text-ink-700 underline underline-offset-4">Open full mockup</a>
        </div>
      </div>
      <p id="town-preview-concept-notice" className="border-y border-amber/40 bg-amber/15 px-5 py-4 text-base font-semibold text-ink-900 sm:px-6">Not a working version. No live agents or connected services.</p>
      <iframe
        src="/town-preview/index.html"
        title="Nanda Town conceptual visual mockup"
        aria-describedby="town-preview-concept-notice town-preview-disclaimer"
        loading="lazy"
        allowFullScreen
        className="block h-[760px] w-full border-0 bg-ink-900"
      />
      <div className="space-y-3 px-5 py-5 text-base leading-relaxed text-ink-500 sm:px-6">
        <p id="town-preview-disclaimer">Interactions, workflows, and results are simulated for illustration. Provider names, integrations, and cost savings are illustrative and do not establish compatibility, performance, or partnerships.</p>
        <p><span className="font-medium text-ink-700">Demo contributed by Nasiko.</span>{' '}Nasiko is optional. You can choose another agent runtime and control plane.</p>
        <a href={VIDEO_URL} target="_blank" rel="noopener noreferrer" className="inline-block font-medium text-ink-700 underline decoration-cream-400 underline-offset-4 hover:decoration-ink-700">Watch the 89-second video walkthrough</a>
      </div>
    </section>
  );
}
