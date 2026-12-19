// Screenshot scenes: ?shot=start|play|cockpit|end&seed=1 puts the real game
// into a named moment (same course, same renderer, frozen clock) so the
// screenshots in screenshots/ are honest renders anyone can reproduce.
// shots.json at the repo root lists the exact URLs used.

import { COURSE } from './config.js';

export function shotFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  const seed = Number.parseInt(params.get('seed') ?? '', 10);
  return {
    shot: ['start', 'play', 'cockpit', 'end'].includes(shot) ? shot : null,
    seed: Number.isFinite(seed) ? seed : null,
  };
}

/** Arrange `state` (freshly reset) into the named scene. Returns frozen time. */
export function applyShot(state, name) {
  const { plane, course } = state;
  const time = 12.5;
  if (name === 'start') {
    // On the strip at sunset, throttle up, title over the runway.
    state.mode = 'menu';
    plane.z = 60;
    plane.alt = 2;
    plane.speed = 16;
    plane.throttle = 0.72;
    plane.airborne = false;
    state.best = 18450;
  } else if (name === 'play' || name === 'cockpit') {
    // Mid-course, banking toward ring 5 with three rings already threaded.
    state.mode = 'playing';
    state.camera = name === 'cockpit' ? 'cockpit' : 'chase';
    course.rings.forEach((ring, i) => {
      if (i < 3) { ring.state = 'hit'; ring.centre = 0.8; }
      if (i === 3) { ring.state = 'hit'; ring.centre = 0.62; }
    });
    const next = course.rings[4];
    plane.z = next.z - 295;
    plane.x = next.x - 42;
    plane.alt = next.alt - 17;
    plane.speed = 71;
    plane.throttle = 0.82;
    plane.bank = 0.42;
    plane.pitch = 0.24;
    plane.vspeed = 6.5;
    plane.headingDeg = 16;
    plane.airborne = true;
    plane.hull = 3;
    state.score = 6420;
    state.combo = 3;
    state.elapsed = 58;
    state.stats.ringsHit = 4;
    state.stats.stars = 5;
    state.stats.bestCombo = 3;
    state.banner = { text: 'RING 4 THREADED', sub: '+812 · combo x3', colour: '#7dffce', until: time + 9 };
    // A few taken stars so the route behind reads as flown.
    course.stars.slice(0, 5).forEach((s) => { s.taken = true; });
  } else if (name === 'end') {
    // Delivery complete on the far strip, stats over the sunset.
    state.mode = 'won';
    course.rings.forEach((ring) => { ring.state = 'hit'; ring.centre = 0.7; });
    plane.z = COURSE.landingAt + 240;
    plane.x = 0;
    plane.alt = 2;
    plane.speed = 9;
    plane.throttle = 0;
    plane.airborne = false;
    state.score = 21480;
    state.best = 21480;
    state.elapsed = 132;
    state.stats.ringsHit = COURSE.rings;
    state.stats.stars = 11;
    state.stats.bestCombo = 6;
    state.endReason = 'All 12 rings threaded and a gentle touchdown on the far strip.';
  }
  state.frozen = true;
  return time;
}
