// Rendering: a pseudo-3D chase camera (C for cockpit) over a fractal coast
// at sunset. Everything is drawn with canvas paths, no images: sky and sun,
// island terrain strips with distance fog, runways with edge lights, glowing
// target rings, storm clouds with lightning, the aircraft in frame, and a
// lit instrument panel (artificial horizon, compass, altimeter, speed).

import { COURSE, COLOURS } from './config.js';
import { terrainHeight } from './world.js';
import { clamp, lerp, hash2 } from './random.js';

function mix(hexA, hexB, t) {
  const pa = [1, 3, 5].map((i) => parseInt(hexA.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(hexB.slice(i, i + 2), 16));
  const c = pa.map((v, i) => Math.round(lerp(v, pb[i], clamp(t, 0, 1))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 0;
  let H = 0;

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  function draw(state, time) {
    const { plane, course, mode } = state;
    const cockpit = state.camera === 'cockpit';
    const focal = H * 1.12;
    const camX = plane.x * (cockpit ? 1 : 0.72);
    const camAlt = plane.alt + (cockpit ? 2.5 : 15);
    const horizonY = H * 0.455 - plane.pitch * H * 0.16 + (cockpit ? 0 : H * 0.02);

    // Project a world point (x lateral, alt, z along course) to the screen.
    const project = (x, alt, z) => {
      const d = z - plane.z + 55;
      return {
        x: W / 2 + ((x - camX) * focal) / d,
        y: horizonY + ((camAlt - alt) * focal) / d,
        d,
        scale: focal / d,
      };
    };

    drawSky(time, plane);
    ctx.save();
    // The world rolls a little against the bank; the HUD stays level.
    ctx.translate(W / 2, horizonY);
    ctx.rotate(-plane.bank * 0.38);
    ctx.translate(-W / 2, -horizonY);
    drawMountains(plane, horizonY);
    drawTerrain(plane, project);
    drawRunway(project, -60, COURSE.runwayLength, time, plane.z);
    drawRunway(project, COURSE.landingAt, COURSE.landingAt + COURSE.runwayLength, time, plane.z);
    drawObjects(state, project, time);
    ctx.restore();

    drawParticles(state);
    if (cockpit) drawCockpit(state, time);
    else drawAircraft(state, time);
    drawSpeedLines(state, time);
    drawHud(state, time);
    drawPanel(state);
    if (mode !== 'playing') drawOverlay(state, time);
    drawVignette(state);
  }

  function drawSky(time, plane) {
    const g = ctx.createLinearGradient(0, 0, 0, H * 0.72);
    g.addColorStop(0, COLOURS.skyTop);
    g.addColorStop(0.42, COLOURS.skyMid);
    g.addColorStop(0.72, COLOURS.skyLow);
    g.addColorStop(1, COLOURS.horizon);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // Early stars up high, fading toward the sunset.
    ctx.fillStyle = 'rgba(255,244,224,0.8)';
    for (let i = 0; i < 90; i++) {
      const sx = hash2(i, 7) * W;
      const sy = hash2(i, 13) * H * 0.34;
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * 0.7 + i));
      ctx.globalAlpha = (1 - sy / (H * 0.4)) * 0.75 * tw;
      ctx.fillRect(sx, sy, 1.6, 1.6);
    }
    ctx.globalAlpha = 1;
    // The sun, low and a little left of the course, with a warm halo.
    const sunX = W * 0.38 - plane.x * 0.12;
    const sunY = H * 0.455 - plane.pitch * H * 0.16 - H * 0.055;
    const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, H * 0.52);
    halo.addColorStop(0, 'rgba(255,217,138,0.95)');
    halo.addColorStop(0.16, 'rgba(255,179,107,0.55)');
    halo.addColorStop(1, 'rgba(255,140,90,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, W, H * 0.8);
    ctx.beginPath();
    ctx.arc(sunX, sunY, H * 0.045, 0, Math.PI * 2);
    ctx.fillStyle = COLOURS.sun;
    ctx.fill();
  }

  function drawMountains(plane, horizonY) {
    // Two silhouette ridges on the horizon, drifting slowly with the flight.
    for (const [base, amp, colour, speed] of [
      [0.012, 0.075, 'rgba(74,44,96,0.85)', 0.012],
      [0.004, 0.045, 'rgba(52,34,78,0.95)', 0.03],
    ]) {
      ctx.beginPath();
      ctx.moveTo(-40, horizonY + 4);
      for (let sx = -40; sx <= W + 40; sx += 26) {
        const n = hash2(Math.floor(sx / 26 + plane.z * speed), Math.floor(amp * 1000));
        const n2 = hash2(Math.floor(sx / 26 + plane.z * speed) + 1, Math.floor(amp * 1000));
        const peak = lerp(n, n2, (sx % 26) / 26);
        ctx.lineTo(sx, horizonY - H * (base + peak * amp) + 4);
      }
      ctx.lineTo(W + 40, horizonY + 4);
      ctx.closePath();
      ctx.fillStyle = colour;
      ctx.fill();
    }
  }

  function drawTerrain(plane, project) {
    // Strips from far to near; each strip is a row of quads coloured by the
    // height at its centre, fogged toward the horizon colour with distance.
    const strips = [];
    for (let i = 0; i < 44; i++) strips.push(26 * Math.pow(1.135, i));
    const segX = [];
    for (let i = 0; i <= 30; i++) segX.push(-1500 + i * 100);
    for (let s = strips.length - 2; s >= 0; s--) {
      const dNear = strips[s];
      const dFar = strips[s + 1];
      const zNear = plane.z + dNear;
      const zFar = plane.z + dFar;
      const fog = clamp(dNear / 2400, 0, 1);
      for (let i = 0; i < segX.length - 1; i++) {
        const x0 = segX[i];
        const x1 = segX[i + 1];
        const hMid = terrainHeight((x0 + x1) / 2, (zNear + zFar) / 2);
        let colour;
        if (hMid < 1.6) colour = mix(COLOURS.seaNear, COLOURS.seaFar, fog);
        else if (hMid < 7) colour = mix(COLOURS.sand, COLOURS.horizon, fog * 0.75);
        else if (hMid < 85) colour = mix(COLOURS.grassNear, COLOURS.grassFar, clamp(hMid / 85, 0, 1));
        else colour = mix('#4a5d4e', COLOURS.rock, clamp((hMid - 85) / 130, 0, 1));
        if (hMid >= 1.6) colour = mix(rgbToHex(colour), COLOURS.horizon, fog * 0.62);
        const a = project(x0, terrainHeight(x0, zFar), zFar);
        const b = project(x1, terrainHeight(x1, zFar), zFar);
        const c = project(x1, terrainHeight(x1, zNear), zNear);
        const e = project(x0, terrainHeight(x0, zNear), zNear);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(c.x, c.y);
        ctx.lineTo(e.x, e.y);
        ctx.closePath();
        ctx.fillStyle = colour;
        ctx.fill();
        // Stroke in the same colour to seal hairline seams between strips.
        ctx.strokeStyle = colour;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      // Sun glints on the water: short warm dashes that shimmer by strip.
      if (dNear < 900) {
        ctx.strokeStyle = `rgba(255,190,120,${0.16 * (1 - dNear / 900)})`;
        ctx.lineWidth = 1.4;
        for (let i = 0; i < 7; i++) {
          const gx = (hash2(s * 7 + i, Math.floor(plane.z / 90)) * 2 - 1) * 620;
          if (terrainHeight(gx, zNear) > 2) continue;
          const p = project(gx, 0.4, zNear);
          const len = 8 + hash2(i, s) * 26 * p.scale * 0.06;
          ctx.beginPath();
          ctx.moveTo(p.x - len, p.y);
          ctx.lineTo(p.x + len, p.y);
          ctx.stroke();
        }
      }
    }
  }

  function rgbToHex(rgb) {
    if (rgb.startsWith('#')) return rgb;
    const m = rgb.match(/\d+/g).map(Number);
    return '#' + m.map((v) => v.toString(16).padStart(2, '0')).join('');
  }

  function drawRunway(project, zStart, z1, time, planeZ) {
    // Clip the strip at the camera: projecting a point behind the aircraft
    // would flip the polygon across the whole screen.
    const z0 = Math.max(zStart, planeZ - 38);
    if (z1 <= z0) return;
    const near = project(0, 2, z0);
    const far = project(0, 2, z1);
    if (far.d < 30 || near.d > 3400) return;
    const half = 19;
    const a = project(-half, 2, z0);
    const b = project(half, 2, z0);
    const c = project(half, 2, z1);
    const e = project(-half, 2, z1);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(e.x, e.y);
    ctx.closePath();
    ctx.fillStyle = COLOURS.runway;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,244,224,0.75)';
    ctx.lineWidth = Math.max(1, near.scale * 0.5);
    ctx.stroke();
    // Centreline dashes and threshold bars.
    ctx.fillStyle = 'rgba(255,244,224,0.92)';
    for (let z = z0 + 26; z < z1 - 10; z += 46) {
      const p0 = project(-1.1, 2.2, z);
      const p1 = project(1.1, 2.2, z);
      const p2 = project(1.1, 2.2, z + 22);
      const p3 = project(-1.1, 2.2, z + 22);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y);
      ctx.closePath(); ctx.fill();
    }
    for (const z of [zStart + 8, z1 - 14]) {
      if (z < planeZ - 30) continue;
      for (let i = -3; i <= 3; i++) {
        if (i === 0) continue;
        const p0 = project(i * 4.6 - 1.4, 2.2, z);
        const p1 = project(i * 4.6 + 1.4, 2.2, z);
        const p2 = project(i * 4.6 + 1.4, 2.2, z + 12);
        const p3 = project(i * 4.6 - 1.4, 2.2, z + 12);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y);
        ctx.closePath(); ctx.fill();
      }
    }
    // Edge lights, pulsing gently: the strip reads from far away at dusk.
    const pulse = 0.72 + 0.28 * Math.sin(time * 3.2);
    for (let z = z0; z <= z1; z += 44) {
      for (const side of [-half - 2.5, half + 2.5]) {
        const p = project(side, 3, z);
        if (p.d < 20) continue;
        const r = clamp(p.scale * 1.5, 1, 5);
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,217,138,${pulse})`;
        ctx.fill();
      }
    }
  }

  function drawObjects(state, project, time) {
    const { plane, course } = state;
    const items = [];
    for (const cloud of course.clouds) items.push({ kind: 'cloud', o: cloud, d: cloud.z - plane.z });
    for (const storm of course.storms) if (!storm.hit) items.push({ kind: 'storm', o: storm, d: storm.z - plane.z });
    for (const star of course.stars) if (!star.taken) items.push({ kind: 'star', o: star, d: star.z - plane.z });
    for (const ring of course.rings) if (ring.state === 'pending') items.push({ kind: 'ring', o: ring, d: ring.z - plane.z });
    for (const bird of course.birds) items.push({ kind: 'bird', o: bird, d: bird.z - plane.z });
    items.sort((a, b) => b.d - a.d);
    const next = course.rings.find((r) => r.state === 'pending');
    for (const item of items) {
      if (item.d < -70 || item.d > 2900) continue;
      if (item.kind === 'cloud') drawCloud(project, item.o, time, false);
      else if (item.kind === 'storm') drawStorm(project, item.o, time);
      else if (item.kind === 'star') drawStar(project, item.o, time);
      else if (item.kind === 'ring') drawRing(project, item.o, item.o === next, time);
      else if (item.kind === 'bird') drawBird(project, item.o, time);
    }
    // Guide chevron toward the next ring (or the strip once rings are done).
    const target = next
      ? { x: next.x, alt: next.alt, z: next.z, label: `RING ${next.index + 1}` }
      : { x: 0, alt: 26, z: COURSE.landingAt + 120, label: 'LAND' };
    const p = project(target.x, target.alt, target.z);
    if (p.d > 40 && state.mode === 'playing') {
      const cx = clamp(p.x, 54, W - 54);
      const cy = clamp(p.y, 74, H - 190);
      const bob = Math.sin(time * 4) * 4;
      ctx.save();
      ctx.translate(cx, cy + bob);
      ctx.fillStyle = next ? COLOURS.ringNext : COLOURS.good;
      ctx.beginPath();
      ctx.moveTo(0, 12); ctx.lineTo(-10, -4); ctx.lineTo(-3.5, -4); ctx.lineTo(-3.5, -13);
      ctx.lineTo(3.5, -13); ctx.lineTo(3.5, -4); ctx.lineTo(10, -4);
      ctx.closePath(); ctx.fill();
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${target.label} ${Math.max(0, Math.round(p.d))}m`, 0, 28);
      ctx.restore();
    }
  }

  function puff(x, y, r, colour, alpha) {
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = colour;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawCloud(project, cloud, time, dark) {
    const p = project(cloud.x, cloud.alt, cloud.z);
    const r = cloud.scale * p.scale * 0.5;
    if (r < 2 || p.x < -r * 3 || p.x > W + r * 3) return;
    const fog = clamp(p.d / 2600, 0, 1);
    const top = dark ? '#4a4266' : mix('#ffd9c2', COLOURS.horizon, fog * 0.6);
    const base = dark ? COLOURS.storm : mix('#c97a8a', COLOURS.skyMid, fog * 0.6);
    for (let i = 0; i < 7; i++) {
      const ox = (hash2(i, cloud.seed) * 2 - 1) * r * 1.25;
      const oy = (hash2(i + 20, cloud.seed) * 2 - 1) * r * 0.34;
      const rr = r * (0.42 + hash2(i + 40, cloud.seed) * 0.5);
      puff(p.x + ox, p.y + oy + rr * 0.24, rr, base, dark ? 0.92 : 0.5);
      puff(p.x + ox, p.y + oy, rr * 0.86, top, dark ? 0.95 : 0.55);
    }
  }

  function drawStorm(project, storm, time) {
    const p = project(storm.x, storm.alt, storm.z);
    const r = storm.radius * p.scale;
    if (r < 3) return;
    drawCloud(project, { x: storm.x, alt: storm.alt, z: storm.z, scale: storm.radius * 2.3, seed: storm.seed }, time, true);
    // Rain shaft below the cell.
    ctx.strokeStyle = 'rgba(150,170,220,0.35)';
    ctx.lineWidth = Math.max(1, r * 0.03);
    for (let i = 0; i < 9; i++) {
      const ox = (hash2(i, storm.seed + 3) * 2 - 1) * r * 0.9;
      const fall = ((time * 160 + i * 37) % Math.max(20, r * 1.5));
      ctx.beginPath();
      ctx.moveTo(p.x + ox, p.y + r * 0.35 + fall);
      ctx.lineTo(p.x + ox - r * 0.06, p.y + r * 0.35 + fall + r * 0.22);
      ctx.stroke();
    }
    // Lightning: brief forks on a seeded rhythm.
    const phase = (time * 0.45 + storm.seed) % 1;
    if (phase < 0.05 && p.d < 1500) {
      ctx.strokeStyle = 'rgba(255,246,190,0.95)';
      ctx.lineWidth = Math.max(1.2, r * 0.045);
      ctx.beginPath();
      let lx = p.x + (hash2(1, storm.seed) * 2 - 1) * r * 0.4;
      let ly = p.y + r * 0.3;
      ctx.moveTo(lx, ly);
      for (let i = 0; i < 4; i++) {
        lx += (hash2(i + 5, storm.seed) * 2 - 1) * r * 0.22;
        ly += r * 0.34;
        ctx.lineTo(lx, ly);
      }
      ctx.stroke();
    }
  }

  function drawStar(project, star, time) {
    const p = project(star.x, star.alt + Math.sin(time * 2 + star.spin) * 3, star.z);
    const r = clamp(9 * p.scale, 2, 30);
    if (r < 2.2) return;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(time * 1.6 + star.spin);
    ctx.shadowColor = '#ffd23e';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 === 0 ? r : r * 0.45;
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const px = Math.cos(a) * rr;
      const py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#ffd23e';
    ctx.fill();
    ctx.restore();
  }

  function drawRing(project, ring, isNext, time) {
    const p = project(ring.x, ring.alt, ring.z);
    const r = ring.radius * p.scale;
    if (r < 3) return;
    const colour = isNext ? COLOURS.ringNext : COLOURS.ring;
    if (isNext) {
      // A soft beacon pillar so the target reads through haze and cloud.
      const ground = project(ring.x, 0, ring.z);
      const grad = ctx.createLinearGradient(0, p.y, 0, ground.y);
      grad.addColorStop(0, 'rgba(125,255,206,0.30)');
      grad.addColorStop(1, 'rgba(125,255,206,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(p.x - r * 0.16, p.y, r * 0.32, Math.max(0, ground.y - p.y));
    }
    ctx.save();
    ctx.shadowColor = colour;
    ctx.shadowBlur = isNext ? 26 : 12;
    ctx.strokeStyle = colour;
    ctx.lineWidth = clamp(r * 0.14, 2, 15);
    ctx.setLineDash([r * 0.55, r * 0.22]);
    ctx.lineDashOffset = -time * r * 0.9;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = clamp(r * 0.045, 1, 4);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.stroke();
    // Centre pip: the bullseye the bonus is measured against.
    ctx.beginPath();
    ctx.arc(p.x, p.y, clamp(r * 0.06, 1.5, 6), 0, Math.PI * 2);
    ctx.fillStyle = colour;
    ctx.fill();
    ctx.restore();
  }

  function drawBird(project, bird, time) {
    const bx = bird.x + Math.sin(time * 0.24 + bird.phase) * bird.drift * 4;
    const p = project(bx, bird.alt + Math.sin(time * 1.3 + bird.phase) * 4, bird.z);
    const s = clamp(7 * p.scale, 1.5, 22);
    if (s < 2) return;
    const flap = Math.sin(time * 9 + bird.phase) * s * 0.55;
    ctx.strokeStyle = 'rgba(30,20,48,0.9)';
    ctx.lineWidth = Math.max(1.2, s * 0.14);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p.x - s, p.y - flap);
    ctx.quadraticCurveTo(p.x - s * 0.4, p.y + s * 0.25, p.x, p.y);
    ctx.quadraticCurveTo(p.x + s * 0.4, p.y + s * 0.25, p.x + s, p.y - flap);
    ctx.stroke();
  }

  function drawParticles(state) {
    for (const pt of state.particles) {
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1) * 0.85;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fillStyle = pt.colour;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawAircraft(state, time) {
    const { plane } = state;
    const cx = W / 2 + plane.bank * W * 0.045;
    const cy = H * 0.665 - plane.pitch * H * 0.035;
    const s = Math.min(W, H) / 620;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(plane.bank * 0.92);
    ctx.scale(s, s);
    // Soft shadow of the airframe against the sunset haze.
    ctx.fillStyle = 'rgba(20,10,40,0.25)';
    ctx.beginPath(); ctx.ellipse(0, 34, 150, 20, 0, 0, Math.PI * 2); ctx.fill();
    // Main wing, swept, with warm top light and teal tips.
    const wing = ctx.createLinearGradient(0, -16, 0, 26);
    wing.addColorStop(0, '#f4f0e6');
    wing.addColorStop(0.55, '#cbb8c9');
    wing.addColorStop(1, '#7a6a94');
    ctx.fillStyle = wing;
    ctx.beginPath();
    ctx.moveTo(-168, 20); ctx.lineTo(-38, -8); ctx.lineTo(38, -8); ctx.lineTo(168, 20);
    ctx.lineTo(158, 34); ctx.lineTo(34, 14); ctx.lineTo(-34, 14); ctx.lineTo(-158, 34);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#17b8a6';
    ctx.beginPath();
    ctx.moveTo(-168, 20); ctx.lineTo(-128, 11); ctx.lineTo(-122, 25); ctx.lineTo(-158, 34);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(168, 20); ctx.lineTo(128, 11); ctx.lineTo(122, 25); ctx.lineTo(158, 34);
    ctx.closePath(); ctx.fill();
    // Tailplane and fin.
    ctx.fillStyle = '#e8e0d8';
    ctx.beginPath();
    ctx.moveTo(-62, 52); ctx.lineTo(-14, 40); ctx.lineTo(14, 40); ctx.lineTo(62, 52);
    ctx.lineTo(56, 62); ctx.lineTo(-56, 62);
    ctx.closePath(); ctx.fill();
    const fin = ctx.createLinearGradient(0, -52, 0, 46);
    fin.addColorStop(0, '#ff8a5c');
    fin.addColorStop(1, '#d94f6a');
    ctx.fillStyle = fin;
    ctx.beginPath();
    ctx.moveTo(-7, 44); ctx.lineTo(-5, -46); ctx.quadraticCurveTo(0, -58, 8, -48);
    ctx.lineTo(10, 44);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff4e0';
    ctx.beginPath(); ctx.arc(1, -26, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d94f6a';
    ctx.font = '900 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SC', 1, -22.5);
    // Fuselage from behind: canopy glass catching the sun, stripe, exhausts.
    const body = ctx.createLinearGradient(-30, 0, 30, 0);
    body.addColorStop(0, '#8a7aa8');
    body.addColorStop(0.42, '#f7f1e3');
    body.addColorStop(0.62, '#ffd9b0');
    body.addColorStop(1, '#6a5a8c');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(0, 8, 30, 52, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#17b8a6';
    ctx.fillRect(-30, 22, 60, 7);
    const glass = ctx.createLinearGradient(0, -44, 0, 2);
    glass.addColorStop(0, '#ffe9b8');
    glass.addColorStop(0.5, '#5a7ab8');
    glass.addColorStop(1, '#2b3a6e');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.ellipse(0, -20, 19, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(-7, -32, 6, 11, -0.4, 0, Math.PI * 2);
    ctx.fill();
    // Navigation lights: red left, green right, white strobe on the tail.
    const strobe = (time % 1.1) < 0.07;
    puff(-166, 24, 5, '#ff4040', 0.95);
    puff(166, 24, 5, '#35ff8a', 0.95);
    if (strobe) puff(0, 58, 7, '#ffffff', 0.95);
    ctx.restore();
  }

  function drawCockpit(state, time) {
    const { plane } = state;
    const s = Math.min(W, H) / 620;
    ctx.save();
    ctx.translate(W / 2, H * 0.94);
    ctx.rotate(plane.bank * 0.55);
    ctx.scale(s, s);
    // Wing roots sweeping in from the lower corners.
    ctx.fillStyle = '#cbb8c9';
    ctx.beginPath();
    ctx.moveTo(-560, 30); ctx.lineTo(-120, -64); ctx.lineTo(-70, -30); ctx.lineTo(-420, 60);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(560, 30); ctx.lineTo(120, -64); ctx.lineTo(70, -30); ctx.lineTo(420, 60);
    ctx.closePath(); ctx.fill();
    // Nose and spinning prop arc.
    const nose = ctx.createLinearGradient(0, -150, 0, 40);
    nose.addColorStop(0, '#f7f1e3');
    nose.addColorStop(1, '#8a7aa8');
    ctx.fillStyle = nose;
    ctx.beginPath();
    ctx.moveTo(-64, 40); ctx.quadraticCurveTo(-52, -118, 0, -132);
    ctx.quadraticCurveTo(52, -118, 64, 40);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#17b8a6';
    ctx.fillRect(-58, -28, 116, 10);
    ctx.save();
    ctx.translate(0, -128);
    ctx.rotate(time * 34);
    ctx.fillStyle = 'rgba(30,24,48,0.5)';
    ctx.beginPath(); ctx.ellipse(0, 0, 128, 13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(0, -128, 15, 0, Math.PI * 2);
    ctx.fillStyle = '#d94f6a';
    ctx.fill();
    ctx.restore();
    // Canopy frame pillars.
    ctx.strokeStyle = 'rgba(24,16,44,0.85)';
    ctx.lineWidth = Math.max(8, W * 0.012);
    ctx.beginPath();
    ctx.moveTo(W * 0.015, H); ctx.lineTo(W * 0.17, 0);
    ctx.moveTo(W * 0.985, H); ctx.lineTo(W * 0.83, 0);
    ctx.stroke();
  }

  function drawSpeedLines(state, time) {
    const { plane, mode } = state;
    if (mode !== 'playing' || plane.speed < 68) return;
    const n = Math.floor((plane.speed - 68) / 3);
    ctx.strokeStyle = 'rgba(255,244,224,0.28)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < n; i++) {
      const a = hash2(i, Math.floor(time * 14)) * Math.PI * 2;
      const r0 = Math.min(W, H) * (0.34 + hash2(i, 3) * 0.22);
      const r1 = r0 + 26 + hash2(i, 5) * 46;
      ctx.beginPath();
      ctx.moveTo(W / 2 + Math.cos(a) * r0, H * 0.48 + Math.sin(a) * r0 * 0.72);
      ctx.lineTo(W / 2 + Math.cos(a) * r1, H * 0.48 + Math.sin(a) * r1 * 0.72);
      ctx.stroke();
    }
  }

  function text(str, x, y, size, colour = COLOURS.hudInk, align = 'left', weight = 700) {
    ctx.font = `${weight} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    ctx.textAlign = align;
    ctx.fillStyle = colour;
    ctx.shadowColor = 'rgba(16,8,36,0.65)';
    ctx.shadowBlur = 5;
    ctx.fillText(str, x, y);
    ctx.shadowBlur = 0;
  }

  function drawHud(state, time) {
    const { plane, course, mode } = state;
    const hit = course.rings.filter((r) => r.state === 'hit').length;
    const done = course.rings.filter((r) => r.state !== 'pending').length;
    // Top-left: score block. Top-right: clock and rings. Corners carry the
    // digital altitude / speed / heading readouts the brief asks for.
    text('SCORE', 22, 32, 12, COLOURS.hudDim);
    text(String(state.score).padStart(6, '0'), 22, 62, 30);
    if (state.combo > 1) text(`COMBO x${state.combo}`, 22, 86, 14, COLOURS.ringNext);
    text('TIME', W - 22, 32, 12, COLOURS.hudDim, 'right');
    const t = Math.max(0, state.elapsed);
    text(`${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`, W - 22, 62, 30, COLOURS.hudInk, 'right');
    text(`RINGS ${hit}/${course.rings.length}`, W - 22, 86, 14, done === course.rings.length ? COLOURS.good : COLOURS.hudInk, 'right');
    const heading = ((90 + plane.headingDeg) % 360 + 360) % 360;
    text(`ALT ${Math.max(0, Math.round(plane.alt * 3.281))} FT`, 22, 116, 15, COLOURS.warn);
    text(`SPD ${Math.round(plane.speed * 1.944)} KT`, W - 22, 116, 15, COLOURS.warn, 'right');
    text(`HDG ${String(Math.round(heading)).padStart(3, '0')}°`, W / 2, 36, 15, COLOURS.hudInk, 'center');
    // Hull as three lit pips.
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(30 + i * 22, 140, 7, 0, Math.PI * 2);
      ctx.fillStyle = i < plane.hull ? COLOURS.good : 'rgba(255,107,107,0.35)';
      ctx.shadowColor = i < plane.hull ? COLOURS.good : 'transparent';
      ctx.shadowBlur = 9;
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    text('HULL', 96, 145, 11, COLOURS.hudDim);
    if (state.muted) text('MUTED (M)', W - 22, 140, 12, COLOURS.hudDim, 'right');
    // Centre banner messages (ring hit, warning, landing call...).
    if (state.banner && time < state.banner.until) {
      const fade = clamp((state.banner.until - time) / 0.4, 0, 1);
      ctx.globalAlpha = fade;
      text(state.banner.text, W / 2, H * 0.24, Math.min(40, W * 0.045), state.banner.colour, 'center', 900);
      if (state.banner.sub) text(state.banner.sub, W / 2, H * 0.24 + 30, 16, COLOURS.hudInk, 'center');
      ctx.globalAlpha = 1;
    }
    if (mode === 'playing' && state.warning) {
      const blink = Math.sin(time * 9) > -0.25;
      if (blink) text(state.warning, W / 2, H * 0.335, 22, COLOURS.bad, 'center', 900);
    }
    if (mode === 'playing' && !plane.airborne) {
      text(plane.speed < 34 ? 'SHIFT: FULL THROTTLE - ROLL DOWN THE STRIP' : 'PULL UP: W / ↑', W / 2, H * 0.8, 17, COLOURS.ringNext, 'center', 800);
    }
  }

  function gauge(cx, cy, r, value, min, max, label, unit, colour) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#14102a';
    ctx.fill();
    ctx.strokeStyle = COLOURS.panelEdge;
    ctx.lineWidth = 2;
    ctx.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      const r0 = r * (i % 5 === 0 ? 0.76 : 0.84);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r * 0.93, cy + Math.sin(a) * r * 0.93);
      ctx.strokeStyle = 'rgba(255,244,224,0.75)';
      ctx.lineWidth = i % 5 === 0 ? 2.2 : 1.2;
      ctx.stroke();
    }
    const frac = clamp((value - min) / (max - min), 0, 1);
    const a = Math.PI * 0.75 + frac * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
    ctx.strokeStyle = colour;
    ctx.lineWidth = 3;
    ctx.shadowColor = colour;
    ctx.shadowBlur = 8;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.13, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd98a';
    ctx.fill();
    text(label, cx, cy + r * 0.52, Math.max(9, r * 0.24), COLOURS.hudDim, 'center', 700);
    text(unit, cx, cy + r * 0.78, Math.max(9, r * 0.26), COLOURS.hudInk, 'center', 800);
  }

  function drawPanel(state) {
    const { plane, course } = state;
    const panelH = clamp(H * 0.185, 104, 152);
    const y = H - panelH;
    const grad = ctx.createLinearGradient(0, y, 0, H);
    grad.addColorStop(0, 'rgba(24,17,48,0.88)');
    grad.addColorStop(1, 'rgba(10,7,26,0.95)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, W, panelH);
    ctx.fillStyle = COLOURS.panelEdge;
    ctx.fillRect(0, y, W, 2);
    const cy = y + panelH * 0.52;
    const r = panelH * 0.38;
    const cx0 = W / 2;
    // Artificial horizon: sky/ground ball that pitches and rolls with you.
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx0, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx0, cy);
    ctx.rotate(-plane.bank);
    ctx.translate(0, plane.pitch * r * 0.85);
    ctx.fillStyle = '#3a6ea8';
    ctx.fillRect(-r * 1.6, -r * 1.8, r * 3.2, r * 1.8);
    ctx.fillStyle = '#8a5a34';
    ctx.fillRect(-r * 1.6, 0, r * 3.2, r * 1.8);
    ctx.fillStyle = '#fff4e0';
    ctx.fillRect(-r * 1.6, -1.2, r * 3.2, 2.4);
    for (const dy of [-0.45, 0.45]) {
      ctx.fillRect(-r * 0.34, dy * r - 1, r * 0.68, 2);
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(cx0, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = COLOURS.panelEdge;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // Fixed aircraft symbol on the horizon.
    ctx.strokeStyle = '#ffd23e';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx0 - r * 0.62, cy); ctx.lineTo(cx0 - r * 0.2, cy); ctx.lineTo(cx0 - r * 0.2, cy + r * 0.14);
    ctx.moveTo(cx0 + r * 0.62, cy); ctx.lineTo(cx0 + r * 0.2, cy); ctx.lineTo(cx0 + r * 0.2, cy + r * 0.14);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx0, cy, 3.4, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd23e';
    ctx.fill();
    text('ATTITUDE', cx0, y + panelH - 8, 10, COLOURS.hudDim, 'center');
    // Gauges either side, lit amber.
    gauge(cx0 - r * 3.1, cy, r * 0.92, plane.speed * 1.944, 0, 200, 'SPEED', `${Math.round(plane.speed * 1.944)} KT`, COLOURS.ringNext);
    gauge(cx0 + r * 3.1, cy, r * 0.92, plane.alt * 3.281, 0, 1500, 'ALTITUDE', `${Math.max(0, Math.round(plane.alt * 3.281))} FT`, COLOURS.warn);
    // Compass tape above the panel centre.
    const heading = ((90 + plane.headingDeg) % 360 + 360) % 360;
    const tapeW = Math.min(340, W * 0.42);
    const tapeY = y - 30;
    ctx.fillStyle = 'rgba(16,12,34,0.72)';
    ctx.beginPath();
    ctx.roundRect(cx0 - tapeW / 2, tapeY - 15, tapeW, 26, 8);
    ctx.fill();
    ctx.strokeStyle = COLOURS.panelEdge;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    const pxPerDeg = tapeW / 90;
    for (let deg = Math.floor((heading - 48) / 10) * 10; deg <= heading + 48; deg += 10) {
      const sx = cx0 + (deg - heading) * pxPerDeg;
      if (sx < cx0 - tapeW / 2 + 12 || sx > cx0 + tapeW / 2 - 12) continue;
      const norm = ((deg % 360) + 360) % 360;
      const label = norm === 0 ? 'N' : norm === 90 ? 'E' : norm === 180 ? 'S' : norm === 270 ? 'W' : String(norm / 10);
      text(label, sx, tapeY + 3, 11, norm % 90 === 0 ? COLOURS.ringNext : COLOURS.hudDim, 'center', 800);
      ctx.fillStyle = 'rgba(255,244,224,0.6)';
      ctx.fillRect(sx - 0.7, tapeY + 6, 1.4, 5);
    }
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath();
    ctx.moveTo(cx0, tapeY - 17); ctx.lineTo(cx0 - 6, tapeY - 26); ctx.lineTo(cx0 + 6, tapeY - 26);
    ctx.closePath(); ctx.fill();
    // Throttle lever readout, far left; ring pips far right.
    const tx = 34;
    text('THROTTLE', tx, y + 26, 11, COLOURS.hudDim);
    ctx.fillStyle = 'rgba(255,244,224,0.16)';
    ctx.beginPath(); ctx.roundRect(tx, y + 36, 118, 14, 7); ctx.fill();
    const tg = ctx.createLinearGradient(tx, 0, tx + 118, 0);
    tg.addColorStop(0, '#17b8a6');
    tg.addColorStop(1, '#ffd23e');
    ctx.fillStyle = tg;
    ctx.beginPath(); ctx.roundRect(tx, y + 36, 118 * clamp(plane.throttle, 0, 1), 14, 7); ctx.fill();
    text(`${Math.round(plane.throttle * 100)}%`, tx, y + 74, 16, COLOURS.hudInk);
    text('SHIFT + · Q -', tx, y + 94, 11, COLOURS.hudDim);
    const pipX = W - 34 - course.rings.length * 17;
    text('ROUTE', W - 34, y + 26, 11, COLOURS.hudDim, 'right');
    course.rings.forEach((ring, i) => {
      ctx.beginPath();
      ctx.arc(pipX + i * 17 + 8, y + 46, 6, 0, Math.PI * 2);
      ctx.fillStyle = ring.state === 'hit' ? COLOURS.good : ring.state === 'missed' ? 'rgba(255,107,107,0.55)' : 'rgba(255,244,224,0.28)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,244,224,0.5)';
      ctx.lineWidth = 1;
      ctx.stroke();
    });
    const vs = plane.vspeed;
    text(`V/S ${vs >= 0 ? '+' : ''}${Math.round(vs * 196.85)} FPM`, W - 34, y + 80, 14, vs < -9 ? COLOURS.bad : COLOURS.hudInk, 'right');
    text(state.camera === 'cockpit' ? 'COCKPIT (C)' : 'CHASE (C)', W - 34, y + 100, 11, COLOURS.hudDim, 'right');
  }

  function drawOverlay(state, time) {
    const { mode } = state;
    ctx.fillStyle = mode === 'menu' ? 'rgba(18,10,38,0.34)' : 'rgba(14,8,32,0.55)';
    ctx.fillRect(0, 0, W, H);
    const cx = W / 2;
    if (mode === 'menu') {
      text('SUNSET COURIER', cx, H * 0.2, Math.min(64, W * 0.075), '#ffd98a', 'center', 900);
      text('R I N G   R U N', cx, H * 0.2 + 42, Math.min(26, W * 0.032), COLOURS.ringNext, 'center', 800);
      text('Take off into the sunset. Thread all 12 glowing rings over the islands,', cx, H * 0.2 + 84, 16, COLOURS.hudInk, 'center', 600);
      text('dodge the storm cells, then land gently on the far strip.', cx, H * 0.2 + 108, 16, COLOURS.hudInk, 'center', 600);
      const pulse = 0.75 + 0.25 * Math.sin(time * 3.4);
      ctx.globalAlpha = pulse;
      text('PRESS ENTER OR TAP TO FLY', cx, H * 0.52, 22, '#ffffff', 'center', 900);
      ctx.globalAlpha = 1;
      const lines = [
        'STEER   Arrow keys / WASD / mouse / touch drag',
        'THROTTLE   Shift up · Q down · B brake on the ground',
        'CAMERA   C chase / cockpit      PAUSE   P      SOUND   M',
      ];
      lines.forEach((line, i) => text(line, cx, H * 0.52 + 44 + i * 26, 14, COLOURS.hudDim, 'center', 600));
      if (state.best > 0) text(`BEST SCORE ${state.best}`, cx, H * 0.52 + 140, 15, COLOURS.warn, 'center', 800);
    } else if (mode === 'paused') {
      text('PAUSED', cx, H * 0.38, 44, '#ffd98a', 'center', 900);
      text('P or Enter to resume · R to restart', cx, H * 0.38 + 44, 16, COLOURS.hudInk, 'center', 600);
    } else if (mode === 'over' || mode === 'won') {
      const won = mode === 'won';
      text(won ? 'DELIVERY COMPLETE' : 'FLIGHT OVER', cx, H * 0.26, Math.min(48, W * 0.06), won ? COLOURS.good : COLOURS.bad, 'center', 900);
      text(state.endReason, cx, H * 0.26 + 40, 17, COLOURS.hudInk, 'center', 600);
      const rows = [
        ['Rings threaded', `${state.stats.ringsHit} / ${state.course.rings.length}`],
        ['Stars collected', String(state.stats.stars)],
        ['Best combo', `x${Math.max(1, state.stats.bestCombo)}`],
        ['Flight time', `${Math.floor(state.elapsed / 60)}:${String(Math.floor(state.elapsed % 60)).padStart(2, '0')}`],
        ['Final score', String(state.score)],
        ['Best score', String(Math.max(state.best, state.score))],
      ];
      rows.forEach(([label, value], i) => {
        const ry = H * 0.26 + 92 + i * 30;
        text(label, cx - 18, ry, 16, COLOURS.hudDim, 'right', 600);
        text(value, cx + 18, ry, 17, COLOURS.hudInk, 'left', 800);
      });
      const pulse = 0.75 + 0.25 * Math.sin(time * 3.4);
      ctx.globalAlpha = pulse;
      text('PRESS ENTER OR TAP TO FLY AGAIN', cx, H * 0.26 + 92 + rows.length * 30 + 34, 19, '#ffffff', 'center', 900);
      ctx.globalAlpha = 1;
    }
  }

  function drawVignette(state) {
    const g = ctx.createRadialGradient(W / 2, H * 0.46, Math.min(W, H) * 0.42, W / 2, H * 0.5, Math.max(W, H) * 0.78);
    g.addColorStop(0, 'rgba(10,5,26,0)');
    g.addColorStop(1, 'rgba(10,5,26,0.42)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    if (state.flash > 0) {
      ctx.fillStyle = `rgba(255,80,70,${state.flash * 0.34})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  return { draw, resize, get size() { return { W, H }; } };
}
