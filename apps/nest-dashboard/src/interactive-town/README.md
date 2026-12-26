# Interactive town preview

The homepage embeds `/town-preview/index.html` below the project introduction and stats. The page is a conceptual visual mockup of the upcoming next generation of Nanda Town, with no agent runtime, model calls, service connections, or backend requests.

The preview requires a window at least 1024px wide with a fine pointer and hover. Other visitors see a compact desktop-viewing notice. The homepage does not mount its iframe on mobile, and the standalone page does not mount Town or import the WebGL scene. The same-origin embedded page reads the parent window's media query. Resizing or changing pointer capabilities updates both views.

The scene and controls were adapted from the user-provided [TownSim source](https://github.com/arvind-nasiko/townsim), commit `2a4aad69bff633b7479532bf628555d5114cee37`. Demo contributed by Nasiko. The adaptation adds the Nanda Town header, mockup disclosures, responsive controls, and view/reset buttons, and removes the original site's marketing navigation and signup links. Provider names and metrics are illustrative.

A four step guided tour opens in the lower left on a first visit. Each step waits for the matching change in the scene rather than advancing on a timer, so a visitor can take as long as they like, and `Skip this step` and `Close tour` are always available. `quests.js` holds the sequence as a pure fold over the goals running, the agent selected and the agents currently stuck, which is what `tests/town-preview-quests.test.ts` exercises. A finished tour is remembered in `localStorage` under `nanda-town-quests-seen`; clear that key to see it again.

`npm run build` bundles the source with esbuild before the Next.js build. `npm run dev` also creates the standalone bundle first. After editing these files during development, run `npm run build:town` and reload the preview. Generated files in `public/town-preview/` are ignored by Git. React and Three.js license notices are retained beside the bundles.

The header uses the same Instrument Serif and Geist font files as the approved Nanda Town v3 video banner. Both files are self-hosted and their SIL Open Font License notices are included in `fonts/` and copied beside the built assets.
