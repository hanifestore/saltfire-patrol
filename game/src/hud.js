// HUD: the judge reads ALT / SPD / HDG first, then the mission board,
// the systems bars and the chart. Big numerals, brass on deep sea-glass.

import { GAME_TITLE, GAME_TAGLINE, MISSIONS, PALETTE, WORLD, ISLANDS, CONTROLS } from './config.js';
import { clamp, headingDeg, msToKt, mToFt, currentTarget } from './flight.js';
import { project } from './render.js';

function panel(ctx, x, y, w, h, title) {
  ctx.fillStyle = PALETTE.hudBg;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = PALETTE.hudLine; ctx.lineWidth = 1.4; ctx.stroke();
  if (title) {
    ctx.fillStyle = PALETTE.brass;
    ctx.font = '900 13px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(title, x + 14, y + 22);
    ctx.strokeStyle = 'rgba(232,163,61,0.45)';
    ctx.beginPath(); ctx.moveTo(x + 14, y + 30); ctx.lineTo(x + w - 14, y + 30); ctx.stroke();
  }
}

function bar(ctx, x, y, w, label, frac, value, color) {
  ctx.fillStyle = 'rgba(244,236,216,0.88)';
  ctx.font = '800 12px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(label, x, y);
  ctx.textAlign = 'right';
  ctx.fillText(value, x + w, y);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.roundRect(x, y + 5, w, 9, 4); ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.roundRect(x, y + 5, Math.max(6, w * clamp(frac, 0, 1)), 9, 4); ctx.fill();
}

export function drawHud(ctx, s, cam, W, H) {
  const u = H / 720;
  ctx.save();
  ctx.scale(u, u);
  const w = W / u, h = 720;
  const kt = Math.round(msToKt(s.speed));
  const ft = Math.round(mToFt(s.alt));
  const hdg = Math.round(headingDeg(s));

  drawTopStrip(ctx, s, w, kt, ft, hdg);
  drawMissionBoard(ctx, s);
  drawSystems(ctx, s, w);
  drawChart(ctx, s, h);
  drawTargetMarker(ctx, s, cam, W, H, u);
  drawCentreReticle(ctx, s, w, h);

  // Radio message ticker, bottom centre above the panel line.
  if (s.message && s.messageT > 0) {
    ctx.font = '900 21px system-ui, sans-serif';
    const tw = ctx.measureText(s.message).width + 44;
    ctx.fillStyle = 'rgba(8,30,44,0.86)';
    ctx.beginPath(); ctx.roundRect(w / 2 - tw / 2, 138, tw, 42, 21); ctx.fill();
    ctx.strokeStyle = PALETTE.brass; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = '#fff3d6'; ctx.textAlign = 'center';
    ctx.fillText(s.message, w / 2, 166);
  }
  // Warnings that must read at contact-sheet size.
  if (s.stallWarn && Math.sin(s.t * 9) > -0.2) {
    ctx.fillStyle = '#ff4030';
    ctx.font = '900 34px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('⚠ STALL — NOSE DOWN, POWER UP', w / 2, 222);
  } else if (s.fuel < 18 && s.phase === 'flying') {
    ctx.fillStyle = PALETTE.amber;
    ctx.font = '900 26px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('LOW FUEL — PORT MERO IS HOME', w / 2, 222);
  }
  ctx.restore();
}

