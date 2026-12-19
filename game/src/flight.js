// Flight model and sortie rules: throttle discipline, stall, scoop, drop,
// fire damage, landing grade. Arcade-true: every gauge is a real state value.

import { WORLD, MISSIONS, RUNWAY } from './config.js';
import { heightAt, isWater, windAt, freshFires, freshRings } from './world.js';

const KT = 0.514444; // knots -> m/s
export const msToKt = ms => ms / KT;
export const mToFt = m => m * 3.28084;

export function newSortie() {
  return {
    phase: 'ready',           // ready | flying | paused | landed | crashed | complete
    camera: 'chase',          // chase | cockpit
    t: 0, score: 0, missionIdx: 0, message: '', messageT: 0,
    // Aircraft state: x east, z north, alt metres; heading rad clockwise from north.
    x: -720, z: 0, alt: 15, heading: Math.PI / 2, pitch: 0, bank: 0,
    speed: 0, throttle: 0, vsi: 0, gLoad: 1,
    fuel: 100, water: 0, hull: 100, scooping: false, dropping: 0,
    airborne: false, stallWarn: false, gearDown: true,
    fires: freshFires(), rings: freshRings(),
    drops: 0, scoops: 0, ringsThreaded: 0, firesOut: 0,
    landingGrade: '', touchdownFpm: 0, bestCombo: 0, combo: 0,
    particles: [], spray: [], radio: [],
    wind: windAt(0), shake: 0, propAngle: 0,
  };
}

export function say(s, text) {
  s.message = text; s.messageT = 4.2;
  s.radio.unshift(text);
  if (s.radio.length > 4) s.radio.pop();
}

function award(s, points, why) {
  const comboBonus = Math.round(points * Math.min(0.5, s.combo * 0.08));
  s.score += points + comboBonus;
  say(s, `${why}  +${points + comboBonus}`);
}

function advanceMission(s) {
  const m = MISSIONS[s.missionIdx];
  if (!m) return;
  award(s, m.points, `✓ ${m.title}`);
  s.missionIdx++;
  if (s.missionIdx >= MISSIONS.length) {
    s.phase = 'complete';
    say(s, 'SORTIE COMPLETE — the chain breathes again.');
  } else {
    say(s, `NEXT: ${MISSIONS[s.missionIdx].brief}`);
  }
}

