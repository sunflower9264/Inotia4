**English** | [简体中文](README.zh-CN.md)

# 2.5D ARPG Paper-Doll Starter Framework

A reusable, data-driven 2.5D top-down Action RPG framework built with **Phaser 4.2.1** and **TypeScript**. It ships with a complete layered engine, a playable minimal Starter Pack, browser/PWA offline caching, optional cloud saves, and a standalone Android Cefrium shell with signed over-the-air updates.

## Core capabilities

- **0-SCC layered architecture**: Pure TypeScript `domain/` core (zero Phaser, zero circular dependencies) separated from `application/`, `scenes/`, `rendering/`, and `ui/`.
- **DOM + Phaser dual UI**: Crisp DOM/CSS/SVG menus, HUD, scrolling, drag-and-drop, and layout editing over a Phaser 4 world renderer (maps, physics, overhead health bars, damage numbers, pixel VFX).
- **Paper-doll wardrobe & pixel VFX**: Dynamic multi-layer equipment composition (`OutfitPool` with LRU + VRAM budget and WebGL context-loss recovery) plus 5 lossless WebP atlas pipelines.
- **Data-driven story & quests**: Declarative `campaign.json` quests, dialogue, choices, isolated cinematic `StoryStageScene`, and multi-tier content validation.
- **Real-time combat & party AI**: Fixed 60 ms logic frames, skill geometry & line-of-attack, threat ledger, shared flow-field + fair-budget A\* pathfinding, party tactics, and summons.
- **Saves, cloud sync & diagnostics**: IndexedDB local slots (`SAVE_FORMAT = 2`), in-memory safety checkpoints, bypass cloud-save server (`/__cloud`), GM debug mode (`?gm`), and offline-queued client diagnostics.
- **Web / PWA / Android Cefrium delivery**: Deterministic `INPK` offline asset packs + Service Worker on web, and a bundled Chromium 156 Android shell with ECDSA P-256 delta hot updates.

## Requirements

- Node.js 24 or newer
- npm

## Quick start

```bash
npm ci
npm run starter:generate   # optional: regenerate the minimal starter content & source art
npm run atlas:all          # pack lossless WebP atlases into public/assets/ & src/generated/
npm run dev                # start Vite dev server on http://localhost:4003/
```

Open http://localhost:4003/ in a browser. `npm run dev` serves source TypeScript directly and compiles `/content` with the same pipeline used in production builds.

## How to start your own game

1. **Configure project identity**: Edit `config/game.config.json` (`appId`, `title`, `shortTitle`, `lang`, theme colors, `storage.*` prefixes, and `android.*` package/host fields).
2. **Sync manifest & Android strings**:
   ```bash
   npm run sync:config
   ```
   This updates `public/manifest.webmanifest` and `android/app/src/main/res/values/strings.xml` from `config/game.config.json`.
3. **Configure backend endpoints (optional)**: Edit `config/endpoints.json` to set your `androidRelease.serverBaseUrl` for cloud saves, diagnostics, and Android OTA updates. Keep `web.serverBaseUrl` empty so web builds stay same-origin.
4. **Author content & source art**:
   - Replace or expand JSON data in `public/content/` (`campaign.json`, `world.json`, `maps/*.json`, `battle.json`, `items.json`, `drops.json`, `shops.json`, `crafting.json`, `springs.json`, `companions.json`, `story-classes.json`, `character-stats.json`, `wardrobe.json`, `audio.json`, `changelog.json`).
   - Place icon, prop, UI, effect, and paper-doll character PNG slices in `asset-source/`.
5. **Pack atlases & validate**:
   ```bash
   npm run atlas:all
   npm run validate:content
   npm run audit:assets
   ```
6. **Run & build**:
   ```bash
   npm run dev     # http://localhost:4003/ (also hosts workbenches under /tools/warrior-viewer/)
   npm run build   # validate, bundle dist/, prune unused assets, emit INPK packs & OTA manifest
   npm run serve   # preview dist/ locally on http://127.0.0.1:4004/
   ```

## Common commands

| Command | What it does |
|---|---|
| `npm run sync:config` | Sync `config/game.config.json` to PWA manifest and Android string resources. |
| `npm run starter:generate` | Generate the minimal runnable starter content and source art. |
| `npm run atlas:all` | Pack icons, props, UI, effects, and characters into lossless WebP atlases. |
| `npm run dev` | Start the Vite development server on port 4003. |
| `npm run build` | Pack atlases, validate content, build `dist/`, prune unused assets, and sign update manifests. |
| `npm run serve` | Serve the built `dist/` folder on port 4004. |
| `npm run deploy` | Type-check, lint code & Wiki, build, and verify the deployed static service. |
| `npm run typecheck` | Type-check game source (`src/`). |
| `npm run typecheck:tools` | Type-check build and utility scripts (`tools/`). |
| `npm run lint:code` | Run AST code quality and layering lint rules. |
| `npm run lint:wiki` | Lint `docs/` LLM Wiki pages, `AGENTS.md` guardrails, and links. |
| `npm test -- tests/combat-kernel.test.ts` | Type-check, then run the named test file(s). |
| `npm run test:all` | Run the full unit test suite. |
| `npm run validate:content` | Validate content schemas, cross-file references, and asset paths. |
| `npm run audit:assets` | Check for unused runtime assets without moving files. |
| `npm run test:content-build` | Smoke-test compiled content bundles. |
| `npm run test:standalone` | Verify clean install, type-check, and production build. |
| `npm run apk` | Build the arm64-v8a Android APK with bundled Chromium 156. |
| `npm run verify:apk` | Verify APK classes, native libs, 16 KB alignment, and asset parity. |
| `npm run update:key` | Generate the ECDSA P-256 OTA signing key on first use. |
| `npm run verify:update` | Compare an APK baseline against a published OTA update manifest. |