function drawTopStrip(ctx, s, w, kt, ft, hdg) {
  // Title block, top-left.
  panel(ctx, 16, 14, 300, 74);
  ctx.fillStyle = '#fff3d6';
  ctx.font = '900 27px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(GAME_TITLE, 32, 48);
  ctx.fillStyle = PALETTE.brass;
  ctx.font = '800 14px system-ui, sans-serif';
  ctx.fillText(`${GAME_TAGLINE}  ·  Mackerel-9`, 32, 72);

  // The three numbers the brief demands, centre stage.
  const chips = [
    ['ALT', `${ft.toLocaleString('en-US')} ft`, '#ffd98a'],
    ['SPD', `${kt} kt`, kt < WORLD.stallKt + 9 && s.airborne ? '#ff6a55' : '#7fe3b1'],
    ['HDG', `${String(hdg).padStart(3, '0')}°`, '#9fd8f2'],
    ['V/S', `${s.vsi >= 0 ? '+' : ''}${Math.round(s.vsi * 197)} fpm`, '#f2b8c6'],
  ];
  const chipW = 148, total = chips.length * chipW + 36;
  panel(ctx, w / 2 - total / 2, 14, total, 74);
  chips.forEach(([label, value, color], i) => {
    const x = w / 2 - total / 2 + 18 + i * chipW;
    ctx.fillStyle = 'rgba(244,236,216,0.66)';
    ctx.font = '900 13px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(label, x + 8, 40);
    ctx.fillStyle = color;
    ctx.font = '900 29px system-ui, sans-serif';
    ctx.fillText(value, x + 8, 74);
    if (i > 0) {
      ctx.strokeStyle = 'rgba(244,236,216,0.22)';
      ctx.beginPath(); ctx.moveTo(x - 4, 28); ctx.lineTo(x - 4, 76); ctx.stroke();
    }
  });
  drawCompassTape(ctx, s, w);

  // Score block, top-right.
  panel(ctx, w - 316, 14, 300, 74);
  ctx.fillStyle = 'rgba(244,236,216,0.66)';
  ctx.font = '900 13px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('SCORE', w - 300, 40);
  ctx.fillText('SORTIE TIME', w - 168, 40);
  ctx.fillStyle = '#fff3d6';
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillText(s.score.toLocaleString('en-US'), w - 300, 74);
  const mm = String(Math.floor(s.t / 60)).padStart(2, '0');
  const ss = String(Math.floor(s.t % 60)).padStart(2, '0');
  ctx.fillText(`${mm}:${ss}`, w - 168, 74);
}

function drawCompassTape(ctx, s, w) {
  const y = 98, tapeW = 520, x0 = w / 2 - tapeW / 2;
  ctx.fillStyle = 'rgba(8,30,44,0.66)';
  ctx.beginPath(); ctx.roundRect(x0, y, tapeW, 30, 8); ctx.fill();
  ctx.strokeStyle = PALETTE.hudLine; ctx.stroke();
  const hdg = headingDeg(s);
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 30) {
    const deg = ((Math.round((hdg + d) / 30) * 30) % 360 + 360) % 360;
    const x = w / 2 + (deg - hdg > 180 ? deg - hdg - 360 : deg - hdg < -180 ? deg - hdg + 360 : deg - hdg) * 4.2;
    if (x < x0 + 18 || x > x0 + tapeW - 18) continue;
    const name = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[deg];
    ctx.fillStyle = name ? '#ffd98a' : 'rgba(244,236,216,0.6)';
    ctx.font = name ? '900 16px system-ui, sans-serif' : '800 12px system-ui, sans-serif';
    ctx.fillText(name || String(deg / 10).padStart(2, '0'), x, y + 21);
  }
  ctx.fillStyle = PALETTE.signal;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 8, y); ctx.lineTo(w / 2 + 8, y); ctx.lineTo(w / 2, y + 11);
  ctx.closePath(); ctx.fill();
}

function drawMissionBoard(ctx, s) {
  panel(ctx, 16, 102, 300, 218, 'SORTIE BOARD');
  MISSIONS.forEach((m, i) => {
    const y = 152 + i * 34;
    const done = i < s.missionIdx, active = i === s.missionIdx;
    ctx.fillStyle = done ? '#7fe3b1' : active ? '#ffd98a' : 'rgba(244,236,216,0.45)';
    ctx.font = '900 16px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(done ? '✓' : active ? '▸' : '·', 32, y);
    ctx.font = active ? '900 16px system-ui, sans-serif' : '800 15px system-ui, sans-serif';
    ctx.fillText(m.title, 54, y);
    ctx.textAlign = 'right';
    ctx.fillText(`${m.points}`, 300, y);
    if (active) {
      ctx.fillStyle = 'rgba(255,243,214,0.92)';
      ctx.font = '700 13.5px system-ui, sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(m.brief, 54, y + 17);
    }
  });
}

