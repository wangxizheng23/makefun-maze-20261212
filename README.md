[![make.fun](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/c/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/wangxizheng23/makefun-maze-20261212/rank.svg)](https://make.fun/c/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/wangxizheng23/makefun-maze-20261212/reward.svg)](https://make.fun/c/best-maze-game-20261212-1200)

# The Lantern Archive

An original offline HTML5 Canvas maze-exploration game built for the [make.fun "Make the best maze game" bounty](https://make.fun/c/best-maze-game-20261212-1200).

You are the keeper of a flooded, sinking archive-library. Every floor is a procedurally generated labyrinth of walnut bookshelves and rising water channels. Explore the stacks, collect brass keys hidden off-route to unlock iron gates, refuel your dimming lantern with oil flasks, mark junctions with luminous chalk, and fire compass pulses to echo the glowing exit stair before floodwater claims the floor.

## How to Play

1. **Reach the Exit Stair before the flood timer runs out.** Deeper floors grow larger with more locked gates, farther off-route keys, faster lantern oil burn, and tighter flood time per corridor.
2. **Unlock Iron Gates with Brass Keys.** Gates block choke points along the route to the exit; every floor's generator guarantees every key is reachable before its gate while hiding keys on branching side corridors.
3. **Protect your Lantern Oil.** Oil burns continuously as you move. Below 28% oil, your light shrinks and movement slows; below 12%, your Archive Map stops recording newly visited corridors until you refuel at an Oil Flask.
4. **Use Explorer Tools.** Drop **Chalk Marks** (`C`) at confusing junctions, trigger a **Compass Pulse** (`Space` or click) to ping the direction of the exit through walls and reveal it on the Archive Map, and watch for damp seepage puddles that warn of approaching dead ends.
5. **Climb the Archive.** Score combines time remaining, keys unlocked, lantern oil preserved, archive exploration percentage, and floor bonus, awarding an `S`, `A`, `B`, or `C` grade and tracking your best score in `localStorage`.

## Controls

| Input | Action |
| --- | --- |
| `W A S D` / `Arrow Keys` | Smooth continuous movement |
| `Left Click` (maze corridor) | Place / follow a glowing corridor waypoint |
| `Space` / HUD `PULSE` button | Fire Compass Pulse (reveals exit direction & pings Archive Map) |
| `C` / HUD `CHALK` button | Drop a luminous Chalk Mark on the floor & map |
| `P` / `Esc` / HUD `PAUSE` | Pause or resume the run |
| `M` / HUD `SFX` | Mute or unmute Web Audio sound effects |
| `R` | Retry current floor (resets floor score) or start a new run on summary/game over |
| `Enter` | Start game / descend to the next floor / retry |

## Running Locally

Requires Node.js 22.18+ and any desktop Chromium/Chrome browser (zero dependencies, zero network requests, zero build step):

```bash
node serve.ts
# Open http://localhost:8080
```

Deterministic seeds and showcase scenes are supported via URL query parameters:

- `?seed=42` — play a specific deterministic archive seed
- `?shot=cover&seed=1` — Floor 1 mid-run showcase (whole maze, exit beacon, compass pulse, filled minimap, HUD)
- `?shot=play&seed=1` — Floor 2 locked-gate & low-lantern-oil tension scene
- `?shot=map&seed=1` — Floor 3 large scrolling maze with half-filled Archive Map and rising floodwater
- `?shot=win&seed=1` — Floor 1 completion grade & score ledger overlay

Build the submission dossier locally:

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Source Structure

- `game/index.html` — Offline page shell, responsive 1280×720 canvas layout, and controls legend
- `game/src/config.js` — Palette, layout geometry, floor difficulty curves, and S/A/B/C grading rules
- `game/src/random.js` — Deterministic Mulberry32 PRNG and URL parameter parser (`?seed=`, `?shot=`)
- `game/src/maze-generator.js` — Procedural archive floor generator with region-partitioned gates, off-route keys, intra-region loops, oil flasks, and shelf styling
- `game/src/pathfinding.js` — Grid BFS, shortest-path solver, dead-end proximity map, and key-gate state-space solvability verifier
- `game/src/player.js` — Smooth continuous movement, circle-vs-tile collision sliding, step counter, and waypoint steering
- `game/src/lantern.js` — Lantern oil burn/refuel, dynamic flicker radius, compass pulse state, and low-oil penalties
- `game/src/water.js` — Rising floodwater timer, urgency tiers, and formatted countdown
- `game/src/minimap.js` — Live fog-of-war Archive Map state tracker and parchment blueprint renderer
- `game/src/render-maze.js` — 2.5D bookshelf/corridor/water world renderer, radial lantern lighting, compass beam, and dead-end seepage cues
- `game/src/render-hud.js` — Top status bar, sidebar gauges/buttons/legend, and Title/Pause/Summary/Flooded overlays
- `game/src/audio.js` — Procedural Web Audio synthesizer for footsteps, keys, gates, oil, chalk, compass pulse, drips, win, and flood sounds
- `game/src/input.js` — Unified keyboard and mouse pointer controller
- `game/src/shots.js` — Deterministic gameplay state stager for the four `?shot=` showcase scenes
- `game/src/game.js` — Core game state machine, pickup/gate interactions, particles/toasts, and `localStorage` best-score persistence
- `game/src/main.js` — Canvas DPR setup, bootstrap, and animation loop
- `main.ts` — Hand-in script packaging `game/`, `screenshots/`, and `dossier.json` via `vendor/makefun-game.ts`
- `serve.ts` — Local static development server for `game/`
- `shots.json` — Screenshot manifest mapping `1-cover.jpg` through `4-win.jpg`

## License

Released under the [MIT License](LICENSE).
