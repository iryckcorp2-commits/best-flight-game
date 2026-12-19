// Sunset Courier: Ring Run - the flight model and game loop.
// Take off from a coastal strip at sunset, thread 12 glowing target rings
// over islands and sea, dodge storm cells, collect stars, then land gently
// on the far runway. Keyboard, mouse and touch all fly the same aircraft;
// C swaps chase and cockpit cameras. No assets, no network: canvas + WebAudio.

import { COURSE, PLANE, SCORE, COLOURS } from './config.js';
import { buildCourse, terrainHeight, nextRing } from './world.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer } from './render.js';
import { shotFromUrl, applyShot } from './shots.js';
import { clamp, approach } from './random.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const input = createInput(canvas);
const audio = createAudio();
const renderer = createRenderer(canvas);
const { shot, seed: urlSeed } = shotFromUrl();

let seed = urlSeed ?? 7;
let state = null;
let clock = 0;
let lastStamp = null;
let warnCooldown = 0;

function announce(message) {
  if (statusEl) statusEl.textContent = message;
}

function freshPlane() {
  return {
    x: 0, alt: 2, z: 0,
    speed: 0, throttle: 0, vspeed: 0,
    bank: 0, pitch: 0, headingDeg: 0,
    hull: PLANE.hull, airborne: false, invuln: 0,
  };
}

function reset(nextSeed) {
  seed = nextSeed;
  state = {
    mode: 'menu',
    camera: 'chase',
    plane: freshPlane(),
    course: buildCourse(seed),
    score: 0,
    combo: 0,
    comboTimer: 0,
    elapsed: 0,
    particles: [],
    banner: null,
    warning: '',
    flash: 0,
    muted: audio.muted,
    best: loadBest(),
    endReason: '',
    frozen: false,
    stats: { ringsHit: 0, stars: 0, bestCombo: 0 },
  };
  announce('Sunset Courier Ring Run. Press Enter to fly.');
}

function loadBest() {
  try { return Number.parseInt(window.localStorage.getItem('sunset-courier-best') ?? '0', 10) || 0; }
  catch { return 0; }
}

function saveBest() {
  if (state.score > state.best) {
    state.best = state.score;
    try { window.localStorage.setItem('sunset-courier-best', String(state.best)); } catch { /* private mode */ }
  }
}

function banner(text, sub, colour = COLOURS.ringNext, seconds = 1.9) {
  state.banner = { text, sub, colour, until: clock + seconds };
  announce(sub ? `${text}. ${sub}` : text);
}

function burst(x, y, colour, count = 26, spread = 190) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = (0.25 + Math.random() * 0.75) * spread;
    state.particles.push({
      x, y,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
      r: 1.6 + Math.random() * 3.2,
      colour,
      life: 0.7 + Math.random() * 0.6,
      maxLife: 1.3,
    });
  }
}

function startFlight() {
  const keepCamera = state.camera;
  reset(seed);
  state.camera = keepCamera;
  state.mode = 'playing';
  audio.unlock();
  banner('CLEARED FOR TAKEOFF', 'Shift for throttle, pull up past 66 knots', COLOURS.warn, 2.6);
}

function endFlight(won, reason) {
  state.mode = won ? 'won' : 'over';
  state.endReason = reason;
  state.warning = '';
  saveBest();
  audio.engine(0, 0, false);
  announce(`${won ? 'Delivery complete' : 'Flight over'}. ${reason} Score ${state.score}. Press Enter to fly again.`);
}