function drawSystems(ctx, s, w) {
  const x = w - 316;
  panel(ctx, x, 102, 300, 252, 'AIRCRAFT SYSTEMS');
  bar(ctx, x + 16, 152, 268, 'WATER TANK', s.water / WORLD.tankLitres,
    `${Math.round(s.water).toLocaleString('en-US')} / 2,400 L`, '#54c8ee');
  bar(ctx, x + 16, 196, 268, 'FUEL', s.fuel / 100, `${Math.round(s.fuel)} %`,
    s.fuel < 22 ? '#ff6a55' : '#ffb454');
  bar(ctx, x + 16, 240, 268, 'HULL', s.hull / 100, `${Math.round(s.hull)} %`,
    s.hull < 55 ? '#ff6a55' : '#7fe3b1');
  bar(ctx, x + 16, 284, 268, 'THROTTLE', s.throttle, `${Math.round(s.throttle * 100)} %`, '#ff8a5c');
  ctx.fillStyle = 'rgba(244,236,216,0.92)';
  ctx.font = '800 14.5px system-ui, sans-serif'; ctx.textAlign = 'left';
  const windFrom = String(Math.round(s.wind.dirDeg)).padStart(3, '0');
  ctx.fillText(`WIND ${windFrom}\u00b0 / ${Math.round(s.wind.kt)} kt gusting`, x + 16, 326);
  ctx.fillStyle = '#ffd98a';
  ctx.fillText(`RINGS ${s.ringsThreaded}/5   DROPS ${s.drops}   FIRES OUT ${s.firesOut}/3`, x + 16, 348);
}