// One physics step. input: {pitch:-1..1, roll:-1..1, throttleDelta, scoopDrop:boolean}
export function stepFlight(s, input, dt) {
  if (s.phase !== 'flying') return;
  s.t += dt;
  s.wind = windAt(s.t);
  s.messageT = Math.max(0, s.messageT - dt);
  s.propAngle += dt * (6 + s.throttle * 46);

  // Throttle and engine: spool lag, fuel burn rises with power.
  s.throttle = clamp(s.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  if (s.fuel <= 0) s.throttle = Math.max(0, s.throttle - dt * 0.4);
  s.fuel = Math.max(0, s.fuel - dt * (0.045 + s.throttle * 0.16));

  // Attitude: bank turns the aircraft, pitch trades speed for height.
  const authority = clamp(msToKt(s.speed) / 90, 0.25, 1.15);
  s.bank += (input.roll * 0.92 - s.bank) * Math.min(1, dt * 3.2);
  s.pitch += (input.pitch * 0.34 - s.pitch) * Math.min(1, dt * 2.6);
  const turnRate = Math.tan(s.bank) * 9.81 / Math.max(28, s.speed) * authority;
  if (s.airborne) s.heading += turnRate * dt;
  s.gLoad = 1 / Math.max(0.45, Math.cos(s.bank)) + Math.abs(input.pitch) * 0.35;

  // Energy: thrust - drag - gravity along the flight path; water is heavy.
  const massFactor = 1 + (s.water / WORLD.tankLitres) * 0.22;
  const thrust = s.throttle * 11.5 / massFactor;
  const drag = 0.0016 * s.speed * s.speed * (1 + Math.abs(s.bank) * 0.35);
  const gravityAlong = Math.sin(s.pitch) * 9.81;
  s.speed = Math.max(0, s.speed + (thrust - drag - gravityAlong) * dt);
  const kt = msToKt(s.speed);
  s.stallWarn = s.airborne && kt < WORLD.stallKt + 9;

  // Vertical: lift from speed and pitch; below stall the nose drops and she sinks.
  const lift = clamp((kt - WORLD.stallKt) / 46, 0, 1);
  let climb = Math.sin(s.pitch) * s.speed * lift - (1 - lift) * (s.airborne ? 7.5 : 0);
  // Thermals over the fires lift a light aircraft — free height, rough air.
  for (const f of s.fires) {
    if (!f.alive) continue;
    const d = Math.hypot(s.x - f.x, s.z - f.z);
    if (d < f.radius * 1.6 && s.alt < 520) { climb += 3.4 * (1 - d / (f.radius * 1.6)); s.shake = Math.max(s.shake, 0.35); }
  }
  // Ground effect: the wing floats in the last metres, so a flare can save a firm arrival.
  const aglNow = s.alt - Math.max(heightAt(s.x, s.z), 0);
  if (s.airborne && aglNow < 26 && climb < 0) climb *= 0.45 + (aglNow / 26) * 0.55;
  s.vsi += (climb - s.vsi) * Math.min(1, dt * 2.2);

  // Move: heading vector plus wind drift.
  const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
  const windRad = (s.wind.dirDeg * Math.PI) / 180;
  const wx = -Math.sin(windRad) * s.wind.kt * KT, wz = -Math.cos(windRad) * s.wind.kt * KT;
  s.x += (fx * s.speed + wx * 0.55) * dt;
  s.z += (fz * s.speed + wz * 0.55) * dt;
  s.alt += s.vsi * dt;
  s.shake = Math.max(0, s.shake - dt * 1.4);

  const ground = heightAt(s.x, s.z);
  const overSea = ground < 1.5;

  // Scooping: skim the sea slow and level with the probe down (SPACE held low).
  s.scooping = false;
  if (input.scoopDrop && overSea && s.alt < 26 && kt > 62 && kt < 118 && Math.abs(s.bank) < 0.35) {
    s.scooping = true;
    const before = s.water;
    s.water = Math.min(WORLD.tankLitres, s.water + dt * 620);
    s.speed = Math.max(24, s.speed - dt * 3.1); // probe drag
    s.shake = Math.max(s.shake, 0.22);
    if (before < WORLD.tankLitres && s.water >= WORLD.tankLitres) {
      s.scoops++; s.combo++;
      say(s, 'TANK FULL — 2,400 L aboard. Climb for the fire line.');
      if (MISSIONS[s.missionIdx]?.id === 'scoop') advanceMission(s);
    }
  }

  // Ground contact: runway, sea skim, or terrain.
  const floor = Math.max(ground, 0) + 3.2;
  if (s.alt <= floor) {
    const sinkFpm = -s.vsi * 196.85;
    const onRunway = Math.abs(s.z - RUNWAY.z) < 38 && Math.abs(s.x - RUNWAY.x) < 700;
    if (!s.airborne) { s.alt = floor; s.vsi = Math.max(0, s.vsi); }
    else if (overSea && kt > 55 && sinkFpm < 420 && Math.abs(s.bank) < 0.3) {
      s.alt = floor; s.vsi = Math.max(0, s.vsi); // planing on the step, spray flying
    } else if (onRunway && sinkFpm < 820 && Math.abs(s.bank) < 0.32 && kt < 132) {
      touchDown(s, sinkFpm, kt);
    } else if (sinkFpm >= 820 || Math.abs(s.bank) > 0.55 || kt > 165) {
      crash(s, overSea ? 'Ditched hard in the channel.' : 'Struck the terrain.');
    } else {
      s.alt = floor; s.vsi = Math.max(0, s.vsi);
      s.hull = Math.max(0, s.hull - dt * 6);
      if (s.hull <= 0) crash(s, 'Hull torn open on the rocks.');
    }
  }
  if (s.alt > floor + 6) s.airborne = true;
  if (s.airborne && s.alt <= floor + 0.5 && s.speed < 12) s.airborne = false;
  s.alt = Math.min(s.alt, WORLD.ceilingFt / 3.28084);

  // Rings: crossing the disc threads it; centre hits pay a combo.
  for (const r of s.rings) {
    if (r.threaded) { r.pulse = Math.max(0, r.pulse - dt); continue; }
    const d = Math.hypot(s.x - r.x, s.z - r.z, (s.alt - r.altM) * 1.15);
    if (d < r.radius) {
      r.threaded = true; r.pulse = 1.6; s.ringsThreaded++; s.combo++;
      s.bestCombo = Math.max(s.bestCombo, s.combo);
      const centre = d < r.radius * 0.38;
      award(s, centre ? 320 : 180, centre ? `◎ ${r.label} — DEAD CENTRE` : `◎ ${r.label} THREADED`);
      const mid = MISSIONS[s.missionIdx]?.id;
      if (mid === 'climb' && r.label.startsWith('RING 1')) advanceMission(s);
      if (mid === 'rings' && s.rings[1].threaded && s.rings[2].threaded) advanceMission(s);
    }
  }

  updateParticles(s, dt);
}

function touchDown(s, sinkFpm, kt) {
  s.touchdownFpm = Math.round(sinkFpm);
  s.landingGrade = sinkFpm < 180 ? 'S — GREASED' : sinkFpm < 340 ? 'A — FIRM & FAIR'
    : sinkFpm < 500 ? 'B — ARRIVED' : 'C — COUNT THE RIVETS';
  s.hull = Math.max(0, s.hull - Math.max(0, (sinkFpm - 340) / 22));
  s.vsi = 0; s.alt = heightAt(s.x, s.z) + 3.2;
  say(s, `TOUCHDOWN ${Math.round(kt)} kt · sink ${s.touchdownFpm} fpm · grade ${s.landingGrade}`);
  if (MISSIONS[s.missionIdx]?.id === 'land') advanceMission(s);
  else if (s.phase === 'flying') { /* a practice landing: roll out, take off again */ }
}

function crash(s, why) {
  s.phase = 'crashed';
  s.shake = 1;
  say(s, `✕ ${why} Press ENTER to fly again.`);
}

// SPACE tap high with water aboard: the drop. Accuracy is judged where it lands.
export function dropWater(s) {
  if (s.phase !== 'flying' || s.water < 300 || s.alt < 40) return false;
  const litres = s.water;
  s.water = 0; s.dropping = 1.4; s.drops++;
  // The load carries forward and drifts downwind while it falls.
  const fallT = Math.sqrt((2 * Math.max(10, s.alt - heightAt(s.x, s.z))) / 9.81);
  const windRad = (s.wind.dirDeg * Math.PI) / 180;
  const lx = s.x + Math.sin(s.heading) * s.speed * fallT * 0.72 - Math.sin(windRad) * s.wind.kt * KT * fallT;
  const lz = s.z + Math.cos(s.heading) * s.speed * fallT * 0.72 - Math.cos(windRad) * s.wind.kt * KT * fallT;
  for (let i = 0; i < 90; i++) {
    s.particles.push({
      x: s.x + (hash(i, 1) - 0.5) * 14, z: s.z + (hash(i, 2) - 0.5) * 14,
      alt: s.alt - 4 - hash(i, 3) * 8,
      vx: Math.sin(s.heading) * s.speed * 0.8, vz: Math.cos(s.heading) * s.speed * 0.8,
      va: -6 - hash(i, 4) * 9, life: 2.6, kind: 'water',
    });
  }
  let best = null;
  for (const f of s.fires) {
    if (!f.alive) continue;
    const d = Math.hypot(lx - f.x, lz - f.z);
    if (!best || d < best.d) best = { f, d };
  }
  if (best && best.d < best.f.radius * 1.25) {
    const hit = clamp(1 - best.d / (best.f.radius * 1.25), 0.25, 1);
    const removed = Math.round(38 * hit * (litres / WORLD.tankLitres));
    best.f.intensity = Math.max(0, best.f.intensity - removed);
    s.combo++;
    if (best.f.intensity <= 0) {
      best.f.alive = false; s.firesOut++;
      award(s, 900, `${best.f.name.toUpperCase()} — OUT!`);
      if (MISSIONS[s.missionIdx]?.id === 'douse' && best.f.id === 'brine') advanceMission(s);
    } else {
      award(s, Math.round(420 * hit), `DIRECT HIT — ${best.f.name} at ${best.f.intensity}%`);
    }
  } else {
    s.combo = 0;
    say(s, 'Drop wide — read the smoke drift and lead the fire.');
  }
  return true;
}

function updateParticles(s, dt) {
  s.dropping = Math.max(0, s.dropping - dt);
  for (const p of s.particles) {
    p.life -= dt; p.va -= 9.81 * dt * 0.55;
    p.x += p.vx * dt; p.z += p.vz * dt; p.alt += p.va * dt;
    if (p.alt < Math.max(0, heightAt(p.x, p.z))) { p.alt = Math.max(0, heightAt(p.x, p.z)); p.va = 0; p.vx *= 0.8; p.vz *= 0.8; }
  }
  s.particles = s.particles.filter(p => p.life > 0);
  // Scoop spray and prop wash.
  if (s.scooping || (s.alt < 12 && s.speed > 26)) {
    for (let i = 0; i < 3; i++) {
      s.spray.push({ x: s.x - Math.sin(s.heading) * 10 + (hash(s.t * 60 + i, 7) - 0.5) * 16,
        z: s.z - Math.cos(s.heading) * 10 + (hash(s.t * 60 + i, 8) - 0.5) * 16,
        alt: 1 + hash(i, s.t) * 5, va: 4 + hash(i, 9) * 6, life: 0.9 });
    }
  }
  for (const p of s.spray) { p.life -= dt; p.alt += p.va * dt; p.va -= 12 * dt; }
  s.spray = s.spray.filter(p => p.life > 0 && p.alt > 0);
}

function hash(a, b) { const h = Math.sin(a * 91.7 + b * 47.3) * 24634.6; return h - Math.floor(h); }
export function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

export function headingDeg(s) {
  return ((s.heading * 180 / Math.PI) % 360 + 360) % 360;
}

// What the pilot should fly at next, for the HUD target diamond.
export function currentTarget(s) {
  const m = MISSIONS[s.missionIdx];
  if (!m) return { label: 'FREE FLIGHT', x: RUNWAY.x, z: RUNWAY.z, altM: 120 };
  switch (m.id) {
    case 'climb': return { label: 'RING 1', ...pick(s.rings[0]) };
    case 'scoop': return { label: 'SCOOP LANE', x: 2050, z: 640, altM: 18 };
    case 'douse': { const f = s.fires[0]; return { label: 'BRINE CAY FIRE', x: f.x, z: f.z, altM: 300 }; }
    case 'rings': return { label: s.rings[1].threaded ? 'RING 3' : 'RING 2', ...pick(s.rings[s.rings[1].threaded ? 2 : 1]) };
    case 'land': return { label: 'RWY 09 THRESHOLD', x: -560, z: 0, altM: 60 };
    default: return { label: 'PORT MERO', x: 0, z: 0, altM: 150 };
  }
}
function pick(r) { return { x: r.x, z: r.z, altM: r.altM }; }