function handleActions() {
  for (const action of input.drainActions()) {
    if (action === 'mute') {
      audio.setMuted(!audio.muted);
      state.muted = audio.muted;
      continue;
    }
    if (action === 'camera') {
      state.camera = state.camera === 'chase' ? 'cockpit' : 'chase';
      banner(state.camera === 'cockpit' ? 'COCKPIT VIEW' : 'CHASE VIEW', '', COLOURS.hudInk, 1.1);
      continue;
    }
    if (state.mode === 'menu' && action === 'confirm') startFlight();
    else if ((state.mode === 'over' || state.mode === 'won') && action === 'confirm') {
      seed += 1;
      startFlight();
    } else if (state.mode === 'playing' && action === 'pause') {
      state.mode = 'paused';
      audio.engine(0, 0, false);
    } else if (state.mode === 'paused' && (action === 'pause' || action === 'confirm')) {
      state.mode = 'playing';
    } else if (action === 'restart' && state.mode !== 'menu') {
      startFlight();
    }
  }
}

function update(dt) {
  const { plane, course } = state;
  state.flash = Math.max(0, state.flash - dt * 2.4);
  updateParticles(dt);
  if (state.mode !== 'playing') return;

  state.elapsed += dt;
  warnCooldown = Math.max(0, warnCooldown - dt);
  if (state.comboTimer > 0) {
    state.comboTimer -= dt;
    if (state.comboTimer <= 0) state.combo = 0;
  }
  plane.invuln = Math.max(0, plane.invuln - dt);

  const { roll, pitch } = input.axes();
  plane.throttle = clamp(plane.throttle + input.throttleDelta() * dt, 0, 1);
  plane.bank = approach(plane.bank, roll * PLANE.maxBank, PLANE.bankRate, dt);
  plane.pitch = approach(plane.pitch, pitch, 3.2, dt);
  plane.headingDeg = approach(plane.headingDeg, plane.bank * 42, 1.6, dt);

  // Airspeed: engine pulls toward throttle speed, climbing bleeds it off,
  // diving gives it back. The brake only bites on the ground.
  const targetSpeed = plane.throttle * PLANE.maxSpeed;
  plane.speed += (targetSpeed - plane.speed) * (plane.airborne ? 0.34 : 0.5) * dt;
  if (plane.airborne) plane.speed -= plane.vspeed * 0.16 * dt;
  if (!plane.airborne && input.brake()) plane.speed = Math.max(0, plane.speed - 26 * dt);
  plane.speed = clamp(plane.speed, 0, PLANE.maxSpeed + 26);

  const prevZ = plane.z;
  plane.z += plane.speed * dt;

  if (!plane.airborne) {
    plane.alt = 2;
    plane.vspeed = 0;
    plane.x = approach(plane.x, roll * 14, 1.4, dt);
    if (plane.speed >= PLANE.rotateSpeed && pitch > 0.25) {
      plane.airborne = true;
      plane.alt = 8; // clear of the strip so the ground check does not bite
      plane.vspeed = 8;
      banner('AIRBORNE', 'Follow the green chevron to ring 1', COLOURS.ringNext, 2.0);
    } else if (plane.z > COURSE.runwayLength + 30 && plane.speed > 12) {
      audio.crash();
      endFlight(false, 'You ran out of strip. Rotate past 66 knots with W or the up arrow.');
      return;
    }
  } else {
    const lift = clamp(plane.speed / PLANE.rotateSpeed, 0, 1.25);
    const stalling = plane.speed < PLANE.stallSpeed;
    const wantedVspeed = pitch * PLANE.climbRate * lift - (stalling ? 17 : 0);
    plane.vspeed = approach(plane.vspeed, wantedVspeed, 1.9, dt);
    plane.alt += plane.vspeed * dt;
    plane.x += Math.sin(plane.bank) * plane.speed * 0.62 * dt;
    plane.x = clamp(plane.x, -COURSE.courseHalfWidth - 160, COURSE.courseHalfWidth + 160);
    if (plane.alt > COURSE.ceiling) {
      plane.alt = COURSE.ceiling;
      plane.vspeed = Math.min(plane.vspeed, 0);
    }
    state.warning = stalling
      ? 'STALL - NOSE DOWN, ADD THROTTLE'
      : plane.alt - terrainHeight(plane.x, plane.z) < 30 && plane.vspeed < -2
        ? 'TERRAIN - PULL UP'
        : '';
    if (state.warning && warnCooldown <= 0) {
      audio.warning();
      warnCooldown = 0.85;
    }
    checkGround();
    if (state.mode !== 'playing') return;
  }

  checkRings(prevZ);
  checkPickupsAndHazards(prevZ);
  audio.engine(plane.throttle, plane.speed, state.mode === 'playing');
  spawnTrail(dt);
}

