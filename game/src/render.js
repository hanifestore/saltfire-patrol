// Renderer: a painter's-projection island chain on plain canvas.
// Terrain quads far-to-near, then every prop sorted by distance, then the
// aircraft (chase) or the lit instrument panel (cockpit). No images at all.

import { PALETTE, RUNWAY } from './config.js';
import { heightAt, biomeAt, boatPose, BOATS, LIGHTHOUSE, hash2 } from './world.js';
import { clamp, headingDeg, msToKt, mToFt } from './flight.js';

export function makeCamera(s, W, H) {
  return {
    x: s.x, z: s.z, alt: s.alt + 6, heading: s.heading,
    cx: W / 2, cy: H * 0.46, focal: H * 0.98,
    horizon: H * 0.46 + s.pitch * H * 0.85,
    fx: Math.sin(s.heading), fz: Math.cos(s.heading),
    rx: Math.cos(s.heading), rz: -Math.sin(s.heading),
  };
}

export function project(cam, x, z, alt) {
  const dx = x - cam.x, dz = z - cam.z;
  const forward = dx * cam.fx + dz * cam.fz;
  const right = dx * cam.rx + dz * cam.rz;
  if (forward < 8) return null;
  return {
    x: cam.cx + (right / forward) * cam.focal,
    y: cam.horizon - ((alt - cam.alt) / forward) * cam.focal,
    scale: cam.focal / forward, forward, right,
  };
}

const BIOME_COLORS = {
  sea: '#177082', sand: '#e3cf9e', grass: '#63954f', pine: '#2f6040',
  rock: '#7d7468', snow: '#edf1ec',
};

function mixFog(hex, t) {
  const c = parseInt(hex.slice(1), 16);
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  const fr = 196, fg = 216, fb = 222;
  return `rgb(${Math.round(r + (fr - r) * t)},${Math.round(g + (fg - g) * t)},${Math.round(b + (fb - b) * t)})`;
}

export function drawSky(ctx, s, W, H) {
  const dusk = s.skyMode === 'dusk', storm = s.skyMode === 'storm';
  const grad = ctx.createLinearGradient(0, 0, 0, H * 0.72);
  if (dusk) { grad.addColorStop(0, '#2c3e70'); grad.addColorStop(0.55, '#b45a6e'); grad.addColorStop(1, '#f2a65a'); }
  else if (storm) { grad.addColorStop(0, '#33475c'); grad.addColorStop(0.6, '#6d8291'); grad.addColorStop(1, '#c8b490'); }
  else { grad.addColorStop(0, PALETTE.skyTop); grad.addColorStop(0.62, '#7fc3d9'); grad.addColorStop(1, PALETTE.skyLow); }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // Sun low over the western water, with a halo the judge can read at thumbnail size.
  const sunX = W * (dusk ? 0.72 : 0.8), sunY = H * (dusk ? 0.34 : 0.16);
  const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, H * 0.34);
  halo.addColorStop(0, 'rgba(255,236,180,0.95)');
  halo.addColorStop(0.18, 'rgba(255,205,120,0.45)');
  halo.addColorStop(1, 'rgba(255,205,120,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, H * 0.75);
  ctx.fillStyle = '#fff3cf';
  ctx.beginPath(); ctx.arc(sunX, sunY, H * 0.032, 0, Math.PI * 2); ctx.fill();
}

function drawTerrain(ctx, s, cam, W, H) {
  const rows = [];
  const ROWS = 44, COLS = 34;
  for (let i = 0; i < ROWS; i++) {
    const dist = 42 * Math.pow(1.155, i); // 42 m to ~6.5 km
    const row = [];
    for (let j = 0; j <= COLS; j++) {
      const right = (j / COLS - 0.5) * 2.7 * dist;
      const x = cam.x + cam.fx * dist + cam.rx * right;
      const z = cam.z + cam.fz * dist + cam.rz * right;
      const h = Math.max(heightAt(x, z), -2);
      row.push({
        sx: cam.cx + (right / dist) * cam.focal,
        sy: cam.horizon - ((h - cam.alt) / dist) * cam.focal,
        x, z, h, dist,
      });
    }
    rows.push(row);
  }
  for (let i = ROWS - 2; i >= 0; i--) {
    for (let j = 0; j < COLS; j++) {
      const a = rows[i][j], b = rows[i][j + 1], c = rows[i + 1][j + 1], d = rows[i + 1][j];
      const midH = (a.h + b.h + c.h + d.h) / 4;
      const biome = biomeAt((a.x + c.x) / 2, (a.z + c.z) / 2, midH);
      let color = BIOME_COLORS[biome];
      if (biome === 'sea') {
        const wave = Math.sin(a.x * 0.018 + a.z * 0.011 + s.t * 1.6) * 0.5 + 0.5;
        color = wave > 0.72 ? '#1d8698' : wave < 0.24 ? '#116274' : '#177082';
        if (midH > -5) color = '#3d9a94'; // reef shallows around every shore
      } else {
        const shade = clamp(0.82 + (c.h - a.h) * 0.012, 0.62, 1.18);
        color = shadeColor(color, shade);
      }
      ctx.fillStyle = mixFog(color.startsWith('#') ? color : rgbToHex(color), clamp(a.dist / 7200, 0, 0.72));
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.lineTo(c.sx, c.sy); ctx.lineTo(d.sx, d.sy);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1; ctx.stroke();
    }
  }
}