## Project layout

```text
config/             Project identity (game.config.json) & server endpoints (endpoints.json)
src/                Game runtime source
  domain/           Pure rules: combat, story, quests, inventory, saves (0 Phaser, 0 SCC)
  application/      Ports, config loader, content validation, saves, cloud sync, audio, packs
  rendering/        Phaser world, combat VFX, paper-doll wardrobe, weather, texture lifecycle
  scenes/           World, story stage, menu, audio, and shared texture loader scenes
  ui/               DOM/CSS/SVG menus, HUD, dialogue, layout calculators, 3 Phaser adapters
  debug/            GM debug actions and test-only story content indexes
  generated/        Compact atlas lookup modules generated by npm run atlas:all
public/             Runtime static assets shipped with the game
  content/          JSON catalogs for story, quests, maps, battle, items, wardrobe, audio
  assets/           Lossless WebP atlases, maps, audio, standalone runtime images
asset-source/       Source PNGs for atlas packing and deduplication (in Git, not shipped)
asset-archive/      Unused runtime images moved aside by build pruning (not in Git)
tests/              Flat unit tests, standalone build checks, and test support fixtures
tools/              Build, starter generator, atlas packers, validators, static/cloud servers, workbenches
docs/               Compiled LLM Wiki engineering knowledge base (start at docs/index.md)
android/            Android Cefrium shell (bundled Chromium 156)
.agents/skills/     Phaser 4 skills and character animation craft skill
```

## Development workbenches & GM debug mode

While `npm run dev` is running on port 4003:

- **Character & paper-doll workbench**: `http://localhost:4003/tools/warrior-viewer/index.html`
- **Quest & story workbench**: `http://localhost:4003/tools/warrior-viewer/quests.html`
- **Weather effects workbench**: `http://localhost:4003/tools/warrior-viewer/weather.html`
- **GM debug mode**: Append `?gm` to the game URL (or tap the version label on the title screen) to unlock the in-game **System → Debug** panel and `globalThis.gm`.

## Development docs (LLM Wiki)

Engineering documentation lives in `docs/` (written in Chinese):

| Topic | Start here |
|---|---|
| Full knowledge map & task router | [LLM Wiki Index](docs/index.md) |
| Architecture, 0-SCC layering & `Session` transactions | [Architecture & session core](docs/architecture.md) |
| Story scripts, quests, actors & stage choreography | [Story, quests & stage](docs/story-and-quests.md) |
| Combat kernel, enemy lifecycle & party AI | [Combat kernel & AI](docs/combat-and-ai.md) |
| Character stats, damage formulas & threat ledger | [Character & combat numbers](docs/character-and-combat-numbers.md) |
| Progression curves, enhancement & economy numbers | [Progression & economy numbers](docs/progression-and-economy-numbers.md) |
| Inventory, drop pity & economy rules | [Items & economy](docs/items-and-economy.md) |
| DOM/Phaser dual UI, paper-doll wardrobe & texture leases | [UI & rendering lifecycle](docs/ui-and-rendering.md) |
| Audio, 5 WebP atlases, content build & INPK web cache | [Audio, atlases & content build](docs/audio-and-assets.md) |
| Local IndexedDB saves, checkpoints & cloud saves | [Local & cloud saves](docs/save-and-cloud.md) |
| Ports, endpoint injection, static caching & deployment | [Deployment & endpoints](docs/deployment-and-endpoints.md) |
| Android Cefrium shell & ECDSA P-256 hot updates | [Android shell & hot updates](docs/android-and-update.md) |
| GM debug actions & client diagnostics | [GM debugging & diagnostics](docs/debugging-and-diagnostics.md) |
| Engine patches, Phaser 4.2.1 gotchas & Done checklist | [Patches & engine pitfalls](docs/patches.md) |

## Android app & hot updates

`npm run apk` packages `dist/` into the `android/` Cefrium wrapper (embedded Chromium 156, JDK 25, Gradle 9.7.1, AGP 9.4.0, Android SDK 37, arm64-v8a). Project identity (`applicationId`, `appName`, `contentHost`, `rootProjectName`) is read directly from `config/game.config.json`.

`npm run build` emits and signs delta update manifests in `dist/update/` using an ECDSA P-256 key stored outside Git at `~/.config/<appId>/update-signing.pem` (public key committed at `android/update-public-key.txt`). See [Android shell & hot updates](docs/android-and-update.md) for toolchain and watchdog details.

## License

Released under the [MIT License](LICENSE).