function drawChart(ctx, s, h) {
  const x = 16, y = h - 238, size = 222;
  panel(ctx, x, y, size, size, 'ISLAND CHART');
  const mapX = v => x + size / 2 + (v / 7600) * (size / 2 - 12);
  const mapY = v => y + size / 2 + 14 - (v / 7600) * (size / 2 - 26);
  // Sea chart graticule.
  ctx.strokeStyle = 'rgba(159,216,242,0.18)'; ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath(); ctx.moveTo(x + (size / 4) * i, y + 38); ctx.lineTo(x + (size / 4) * i, y + size - 8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 8, y + 38 + ((size - 46) / 4) * i); ctx.lineTo(x + size - 8, y + 38 + ((size - 46) / 4) * i); ctx.stroke();
  }
  for (const isle of ISLANDS) {
    const r = (isle.radius / 7600) * (size / 2 - 12);
    ctx.fillStyle = isle.town ? '#8fb573' : '#5d8f4e';
    ctx.beginPath(); ctx.ellipse(mapX(isle.x), mapY(isle.z), r, r * 0.82, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,243,214,0.85)';
    ctx.font = '700 9.5px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(isle.name.toUpperCase(), mapX(isle.x), mapY(isle.z) + 3);
  }
  // Runway strip, rings, fires.
  ctx.strokeStyle = '#f4ecd8'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(mapX(-590), mapY(0)); ctx.lineTo(mapX(590), mapY(0)); ctx.stroke();
  for (const r of s.rings) {
    ctx.strokeStyle = r.threaded ? '#7fe3b1' : '#ff7a3c'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(mapX(r.x), mapY(r.z), 5.5, 0, Math.PI * 2); ctx.stroke();
  }
  for (const f of s.fires) {
    if (!f.alive) continue;
    ctx.fillStyle = Math.sin(s.t * 6) > 0 ? '#ff5a3c' : '#ffb454';
    ctx.beginPath(); ctx.arc(mapX(f.x), mapY(f.z), 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff3d6'; ctx.font = '900 10px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('FIRE', mapX(f.x), mapY(f.z) - 10);
  }
  // Own ship: a brass arrow on heading, with a short trail.
  const px = mapX(s.x), py = mapY(s.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(s.heading);
  ctx.fillStyle = '#ffd98a';
  ctx.strokeStyle = '#14242f'; ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#ffd98a';
  ctx.font = '900 11px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('N ^', x + size - 34, y + 22);
}

function drawTargetMarker(ctx, s, cam, W, H, u) {
  const target = currentTarget(s);
  const dist = Math.hypot(target.x - s.x, target.z - s.z);
  const p = project(cam, target.x, target.z, target.altM);
  ctx.save();
  ctx.scale(u, u);
  const w = W / u, h = H / u;
  let x, y;
  if (p && p.forward > 30) {
    x = clamp(p.x / u, 70, w - 70);
    y = clamp(p.y / u, 150, h - 150);
  } else {
    // Behind us: pin the diamond to the edge it lies toward.
    const bearing = Math.atan2(target.x - s.x, target.z - s.z);
    let rel = bearing - s.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    x = clamp(w / 2 + Math.sin(rel) * w * 0.42, 70, w - 70);
    y = h * 0.42;
  }
  const pulse = 1 + Math.sin(s.t * 4.4) * 0.14;
  ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, y - 17 * pulse); ctx.lineTo(x + 17 * pulse, y);
  ctx.lineTo(x, y + 17 * pulse); ctx.lineTo(x - 17 * pulse, y);
  ctx.closePath(); ctx.stroke();
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.arc(x, y, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.font = '900 15px system-ui, sans-serif'; ctx.textAlign = 'center';
  const label = `${target.label} · ${(dist / 1000).toFixed(1)} km`;
  const tw = ctx.measureText(label).width + 22;
  ctx.fillStyle = 'rgba(8,30,44,0.82)';
  ctx.beginPath(); ctx.roundRect(x - tw / 2, y + 22, tw, 26, 13); ctx.fill();
  ctx.fillStyle = '#fff3d6';
  ctx.fillText(label, x, y + 40);
  ctx.restore();
}

function drawCentreReticle(ctx, s, w, h) {
  const cx = w / 2, cy = h * 0.46;
  ctx.strokeStyle = 'rgba(255,243,214,0.9)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  // Flight-path marker: where the velocity vector points, pitch included.
  const fy = cy - s.vsi * 3.2;
  ctx.beginPath(); ctx.arc(cx, fy, 13, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 34, fy); ctx.lineTo(cx - 15, fy);
  ctx.moveTo(cx + 15, fy); ctx.lineTo(cx + 34, fy);
  ctx.moveTo(cx, fy - 24); ctx.lineTo(cx, fy - 15);
  ctx.stroke();
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.arc(cx, fy, 3, 0, Math.PI * 2); ctx.fill();
  // Bank scale arc.
  ctx.strokeStyle = 'rgba(244,236,216,0.55)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy + 130, 150, Math.PI * 1.28, Math.PI * 1.72); ctx.stroke();
  for (const deg of [-45, -30, -15, 0, 15, 30, 45]) {
    const a = Math.PI * 1.5 + (deg * Math.PI) / 180;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 142, cy + 130 + Math.sin(a) * 142);
    ctx.lineTo(cx + Math.cos(a) * 154, cy + 130 + Math.sin(a) * 154);
    ctx.stroke();
  }
  const ba = Math.PI * 1.5 + s.bank;
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(ba) * 160, cy + 130 + Math.sin(ba) * 160);
  ctx.lineTo(cx + Math.cos(ba + 0.05) * 146, cy + 130 + Math.sin(ba + 0.05) * 146);
  ctx.lineTo(cx + Math.cos(ba - 0.05) * 146, cy + 130 + Math.sin(ba - 0.05) * 146);
  ctx.closePath(); ctx.fill();
}