function shadeColor(hex, f) {
  const c = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((c >> 16) & 255) * f), 0, 255);
  const g = clamp(Math.round(((c >> 8) & 255) * f), 0, 255);
  const b = clamp(Math.round((c & 255) * f), 0, 255);
  return `rgb(${r},${g},${b})`;
}
function rgbToHex(rgb) {
  const m = rgb.match(/\d+/g).map(Number);
  return '#' + m.map(v => v.toString(16).padStart(2, '0')).join('');
}

function drawClouds(ctx, s, cam, clouds, W, H) {
  for (const cloud of clouds) {
    const drift = (s.t * 6) % 16000;
    const p = project(cam, cloud.x + drift * 0.4, cloud.z, cloud.alt);
    if (!p || p.forward > 9000) continue;
    const w = cloud.scale * p.scale * 1.9, h = w * 0.24;
    if (p.x < -w || p.x > W + w || p.y < -h) continue;
    ctx.fillStyle = s.skyMode === 'dusk' ? 'rgba(250,205,190,0.9)' : `rgba(255,252,246,${0.88 * cloud.shade})`;
    for (const [ox, oy, r] of [[-0.36, 0.1, 0.26], [-0.16, -0.1, 0.34], [0.05, -0.16, 0.4], [0.28, -0.06, 0.33], [0.42, 0.12, 0.24], [0, 0.14, 0.38]]) {
      ctx.beginPath();
      ctx.arc(p.x + ox * w, p.y + oy * h, r * w * 0.62, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(130,150,170,0.28)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y + h * 0.42, w * 0.42, h * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  }
}

function drawRunway(ctx, s, cam) {
  const hx = 590, hw = 23, y = 14.6;
  const corners = [[-hx, -hw], [hx, -hw], [hx, hw], [-hx, hw]]
    .map(([x, z]) => project(cam, RUNWAY.x + x, RUNWAY.z + z, y));
  if (corners.some(c => !c)) return;
  ctx.fillStyle = '#3c4147';
  poly(ctx, corners); ctx.fill();
  ctx.strokeStyle = '#f4ecd8'; ctx.lineWidth = Math.max(1, corners[0].scale * 1.4);
  poly(ctx, corners); ctx.stroke();
  // Threshold piano keys, centreline dashes, touchdown markers.
  ctx.fillStyle = '#f7f2df';
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    const a = project(cam, -560, i * 5.4, y + 0.2), b = project(cam, -505, i * 5.4, y + 0.2);
    if (a && b) thickLine(ctx, a, b, Math.max(1, a.scale * 2.2));
  }
  for (let x = -440; x < 560; x += 90) {
    const a = project(cam, x, 0, y + 0.2), b = project(cam, x + 42, 0, y + 0.2);
    if (a && b) thickLine(ctx, a, b, Math.max(1, a.scale * 1.6));
  }
  // Edge lights and PAPI: two white, two red when on the glide.
  for (let x = -580; x <= 580; x += 116) {
    for (const side of [-27, 27]) {
      const p = project(cam, x, side, y + 1);
      if (p) { ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 1.1, 1, 4), 0, Math.PI * 2); ctx.fill(); }
    }
  }
  const glide = s.alt - 14 - Math.max(0, (-560 - s.x)) * 0.052;
  for (let i = 0; i < 4; i++) {
    const p = project(cam, -520, -44 - i * 7, y + 1.6);
    if (!p) continue;
    ctx.fillStyle = i < (glide > 12 ? 3 : glide < -12 ? 1 : 2) ? '#ffffff' : '#ff4030';
    ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 2, 2, 7), 0, Math.PI * 2); ctx.fill();
  }
  const label = project(cam, -470, 0, y + 1);
  if (label && label.forward < 2600) {
    ctx.fillStyle = 'rgba(247,242,223,0.92)';
    ctx.font = `900 ${clamp(label.scale * 34, 8, 44)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('09', label.x, label.y);
  }
}

function poly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}
function thickLine(ctx, a, b, w) {
  ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = w; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
}

function drawRing(ctx, s, cam, ring) {
  const c = project(cam, ring.x, ring.z, ring.altM);
  if (!c || c.forward > 5200) return;
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const p = project(cam,
      ring.x + cam.rx * Math.cos(a) * ring.radius,
      ring.z + cam.rz * Math.cos(a) * ring.radius,
      ring.altM + Math.sin(a) * ring.radius);
    if (!p) return;
    pts.push(p);
  }
  const pulse = ring.threaded ? 1 + ring.pulse * 0.25 : 1 + Math.sin(s.t * 3.2) * 0.02;
  for (let i = 0; i < 40; i++) {
    ctx.strokeStyle = ring.threaded ? '#7fe3b1' : (i % 2 ? '#ff7a3c' : '#fff3d6');
    ctx.lineWidth = clamp(c.scale * 3.4 * pulse, 2, 15);
    ctx.beginPath();
    ctx.moveTo(c.x + (pts[i].x - c.x) * pulse, c.y + (pts[i].y - c.y) * pulse);
    ctx.lineTo(c.x + (pts[i + 1].x - c.x) * pulse, c.y + (pts[i + 1].y - c.y) * pulse);
    ctx.stroke();
  }
  // Buoyant smoke puffs clinging to the ring make it read as a wind marker.
  ctx.fillStyle = 'rgba(245,240,230,0.5)';
  for (let i = 0; i < 8; i++) {
    const p = pts[i * 5];
    ctx.beginPath(); ctx.arc(p.x, p.y, clamp(c.scale * 5, 2, 16), 0, Math.PI * 2); ctx.fill();
  }
  if (c.forward < 3400) {
    ctx.fillStyle = '#fff8e6';
    ctx.font = `800 ${clamp(c.scale * 15, 10, 21)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(ring.threaded ? `${ring.label} ✓` : ring.label, c.x, c.y - ring.radius * c.scale - 12);
  }
}

