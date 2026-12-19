# best-flight-game

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/iryckcorp2-commits/best-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/iryckcorp2-commits/best-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**Sunset Courier: Ring Run** - a sunset flight game in the browser. Take off from a coastal runway, thread 12 glowing target rings over fractal islands and a warm sea, dodge storm cells with lightning and rain, collect stars, then land gently on the far strip. Chase camera and cockpit view, a lit instrument panel (artificial horizon, compass tape, altimeter, airspeed), synthesized engine and chime audio, and no assets or network requests: plain canvas and WebAudio.

## How to fly

- **Steer:** arrow keys / WASD, mouse, or touch drag
- **Throttle:** Shift up, Q down, B brakes on the ground
- **Camera:** C swaps chase and cockpit views
- **Pause:** P · **Sound:** M · **Restart:** R

Roll down the strip, pull up past 66 knots, and follow the green chevron to each ring. Passing near a ring's centre and chaining rings without a miss builds your combo multiplier. Skimming a storm cell earns a near-miss bonus; hitting one costs hull (you have three). After the last ring, slow down, descend, and flare just above the far runway for the gentle-landing and time bonuses. Watch the stall and terrain warnings, and keep an eye on altitude, speed and heading on the HUD and gauges.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

The entrypoint the grader runs copies `game/` and `screenshots/` to `/output` and writes `dossier.json`:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots are real renders of the frozen scenes in `game/src/shots.js`, listed in `shots.json` (for example `http://localhost:8080/?shot=play&seed=1`).

## Layout

- `main.ts` - Node 22 entrypoint: hands in `game/`, `screenshots/` and `dossier.json`
- `game/index.html` - the page (static, offline)
- `game/src/config.js` - course, aircraft, scoring and colour tuning
- `game/src/world.js` - seeded course: rings, stars, storms, clouds, terrain heightfield
- `game/src/render.js` - pseudo-3D chase/cockpit renderer, HUD and instrument panel
- `game/src/main.js` - flight model and game loop
- `game/src/input.js` - keyboard, mouse and touch
- `game/src/audio.js` - synthesized WebAudio engine, chimes and warnings
- `game/src/shots.js` - reproducible screenshot scenes
- `vendor/makefun-game.ts` - the make.fun dossier library, copied from the kit unchanged
- `screenshots/` - four renders: title on the strip, chase view, cockpit view, delivery complete

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
