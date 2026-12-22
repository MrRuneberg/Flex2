# Flex

Anime-only discovery and playback UI for a browser, remote, keyboard or touch screen. Flex uses AniList for artwork and metadata and Miruro as its only episode resolver. No `.env`, API key, login or database is needed. Watch history, saved titles and preferences stay on the device under versioned `flex:` keys. Locale routes are `/en`, `/es` and `/ja`; English is complete and the latter two are scaffolds.

**Release:** `flex-anime` 1.0.0 · **Implementation commit:** `f0f7834d55b7abdb1f40745fe3f0d34e1c6bfb67` · **Package manager:** npm 11.17.0, `package-lock.json`. The README is recorded separately from the code revision it identifies. `git rev-parse HEAD` gives the checkout revision.

**Reference:** MrRuneberg/Flex, main at `9513106feead218d471324e0b5cfd4a072d813d4`. This is a new implementation, not an upstream checkout. `DESIGN.md` documents reference differences, data sources, browser behavior, limitations and the deployment route.

## Run

Use Node 24 (tested with 24.19.0). From the repository root:

```sh
npm ci
npm run dev
```

For release checks:

```sh
npm run lint
npm test
npm run build
npm run preview
```

The production client is in `dist`. Deploy from the project root so `api/relay.ts` is included. The Vite development and preview servers mount the same relay as production. There are no stream URLs or video files in the shipped catalog.

## Controls

Use arrows to move between rows and cards, Enter to activate, Tab to enter a card preview, `/` to search, and Escape to dismiss or go back. On touch, tap or hold a card for its sheet. In native playback, Space toggles play, Left/Right seek 10 seconds and Up/Down adjust volume. `E` opens episodes, `I` opens info, `C` toggles captions, `M` mutes, `F` toggles fullscreen. Embedded players own their transport.

## Skills and pinned releases

Engineering skills applied: TV focus and restoration, responsive visual design, spring motion, accessible overlays, TypeScript, GraphQL caching, worker-based search, HLS and subtitle integration, and Playwright automation. No external skill packs or agent runtime are dependencies.

| Area | Pinned releases |
| --- | --- |
| UI | React / React DOM 18.3.1, React Router DOM 6.30.3, Framer Motion 12.35.0 |
| Build | Vite 7.3.6, React plugin 5.2.0, TypeScript 5.9.3, Tailwind CSS / Vite plugin 4.2.1 |
| Data and search | TanStack React Query 5.90.12, Zustand 5.0.8, Fuse.js 7.1.0 |
| Media and art | hls.js 1.6.13, Lucide React 0.577.0, Fontsource Variable Inter 5.2.6 |
| Quality | ESLint 9.39.5, typescript-eslint 8.71.0, Python Playwright 1.62.0 for browser checks |

`package.json` pins all direct npm packages. The lockfile pins the dependency tree. The local OpenDyslexic typeface is distributed with its OFL license in `public/fonts/`.

## Test media versus live verification

After building, Python 3.11+ and Playwright with Chromium can run `python scripts/ui.py` and `python scripts/navigation.py` against production assets. `python scripts/playback.py` also needs ffmpeg or `imageio-ffmpeg`. It generates its own temporary media and intercepts requests only in the test browser. It is not a live playback test.

```sh
npm run verify -- 113415 1 'Jujutsu Kaisen'
```

The live verifier accepts an AniList ID, episode number and romaji title. It emits JSON Lines with mirror, ID, slug, episode, track, provider, URL, status, response type, class, elapsed time and evidence. A nonzero exit means required evidence was missing. Rerun it on any mirror, proxy or bundle change. **The featured listing returned `anime_removed` in the live check; end-to-end Miruro playback was not verified.** The app respects unavailable listings rather than fabricating a working provider.

To refresh the AniList snapshot, use Python with Pillow and curl: `python scripts/catalog.py` followed by `python scripts/hero.py`. The former also indexes same-format AniList season relations. Respect AniList rate limits and review cache changes before committing.