function checkGround() {
  const { plane, course } = state;
  const ground = terrainHeight(plane.x, plane.z);
  if (plane.alt > ground + 2.2) return;
  const onFarStrip = plane.z >= COURSE.landingAt - 10
    && plane.z <= COURSE.landingAt + COURSE.runwayLength
    && Math.abs(plane.x) <= 21;
  const ringsDone = course.rings.every((r) => r.state !== 'pending');
  if (onFarStrip && ringsDone) {
    const gentle = plane.vspeed > -6.5 && plane.speed < 56;
    const firm = plane.vspeed > -11 && plane.speed < 74;
    if (gentle || firm) {
      plane.alt = 2;
      plane.airborne = false;
      const timeBonus = Math.max(0, Math.round((SCORE.parSeconds - state.elapsed) * SCORE.timeBonusPerSecond));
      const gained = SCORE.landing + (gentle ? SCORE.gentleLanding : 0) + timeBonus;
      state.score += gained;
      audio.touchdown(gentle);
      burst(window.innerWidth / 2, window.innerHeight * 0.66, '#7dffce', 44, 260);
      endFlight(true, gentle
        ? `A feather-soft touchdown. Landing bonus +${gained} (time bonus ${timeBonus}).`
        : `Down safely, a little firm. Landing bonus +${gained} (time bonus ${timeBonus}).`);
    } else {
      audio.crash();
      endFlight(false, plane.speed >= 74
        ? 'Too fast over the threshold: cut throttle with Q and flare before touchdown.'
        : 'You dropped it in. Flare with a gentle pull-up just above the strip.');
    }
    return;
  }
  if (onFarStrip && !ringsDone) {
    audio.crash();
    endFlight(false, 'You landed before the delivery was done. Thread every ring first.');
    return;
  }
  audio.crash();
  state.flash = 1;
  endFlight(false, ground > 8
    ? 'You clipped the island. Watch the terrain warning and climb earlier.'
    : 'You ditched in the sea. Keep the nose up and the speed alive.');
}

function checkRings(prevZ) {
  const { plane, course } = state;
  for (const ring of course.rings) {
    if (ring.state !== 'pending') continue;
    if (prevZ < ring.z && plane.z >= ring.z) {
      const dist = Math.hypot(plane.x - ring.x, plane.alt - ring.alt);
      if (dist <= ring.radius) {
        ring.state = 'hit';
        ring.centre = 1 - dist / ring.radius;
        state.combo += 1;
        state.comboTimer = 14;
        state.stats.ringsHit += 1;
        state.stats.bestCombo = Math.max(state.stats.bestCombo, state.combo);
        const gained = Math.round((SCORE.ring + SCORE.ringCentreBonus * ring.centre) * (1 + (state.combo - 1) * 0.25));
        state.score += gained;
        audio.ring(ring.centre);
        burst(window.innerWidth / 2, window.innerHeight * 0.44, '#7dffce', 30, 220);
        const left = course.rings.filter((r) => r.state === 'pending').length;
        banner(
          ring.centre > 0.78 ? `BULLSEYE - RING ${ring.index + 1}` : `RING ${ring.index + 1} THREADED`,
          left > 0 ? `+${gained} · combo x${state.combo} · ${left} to go` : `+${gained} · course clear, land on the far strip`,
        );
      } else {
        ring.state = 'missed';
        state.combo = 0;
        audio.miss();
        const left = course.rings.filter((r) => r.state === 'pending').length;
        banner(`RING ${ring.index + 1} MISSED`, left > 0 ? 'Keep flying: the next ring is lit green' : 'Course done: land on the far strip', COLOURS.warn);
      }
    }
  }
}

