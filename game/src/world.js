// The world: a seeded coastal course at sunset. Rings mark the route, stars
// reward detours, storm clouds punish the direct line, and the terrain is a
// fractal heightfield of islands in a warm sea. Everything is a pure function
// of the seed, so a screenshot scene is the same course a player flies.

import { COURSE } from './config.js';
import { makeRng, fbm, clamp } from './random.js';

/**
 * Terrain height in metres at course coordinates: x lateral (0 = centreline),
 * z along the course. Sea level is 0; the two runways sit on flattened pads.
 */
export function terrainHeight(x, z) {
  // Flattened pads under the takeoff strip and the landing strip.
  const pad = (z0, z1) => {
    const dz = z < z0 ? z0 - z : z > z1 ? z - z1 : 0;
    const dx = Math.max(0, Math.abs(x) - 46);
    const d = Math.hypot(dx, dz);
    return clamp(1 - d / 260, 0, 1);
  };
  const flat = Math.max(
    pad(-80, COURSE.runwayLength + 60),
    pad(COURSE.landingAt - 60, COURSE.landingAt + COURSE.runwayLength + 80),
  );
  // Islands rise away from the centreline so the ring route stays flyable,
  // with headlands that still punish flying too low and too wide.
  const side = clamp((Math.abs(x) - 90) / 420, 0, 1);
  const n = fbm(x / 520 + 13.7, z / 520 + 4.2, 4);
  const ridge = fbm(x / 1500 + 40.1, z / 1500 + 9.3, 3);
  let h = (n - 0.46) * 210 * (0.25 + side) + Math.max(0, ridge - 0.58) * 380 * side;
  h = Math.max(0, h);
  return h * (1 - flat) + 2 * flat;
}

/** Build the whole course for a seed: rings, stars, storms and clouds. */
export function buildCourse(seed) {
  const rng = makeRng(seed * 7919 + 17);
  const rings = [];
  let x = 0;
  let alt = 120;
  for (let i = 0; i < COURSE.rings; i++) {
    // A wandering route: each ring steps sideways and up/down from the last,
    // always reachable from it at cruise speed.
    x = clamp(x + (rng() * 2 - 1) * 150, -COURSE.courseHalfWidth + 40, COURSE.courseHalfWidth - 40);
    alt = clamp(alt + (rng() * 2 - 1) * 95, 55, 300);
    if (i === 0) { x *= 0.35; alt = 108 + rng() * 34; } // a kind first ring after takeoff
    rings.push({
      index: i,
      x,
      alt,
      z: COURSE.firstRingAt + i * COURSE.ringSpacing,
      radius: COURSE.ringRadius - Math.min(6, i * 0.5), // later rings a touch tighter
      state: 'pending', // pending | hit | missed
      centre: 0,        // 0..1 how central the pass was
    });
  }

  const stars = [];
  for (let i = 0; i < 26; i++) {
    const z = 500 + rng() * (COURSE.landingAt - 700);
    stars.push({
      x: (rng() * 2 - 1) * (COURSE.courseHalfWidth - 20),
      alt: 45 + rng() * 260,
      z,
      taken: false,
      spin: rng() * Math.PI * 2,
    });
  }

  const storms = [];
  for (let i = 0; i < 14; i++) {
    const z = 1100 + i * 470 + rng() * 260;
    // Keep storms off the exact ring centres: a threat near the line, not on it.
    let sx = (rng() * 2 - 1) * COURSE.courseHalfWidth;
    const near = rings.reduce((best, r) => (Math.abs(r.z - z) < Math.abs(best.z - z) ? r : best), rings[0]);
    if (Math.abs(sx - near.x) < 70) sx += sx < near.x ? -110 : 110;
    storms.push({
      x: clamp(sx, -COURSE.courseHalfWidth, COURSE.courseHalfWidth),
      alt: 60 + rng() * 230,
      z,
      radius: 34 + rng() * 22,
      seed: rng() * 1000,
      passed: false,
      hit: false,
    });
  }

  const clouds = [];
  for (let i = 0; i < 90; i++) {
    clouds.push({
      x: (rng() * 2 - 1) * 900,
      alt: 90 + rng() * 330,
      z: rng() * (COURSE.landingAt + 1600) - 400,
      scale: 60 + rng() * 150,
      seed: rng() * 1000,
      warm: rng(),
    });
  }

  const birds = [];
  for (let i = 0; i < 7; i++) {
    birds.push({
      x: (rng() * 2 - 1) * 220,
      alt: 90 + rng() * 180,
      z: 800 + rng() * (COURSE.landingAt - 1200),
      phase: rng() * Math.PI * 2,
      drift: 6 + rng() * 8,
    });
  }

  return { rings, stars, storms, clouds, birds, seed };
}

/** The next ring still to fly, or null once the course is done. */
export function nextRing(course) {
  return course.rings.find((r) => r.state === 'pending') ?? null;
}