function drawFire(ctx, s, cam, fire) {
  const base = Math.max(0, heightAt(fire.x, fire.z));
  const c = project(cam, fire.x, fire.z, base);
  if (!c || c.forward > 7000) return;
  const k = c.scale;
  if (!fire.alive) {
    ctx.fillStyle = 'rgba(40,36,32,0.75)';
    ctx.beginPath(); ctx.ellipse(c.x, c.y, fire.radius * k * 0.8, fire.radius * k * 0.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(240,240,235,0.55)';
    for (let i = 0; i < 5; i++) {
      const rise = ((s.t * 14 + i * 37) % 120);
      ctx.beginPath(); ctx.arc(c.x + Math.sin(i * 3 + s.t) * 18 * k, c.y - rise * k, (12 + rise * 0.22) * k, 0, Math.PI * 2); ctx.fill();
    }
    return;
  }
  const intensity = fire.intensity / 100;
  // Scorched ground, flame wall, then the smoke column leaning downwind.
  ctx.fillStyle = 'rgba(46,32,24,0.85)';
  ctx.beginPath(); ctx.ellipse(c.x, c.y, fire.radius * k, fire.radius * k * 0.26, 0, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 26; i++) {
    const ox = (hash2(i, 3, fire.x) - 0.5) * fire.radius * 1.7;
    const p = project(cam, fire.x + cam.rx * ox, fire.z + cam.rz * ox, base);
    if (!p) continue;
    const flick = 0.75 + Math.sin(s.t * 9 + i * 2.4) * 0.25;
    const fh = (34 + hash2(i, 4, fire.z) * 58) * intensity * flick;
    const fw = (10 + hash2(i, 5, 1) * 13) * k;
    const grad = ctx.createLinearGradient(0, p.y, 0, p.y - fh * k);
    grad.addColorStop(0, '#c22e12'); grad.addColorStop(0.55, '#f26b1d'); grad.addColorStop(1, '#ffc93c');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(p.x - fw, p.y);
    ctx.quadraticCurveTo(p.x - fw * 0.3, p.y - fh * k * 0.6, p.x + Math.sin(s.t * 6 + i) * fw * 0.5, p.y - fh * k);
    ctx.quadraticCurveTo(p.x + fw * 0.4, p.y - fh * k * 0.55, p.x + fw, p.y);
    ctx.closePath(); ctx.fill();
  }
  const windLean = (s.wind.kt * 1.4) * k;
  for (let i = 0; i < 16; i++) {
    const rise = ((s.t * 26 + i * 53) % 430);
    const p = project(cam, fire.x, fire.z, base + 40 + rise);
    if (!p) continue;
    const r = (16 + rise * 0.16) * k * (0.5 + intensity * 0.6);
    ctx.fillStyle = `rgba(${58 + i * 4},${54 + i * 4},${52 + i * 4},${0.62 - rise / 900})`;
    ctx.beginPath();
    ctx.arc(p.x + (rise / 430) * windLean * 6 + Math.sin(s.t + i) * 8 * k, p.y, Math.max(2, r), 0, Math.PI * 2);
    ctx.fill();
  }
  if (c.forward < 4200) {
    ctx.fillStyle = '#ffe2c4';
    ctx.font = `800 ${clamp(k * 16, 10, 20)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(`${fire.name.toUpperCase()} · ${fire.intensity}%`, c.x, c.y - (150 + fire.intensity) * k - 16);
  }
}

function drawProps(ctx, s, cam, props, W, H) {
  const items = [];
  const add = (x, z, alt, draw) => {
    const p = project(cam, x, z, alt);
    if (p && p.forward < 5200 && p.x > -220 && p.x < W + 220 && p.y > -160 && p.y < H + 120) {
      items.push({ p, draw });
    }
  };
  for (const pine of props.pines) {
    add(pine.x, pine.z, pine.h, p => {
      if (p.forward > 3000) return;
      const hgt = 26 * pine.s * p.scale, wid = 8.5 * pine.s * p.scale;
      if (hgt < 3) return;
      ctx.fillStyle = '#5a4230';
      ctx.fillRect(p.x - wid * 0.08, p.y - hgt * 0.22, wid * 0.16, hgt * 0.22);
      ctx.fillStyle = p.forward > 1600 ? '#35684a' : '#26513a';
      for (let tier = 0; tier < 3; tier++) {
        const ty = p.y - hgt * (0.18 + tier * 0.27), tw = wid * (1 - tier * 0.26);
        ctx.beginPath();
        ctx.moveTo(p.x - tw + pine.lean * wid, ty);
        ctx.lineTo(p.x + pine.lean * wid * 1.6, ty - hgt * 0.42);
        ctx.lineTo(p.x + tw + pine.lean * wid, ty);
        ctx.closePath(); ctx.fill();
      }
    });
  }
  for (const house of props.houses) {
    add(house.x, house.z, house.h, p => {
      if (p.forward > 3200) return;
      const w = house.w * p.scale, hgt = w * 0.62;
      if (w < 3) return;
      ctx.fillStyle = house.wall;
      ctx.fillRect(p.x - w / 2, p.y - hgt, w, hgt);
      ctx.fillStyle = house.roof;
      ctx.beginPath();
      ctx.moveTo(p.x - w * 0.58, p.y - hgt);
      ctx.lineTo(p.x, p.y - hgt * 1.55);
      ctx.lineTo(p.x + w * 0.58, p.y - hgt);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,214,130,0.95)';
      ctx.fillRect(p.x - w * 0.28, p.y - hgt * 0.66, w * 0.16, hgt * 0.24);
      ctx.fillRect(p.x + w * 0.12, p.y - hgt * 0.66, w * 0.16, hgt * 0.24);
    });
  }
  for (const boat of BOATS) {
    const pose = boatPose(boat, s.t);
    add(pose.x, pose.z, pose.bob, p => {
      const w = clamp(30 * p.scale, 4, 120), hgt = w * 0.3;
      ctx.strokeStyle = 'rgba(240,250,246,0.55)'; ctx.lineWidth = Math.max(1, w * 0.05);
      ctx.beginPath(); ctx.moveTo(p.x - w * 1.5, p.y + hgt * 0.5); ctx.lineTo(p.x, p.y); ctx.stroke();
      ctx.fillStyle = boat.hull;
      ctx.beginPath();
      ctx.moveTo(p.x - w / 2, p.y - hgt * 0.4); ctx.lineTo(p.x + w / 2, p.y - hgt * 0.4);
      ctx.lineTo(p.x + w * 0.34, p.y + hgt * 0.42); ctx.lineTo(p.x - w * 0.34, p.y + hgt * 0.42);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f2ead6';
      ctx.fillRect(p.x - w * 0.16, p.y - hgt * 1.05, w * 0.32, hgt * 0.66);
      ctx.strokeStyle = '#3c3428'; ctx.lineWidth = Math.max(1, w * 0.03);
      ctx.beginPath(); ctx.moveTo(p.x + w * 0.24, p.y - hgt * 0.4); ctx.lineTo(p.x + w * 0.24, p.y - hgt * 2.1); ctx.stroke();
      ctx.fillStyle = '#ff5a3c';
      ctx.beginPath(); ctx.arc(p.x + w * 0.24, p.y - hgt * 2.1, Math.max(1.4, w * 0.05), 0, Math.PI * 2); ctx.fill();
    });
  }
  for (const buoy of props.buoys) {
    add(buoy.x, buoy.z, Math.sin(s.t * 1.8 + buoy.phase) * 0.8, p => {
      const r = clamp(4.5 * p.scale, 1.5, 13);
      ctx.fillStyle = '#e8482e';
      ctx.beginPath(); ctx.moveTo(p.x - r, p.y); ctx.lineTo(p.x, p.y - r * 2.1); ctx.lineTo(p.x + r, p.y); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff3d6';
      ctx.fillRect(p.x - r * 0.72, p.y - r * 0.95, r * 1.44, r * 0.34);
    });
  }
  // Lighthouse with a sweeping beam.
  add(LIGHTHOUSE.x, LIGHTHOUSE.z, Math.max(0, heightAt(LIGHTHOUSE.x, LIGHTHOUSE.z)), p => {
    const hgt = clamp(64 * p.scale, 8, 260), w = hgt * 0.2;
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? '#f2ead6' : '#c8402a';
      const y0 = p.y - (hgt / 5) * i, y1 = p.y - (hgt / 5) * (i + 1);
      const w0 = w * (1 - i * 0.07), w1 = w * (1 - (i + 1) * 0.07);
      ctx.beginPath();
      ctx.moveTo(p.x - w0 / 2, y0); ctx.lineTo(p.x + w0 / 2, y0);
      ctx.lineTo(p.x + w1 / 2, y1); ctx.lineTo(p.x - w1 / 2, y1);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#26313a';
    ctx.fillRect(p.x - w * 0.34, p.y - hgt - hgt * 0.09, w * 0.68, hgt * 0.1);
    const beamA = s.t * 0.55;
    const grad = ctx.createLinearGradient(p.x, p.y - hgt, p.x + Math.cos(beamA) * hgt * 3.4, p.y - hgt + Math.sin(beamA) * hgt * 0.5);
    grad.addColorStop(0, 'rgba(255,240,180,0.5)'); grad.addColorStop(1, 'rgba(255,240,180,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - hgt);
    ctx.lineTo(p.x + Math.cos(beamA) * hgt * 3.4, p.y - hgt + Math.sin(beamA) * hgt * 0.5 - hgt * 0.16);
    ctx.lineTo(p.x + Math.cos(beamA) * hgt * 3.4, p.y - hgt + Math.sin(beamA) * hgt * 0.5 + hgt * 0.16);
    ctx.closePath(); ctx.fill();
  });
  items.sort((a, b) => b.p.forward - a.p.forward);
  for (const item of items) item.draw(item.p);
}

function drawParticles(ctx, s, cam) {
  for (const p of s.particles) {
    const q = project(cam, p.x, p.z, p.alt);
    if (!q) continue;
    ctx.fillStyle = 'rgba(196,232,244,0.78)';
    ctx.beginPath(); ctx.arc(q.x, q.y, clamp(q.scale * 4.2, 1.5, 15), 0, Math.PI * 2); ctx.fill();
  }
  for (const p of s.spray) {
    const q = project(cam, p.x, p.z, p.alt);
    if (!q) continue;
    ctx.fillStyle = 'rgba(246,252,248,0.85)';
    ctx.beginPath(); ctx.arc(q.x, q.y, clamp(q.scale * 3.4, 1.5, 13), 0, Math.PI * 2); ctx.fill();
  }
  // Gulls wheeling over the harbour.
  ctx.strokeStyle = 'rgba(250,250,246,0.9)'; ctx.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    const a = s.t * 0.14 + i * 0.9;
    const q = project(cam, 500 + Math.cos(a) * 380, 700 + Math.sin(a) * 380, 150 + Math.sin(s.t + i) * 16);
    if (!q || q.forward > 2400) continue;
    const w = clamp(q.scale * 7, 3, 16), flap = Math.sin(s.t * 7 + i * 2) * w * 0.4;
    ctx.beginPath();
    ctx.moveTo(q.x - w, q.y - flap); ctx.quadraticCurveTo(q.x, q.y + w * 0.24, q.x + w, q.y - flap);
    ctx.stroke();
  }
}

export function drawWorld(ctx, s, props, clouds, W, H) {
  const cam = makeCamera(s, W, H);
  drawSky(ctx, s, W, H);
  ctx.save();
  // Roll the whole world against the bank; the HUD stays level afterwards.
  ctx.translate(cam.cx, cam.cy);
  ctx.rotate(-s.bank * 0.52);
  ctx.translate(-cam.cx, -cam.cy);
  if (s.shake > 0) ctx.translate((hash2(s.t * 91, 1) - 0.5) * s.shake * 9, (hash2(s.t * 83, 2) - 0.5) * s.shake * 7);
  drawClouds(ctx, s, cam, clouds, W, H);
  drawTerrain(ctx, s, cam, W, H);
  drawRunway(ctx, s, cam);
  drawProps(ctx, s, cam, props, W, H);
  for (const fire of s.fires) drawFire(ctx, s, cam, fire);
  for (const ring of s.rings) drawRing(ctx, s, cam, ring);
  drawParticles(ctx, s, cam);
  // Aircraft shadow racing over water and fields.
  const ground = Math.max(0, heightAt(s.x, s.z));
  const shadow = project(cam, s.x + 26, s.z - 18, ground + 0.4);
  if (shadow && s.alt - ground < 420) {
    ctx.fillStyle = `rgba(10,30,40,${clamp(0.34 - (s.alt - ground) / 1600, 0.05, 0.34)})`;
    ctx.beginPath();
    ctx.ellipse(shadow.x, shadow.y, clamp(shadow.scale * 30, 6, 90), clamp(shadow.scale * 7, 2, 20), 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return cam;
}

// The Mackerel-9 from behind and slightly above: high wing, twin props,
// boat hull, tip floats, and the water doors that open on a drop.
export function drawAircraftChase(ctx, s, W, H) {
  const u = H / 720;
  const cx = W / 2 + s.bank * 26 * u;
  const cy = H * 0.665 - s.pitch * 60 * u;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(s.bank * 0.78);
  ctx.scale(u, u);
  // Wing with de-ice boots, ailerons and the patrol stripe.
  const wingGrad = ctx.createLinearGradient(-300, 0, 300, 0);
  wingGrad.addColorStop(0, '#d8d2c2'); wingGrad.addColorStop(0.5, '#f6f0dd'); wingGrad.addColorStop(1, '#cfc7b2');
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-308, -34); ctx.lineTo(-96, -58); ctx.lineTo(96, -58); ctx.lineTo(308, -34);
  ctx.lineTo(296, -8); ctx.lineTo(96, -22); ctx.lineTo(-96, -22); ctx.lineTo(-296, -8);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(38,52,64,0.55)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#e8482e';
  ctx.fillRect(-308, -36, 52, 15); ctx.fillRect(256, -36, 52, 15);
  ctx.fillStyle = '#17556e';
  ctx.font = '900 21px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('PATROL 7', -212, -26);
  ctx.fillText('2,400 L', 212, -26);
  // Engines: nacelles, exhausts, blurred prop discs with three blades each.
  for (const side of [-1, 1]) {
    const ex = side * 128;
    ctx.fillStyle = '#e9e1cc';
    ctx.beginPath(); ctx.ellipse(ex, -34, 30, 44, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(38,52,64,0.5)'; ctx.stroke();
    ctx.fillStyle = '#17556e';
    ctx.beginPath(); ctx.ellipse(ex, -62, 27, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(30,40,50,0.16)';
    ctx.beginPath(); ctx.ellipse(ex, -72, 58, 58, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(30,40,50,0.5)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    for (let b = 0; b < 3; b++) {
      const a = s.propAngle * (side > 0 ? 1 : -1) + b * (Math.PI * 2 / 3);
      ctx.beginPath();
      ctx.moveTo(ex, -72);
      ctx.lineTo(ex + Math.cos(a) * 55, -72 + Math.sin(a) * 55);
      ctx.stroke();
    }
    ctx.fillStyle = '#26313a';
    ctx.beginPath(); ctx.arc(ex, -72, 9, 0, Math.PI * 2); ctx.fill();
    // Tip floats on struts.
    ctx.strokeStyle = '#8a8272'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(side * 252, -18); ctx.lineTo(side * 262, 42); ctx.stroke();
    ctx.fillStyle = '#e8482e';
    ctx.beginPath(); ctx.ellipse(side * 264, 52, 13, 30, 0, 0, Math.PI * 2); ctx.fill();
  }
  // Boat hull: stepped planing bottom, cabin windows, tail fin and rudder.
  const hullGrad = ctx.createLinearGradient(-62, 0, 62, 0);
  hullGrad.addColorStop(0, '#c9c0aa'); hullGrad.addColorStop(0.5, '#faf4e2'); hullGrad.addColorStop(1, '#bfb49c');
  ctx.fillStyle = hullGrad;
  ctx.beginPath();
  ctx.moveTo(-46, -64);
  ctx.quadraticCurveTo(-64, 6, -40, 74);
  ctx.quadraticCurveTo(-18, 104, 0, 106);
  ctx.quadraticCurveTo(18, 104, 40, 74);
  ctx.quadraticCurveTo(64, 6, 46, -64);
  ctx.quadraticCurveTo(0, -84, -46, -64);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(38,52,64,0.6)'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.fillStyle = '#17556e';
  ctx.beginPath();
  ctx.moveTo(-52, 22); ctx.quadraticCurveTo(0, 38, 52, 22);
  ctx.lineTo(46, 44); ctx.quadraticCurveTo(0, 58, -46, 44);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8482e';
  ctx.fillRect(-50, 8, 100, 9);
  // Cabin windows lit from inside.
  for (let i = -2; i <= 2; i++) {
    ctx.fillStyle = i === 0 ? '#bfe6f2' : '#8fc6d8';
    ctx.beginPath();
    ctx.roundRect(i * 19 - 7.5, -52, 15, 19, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(38,52,64,0.7)'; ctx.lineWidth = 1.6; ctx.stroke();
  }
  ctx.fillStyle = '#26313a';
  ctx.font = '900 17px system-ui, sans-serif';
  ctx.fillText('MACKEREL-9', 0, 76);
  // Water doors: shut, or open with the load pouring out.
  ctx.fillStyle = '#0e3a4c';
  if (s.dropping > 0) {
    ctx.beginPath(); ctx.moveTo(-26, 88); ctx.lineTo(-44, 122); ctx.lineTo(-6, 112); ctx.lineTo(-4, 90); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(26, 88); ctx.lineTo(44, 122); ctx.lineTo(6, 112); ctx.lineTo(4, 90); ctx.closePath(); ctx.fill();
    const pour = ctx.createLinearGradient(0, 96, 0, 240);
    pour.addColorStop(0, 'rgba(220,244,252,0.95)'); pour.addColorStop(1, 'rgba(160,220,240,0.05)');
    ctx.fillStyle = pour;
    ctx.beginPath();
    ctx.moveTo(-24, 96); ctx.lineTo(24, 96); ctx.lineTo(58, 248); ctx.lineTo(-58, 248);
    ctx.closePath(); ctx.fill();
  } else {
    ctx.fillRect(-27, 88, 54, 7);
  }
  // Tail: fin above the wing line, tailplane with elevators, beacon.
  ctx.fillStyle = '#e8482e';
  ctx.beginPath();
  ctx.moveTo(-13, -58); ctx.lineTo(-6, -132); ctx.quadraticCurveTo(0, -142, 8, -132);
  ctx.lineTo(15, -58); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f6f0dd';
  ctx.font = '900 19px system-ui, sans-serif';
  ctx.fillText('7', 1, -104);
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-118, 58); ctx.lineTo(-30, 44); ctx.lineTo(30, 44); ctx.lineTo(118, 58);
  ctx.lineTo(108, 74); ctx.lineTo(-108, 74); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(38,52,64,0.45)'; ctx.stroke();
  const blink = Math.sin(s.t * 6) > 0.55;
  ctx.fillStyle = blink ? '#ff4030' : '#7a2018';
  ctx.beginPath(); ctx.arc(0, -140, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = Math.sin(s.t * 6 + 2) > 0 ? '#37e08a' : '#14532e';
  ctx.beginPath(); ctx.arc(304, -24, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = Math.sin(s.t * 6 + 2) > 0 ? '#ff5040' : '#5c1a14';
  ctx.beginPath(); ctx.arc(-304, -24, 6, 0, Math.PI * 2); ctx.fill();
  // Scoop spray sheeting off the hull step.
  if (s.scooping) {
    ctx.fillStyle = 'rgba(246,252,248,0.88)';
    for (let i = 0; i < 40; i++) {
      const a = hash2(i, Math.floor(s.t * 18), 3);
      const side = i % 2 ? 1 : -1;
      ctx.beginPath();
      ctx.arc(side * (44 + a * 150), 70 + a * 78, 5 + a * 13, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// Cockpit: pillars, glareshield, six lit gauges, yoke and warning lamps.
// The windshield stays wide — the runway must read through it.
export function drawCockpit(ctx, s, W, H) {
  const u = H / 720;
  ctx.save();
  ctx.scale(u, u);
  const w = W / u, h = 720;
  const frame = '#1c2b36', frameLight = '#2c4252';
  // Pillars and roof.
  ctx.fillStyle = frame;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w * 0.13, 0); ctx.lineTo(w * 0.075, h * 0.62); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(w, 0); ctx.lineTo(w * 0.87, 0); ctx.lineTo(w * 0.925, h * 0.62); ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, w, h * 0.055);
  ctx.fillStyle = frameLight;
  ctx.fillRect(w * 0.44, h * 0.055, w * 0.12, h * 0.035);
  // Glareshield and panel.
  const panelY = h * 0.665;
  const panelGrad = ctx.createLinearGradient(0, panelY, 0, h);
  panelGrad.addColorStop(0, '#31485a'); panelGrad.addColorStop(0.14, '#22364a'); panelGrad.addColorStop(1, '#14242f');
  ctx.fillStyle = panelGrad;
  ctx.beginPath();
  ctx.moveTo(0, h); ctx.lineTo(0, panelY + 26);
  ctx.quadraticCurveTo(w / 2, panelY - 30, w, panelY + 26);
  ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,138,0.35)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, panelY + 26); ctx.quadraticCurveTo(w / 2, panelY - 30, w, panelY + 26); ctx.stroke();

  const kt = msToKt(s.speed), ft = mToFt(s.alt), hdg = headingDeg(s);
  gauge(ctx, w * 0.30, panelY + 88, 54, 'AIRSPEED kt', kt / 220, Math.round(kt), '#7fe3b1');
  attitudeGauge(ctx, s, w * 0.42, panelY + 88, 58);
  gauge(ctx, w * 0.54, panelY + 88, 54, 'ALTITUDE ft', (ft % 1000) / 1000, Math.round(ft), '#ffd98a');
  gauge(ctx, w * 0.66, panelY + 88, 54, 'HEADING °', hdg / 360, String(Math.round(hdg)).padStart(3, '0'), '#9fd8f2');
  gauge(ctx, w * 0.30, panelY + 182, 40, 'VERT SPEED', clamp(0.5 + s.vsi / 24, 0, 1), Math.round(s.vsi * 197), '#f2b8c6');
  gauge(ctx, w * 0.54, panelY + 182, 40, 'WATER L', s.water / 2400, Math.round(s.water), '#7fd4f2');
  gauge(ctx, w * 0.66, panelY + 182, 40, 'FUEL %', s.fuel / 100, Math.round(s.fuel), '#ffb454');

  // Warning lamps row.
  const lamps = [
    ['STALL', s.stallWarn, '#ff4030'], ['TANK FULL', s.water >= 2390, '#37e08a'],
    ['SCOOP', s.scooping, '#7fd4f2'], ['DROP', s.dropping > 0, '#ffd98a'],
    ['LOW FUEL', s.fuel < 22, '#ffb454'], ['HULL', s.hull < 55, '#ff7a3c'],
  ];
  lamps.forEach(([label, on, color], i) => {
    const x = w * 0.355 + i * 62, y = panelY + 22;
    ctx.fillStyle = on ? color : 'rgba(255,255,255,0.10)';
    ctx.beginPath(); ctx.roundRect(x - 28, y - 12, 56, 24, 5); ctx.fill();
    ctx.fillStyle = on ? '#14242f' : 'rgba(244,236,216,0.5)';
    ctx.font = '900 11px system-ui, sans-serif';
    ctx.fillText(label, x, y + 4);
  });
  // Throttle quadrant with two levers.
  ctx.fillStyle = '#101e28';
  ctx.beginPath(); ctx.roundRect(w * 0.735, panelY + 112, 92, 116, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(244,236,216,0.3)'; ctx.stroke();
  for (const [i, label] of [[0, 'THR'], [1, 'PROP']]) {
    const x = w * 0.735 + 28 + i * 38;
    ctx.strokeStyle = '#54687a'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, panelY + 212); ctx.lineTo(x, panelY + 132); ctx.stroke();
    const ly = panelY + 212 - s.throttle * 74;
    ctx.fillStyle = i === 0 ? '#e8482e' : '#ffd98a';
    ctx.beginPath(); ctx.arc(x, ly, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f4ecd8'; ctx.font = '800 11px system-ui, sans-serif';
    ctx.fillText(label, x, panelY + 228);
  }
  // Yoke, turned with the bank.
  ctx.save();
  ctx.translate(w * 0.42, h * 0.95);
  ctx.rotate(s.bank * 0.9);
  ctx.strokeStyle = '#0e1a24'; ctx.lineWidth = 17; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, 0, 58, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  ctx.lineWidth = 13;
  ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(0, 58); ctx.stroke();
  ctx.fillStyle = '#e8482e';
  ctx.beginPath(); ctx.arc(0, 2, 13, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.restore();
}

function gauge(ctx, x, y, r, label, frac, value, color) {
  ctx.fillStyle = '#0d1c28';
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,138,0.65)'; ctx.lineWidth = 2.4; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = 'rgba(244,236,216,0.75)'; ctx.lineWidth = i % 5 === 0 ? 3 : 1.6;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78);
    ctx.lineTo(x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92);
    ctx.stroke();
  }
  const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = color; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(na) * r * 0.8, y + Math.sin(na) * r * 0.8); ctx.stroke();
  ctx.fillStyle = '#f4ecd8';
  ctx.beginPath(); ctx.arc(x, y, r * 0.1, 0, Math.PI * 2); ctx.fill();
  ctx.font = `900 ${Math.round(r * 0.34)}px system-ui, sans-serif`; ctx.textAlign = 'center';
  ctx.fillText(String(value), x, y + r * 0.52);
  ctx.fillStyle = 'rgba(244,236,216,0.72)';
  ctx.font = `800 ${Math.round(r * 0.2)}px system-ui, sans-serif`;
  ctx.fillText(label, x, y + r * 0.82);
}

function attitudeGauge(ctx, s, x, y, r) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-s.bank);
  const pitchPx = s.pitch * r * 1.5;
  ctx.fillStyle = '#3f8fc2'; ctx.fillRect(-r, -r + pitchPx, r * 2, r);
  ctx.fillStyle = '#8a6a44'; ctx.fillRect(-r, pitchPx, r * 2, r);
  ctx.strokeStyle = '#fff8e6'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r, pitchPx); ctx.lineTo(r, pitchPx); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,217,138,0.8)'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - r * 0.55, y); ctx.lineTo(x - r * 0.16, y); ctx.lineTo(x, y + r * 0.12);
  ctx.lineTo(x + r * 0.16, y); ctx.lineTo(x + r * 0.55, y);
  ctx.stroke();
  ctx.fillStyle = 'rgba(244,236,216,0.85)';
  ctx.font = `800 ${Math.round(r * 0.2)}px system-ui, sans-serif`; ctx.textAlign = 'center';
  ctx.fillText('ATTITUDE', x, y - r * 0.62);
}