function checkPickupsAndHazards(prevZ) {
  const { plane, course } = state;
  for (const star of course.stars) {
    if (star.taken) continue;
    const d = Math.hypot(plane.x - star.x, plane.alt - star.alt, (plane.z - star.z) * 0.7);
    if (d < 27) {
      star.taken = true;
      state.stats.stars += 1;
      state.score += SCORE.star;
      audio.star();
      burst(window.innerWidth / 2, window.innerHeight * 0.5, '#ffd23e', 16, 150);
      banner('STAR +150', '', '#ffd23e', 0.9);
    }
  }
  for (const storm of course.storms) {
    if (storm.hit || storm.passed) continue;
    const lateral = Math.hypot(plane.x - storm.x, plane.alt - storm.alt);
    const along = Math.abs(plane.z - storm.z);
    if (along < storm.radius * 0.7 && lateral < storm.radius * 0.82 && plane.invuln <= 0) {
      storm.hit = true;
      plane.hull -= 1;
      plane.invuln = 1.6;
      plane.speed *= 0.74;
      plane.vspeed -= 7;
      state.combo = 0;
      state.flash = 1;
      audio.thud();
      burst(window.innerWidth / 2, window.innerHeight * 0.55, '#ff6b6b', 34, 240);
      if (plane.hull <= 0) {
        audio.crash();
        endFlight(false, 'The third storm cell tore the airframe apart. Give the dark clouds a wide berth.');
        return;
      }
      banner('STORM HIT', `Hull ${plane.hull} of 3 - climb or dive clear of the dark cells`, COLOURS.bad, 2.0);
    } else if (prevZ < storm.z && plane.z >= storm.z) {
      storm.passed = true;
      if (lateral >= storm.radius * 0.82 && lateral < storm.radius + 20 && plane.airborne) {
        state.score += SCORE.nearMiss;
        banner('NEAR MISS +120', 'Skimming the storm edge', COLOURS.warn, 1.1);
      }
    }
  }
  // Flying far past the landing strip with the course done ends the run.
  if (plane.z > COURSE.landingAt + COURSE.runwayLength + 900 && !nextRing(course)) {
    endFlight(false, 'You overflew the far strip. Slow down, descend, and put it on the numbers.');
  }
}

function spawnTrail(dt) {
  const { plane } = state;
  if (!plane.airborne || plane.throttle < 0.25) return;
  if (Math.random() > dt * 42) return;
  state.particles.push({
    x: window.innerWidth / 2 + plane.bank * window.innerWidth * 0.045 + (Math.random() * 2 - 1) * 9,
    y: window.innerHeight * 0.7,
    vx: (Math.random() * 2 - 1) * 16,
    vy: 46 + Math.random() * 30,
    r: 2 + Math.random() * 3.4,
    colour: 'rgba(255,217,180,0.8)',
    life: 0.55,
    maxLife: 0.55,
  });
}

function updateParticles(dt) {
  for (const pt of state.particles) {
    pt.life -= dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += 130 * dt;
  }
  state.particles = state.particles.filter((pt) => pt.life > 0);
}

function frame(stamp) {
  requestAnimationFrame(frame);
  if (lastStamp === null) lastStamp = stamp;
  const dt = clamp((stamp - lastStamp) / 1000, 0, 0.05);
  lastStamp = stamp;
  if (state.frozen) {
    renderer.draw(state, clock);
    return;
  }
  clock += dt;
  handleActions();
  update(dt);
  renderer.draw(state, clock);
}

reset(seed);
if (shot) clock = applyShot(state, shot);
window.__sunsetCourier = { get state() { return state; }, startFlight };
requestAnimationFrame(frame);
