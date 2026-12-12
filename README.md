# Lantern of the Shifting Labyrinth

[![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/c/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/indraHA01/makefun-best-maze-game-20261212-1200/rank.svg)](https://make.fun/c/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/indraHA01/makefun-best-maze-game-20261212-1200/reward.svg)](https://make.fun/c/best-maze-game-20261212-1200)

A maze game built for the [make.fun](https://make.fun) "best maze game" bounty:
https://make.fun/c/best-maze-game-20261212-1200

The tide drowned the temple, and your lantern is the only dawn left. Explore a
seeded, shifting labyrinth by lantern light, chart the map as you go, gather
ember keys to unlock the gold Dawn Gate, and escape before your oil runs dry —
while something with rose-red eyes hunts you through the dark.

## How to play

- **WASD / arrow keys** — walk. **Click** a corridor — pathfind there.
- **Shift** — hurry (burns oil twice as fast). **R** restart, **N** new seed,
  **1/2/3** choose depth, **M** sound on/off.
- Find every **ember key** 🗝, then reach the **Dawn Gate** ☀ to escape.
- **Teal tide gates** breathe open and shut every 13 seconds. They only ever
  block shortcuts, never the one true route — learning them is the fast way home.
- **Lantern oil** drains as you walk and sets how far you can see. Oil flasks
  refill it. If it hits zero, the dark keeps you.
- The **Wraith** wakes after a while and pathfinds toward you. If it touches
  you it drinks 22% of your oil and dissolves back to the far dark.
- The **chart** (right panel) fills in tile by tile as you explore, beside the
  run's timer, step count, keys, score and oil. Three depths, each larger,
  darker and hungrier than the last. Every run is seeded — share a seed, race a friend.

## Run it

Static files, no build step, no network requests. Any static server works:

```sh
node serve.ts        # serves game/ on http://localhost:8080
```

Hand-in (copies `game/` + `screenshots/` to `/output`, writes `dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Structure

- `game/index.html` — the page (canvas + status line)
- `game/src/maze-gen.js` — seeded procedural labyrinth: recursive backtracker,
  braided loops, tide gates on shortcuts only, keys/flasks/embers spread by distance
- `game/src/render.js` — all drawing: lantern light and darkness, the chart
  minimap that fills as you explore, HUD counters, title/win/lose screens
- `game/src/main.js` — game state and loop: movement, oil, tide clock, the Wraith
- `game/src/audio.js` — every sound synthesized with WebAudio (tide drone, chimes)
- `main.ts` — hand-in program; `vendor/makefun-game.ts` — make.fun's dossier library

MIT licensed. Original idea, art, sounds and names.