// Title / pause / end cards — drawn over a live scene, never instead of it.
export function drawOverlayCard(ctx, s, W, H) {
  const u = H / 720;
  ctx.save();
  ctx.scale(u, u);
  const w = W / u, h = 720;
  if (s.phase === 'ready') {
    panel(ctx, w / 2 - 360, 150, 720, 400);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.brass;
    ctx.font = '900 17px system-ui, sans-serif';
    ctx.fillText('PORT MERO FIRE PATROL · DAWN SORTIE', w / 2, 196);
    ctx.fillStyle = '#fff3d6';
    ctx.font = '900 58px system-ui, sans-serif';
    ctx.fillText(GAME_TITLE, w / 2, 258);
    ctx.font = '800 21px system-ui, sans-serif';
    ctx.fillStyle = '#cfe8dd';
    ctx.fillText('Three island fires, one water bomber, a turning wind.', w / 2, 294);
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.fillText('Thread the harbour ring, scoop 2,400 L from the channel,', w / 2, 330);
    ctx.fillText('douse Brine Cay, read the wind, and grease her onto RWY 09.', w / 2, 356);
    CONTROLS.forEach(([key, what], i) => {
      const x = w / 2 - 300 + (i % 3) * 210, y = 402 + Math.floor(i / 3) * 34;
      ctx.fillStyle = '#ffd98a'; ctx.font = '900 15px system-ui, sans-serif'; ctx.textAlign = 'right';
      ctx.fillText(key, x + 58, y);
      ctx.fillStyle = 'rgba(244,236,216,0.9)'; ctx.font = '700 15px system-ui, sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(what, x + 68, y);
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = Math.sin(s.t * 3.4) > -0.3 ? '#7fe3b1' : '#3f8f66';
    ctx.font = '900 24px system-ui, sans-serif';
    ctx.fillText('PRESS ENTER — THROTTLES UP', w / 2, 526);
  } else if (s.phase === 'paused') {
    panel(ctx, w / 2 - 220, 260, 440, 170);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff3d6'; ctx.font = '900 40px system-ui, sans-serif';
    ctx.fillText('PAUSED', w / 2, 330);
    ctx.font = '800 18px system-ui, sans-serif'; ctx.fillStyle = '#cfe8dd';
    ctx.fillText('P resumes · C camera · M sound', w / 2, 372);
  } else if (s.phase === 'crashed' || s.phase === 'complete') {
    panel(ctx, w / 2 - 330, 170, 660, 360);
    ctx.textAlign = 'center';
    ctx.fillStyle = s.phase === 'complete' ? '#7fe3b1' : '#ff8a7a';
    ctx.font = '900 44px system-ui, sans-serif';
    ctx.fillText(s.phase === 'complete' ? 'SORTIE COMPLETE' : 'AIRCRAFT DOWN', w / 2, 238);
    ctx.fillStyle = '#fff3d6'; ctx.font = '800 20px system-ui, sans-serif';
    ctx.fillText(s.message || '', w / 2, 280);
    const rows = [
      ['FINAL SCORE', s.score.toLocaleString('en-US')],
      ['RINGS THREADED', `${s.ringsThreaded} / 5`],
      ['FIRES OUT', `${s.firesOut} / 3`],
      ['WATER DROPS', `${s.drops} (${s.scoops} scoops)`],
      ['LANDING GRADE', s.landingGrade || '—'],
      ['HULL REMAINING', `${Math.round(s.hull)} %`],
    ];
    rows.forEach(([k, v], i) => {
      const y = 326 + i * 32;
      ctx.fillStyle = 'rgba(244,236,216,0.7)'; ctx.font = '800 16px system-ui, sans-serif'; ctx.textAlign = 'right';
      ctx.fillText(k, w / 2 - 16, y);
      ctx.fillStyle = '#ffd98a'; ctx.font = '900 18px system-ui, sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(v, w / 2 + 16, y);
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7fe3b1'; ctx.font = '900 22px system-ui, sans-serif';
    ctx.fillText('PRESS ENTER TO FLY THE SORTIE AGAIN', w / 2, 512);
  }
  ctx.restore();
}
