// The island chain: deterministic terrain, fires, boats, trees and weather.
// No assets — every height and every pine comes from a seeded hash, so a
// screenshot pose renders the same world on every machine.

import { ISLANDS, FIRES, RINGS, RUNWAY } from './config.js';

export function hash2(x, z, seed = 0) {
  let h = Math.sin(x * 127.1 + z * 311.7 + seed * 74.7) * 43758.5453;
  return h - Math.floor(h);
}

export function valueNoise(x, z, seed = 0) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi, seed), b = hash2(xi + 1, zi, seed);
  const c = hash2(xi, zi + 1, seed), d = hash2(xi + 1, zi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x, z, seed = 0) {
  return valueNoise(x, z, seed) * 0.55
       + valueNoise(x * 2.3, z * 2.3, seed + 9) * 0.3
       + valueNoise(x * 5.1, z * 5.1, seed + 17) * 0.15;
}

// Terrain height in metres. The runway plateau is carved flat around Port Mero.
export function heightAt(x, z) {
  let h = -26 + fbm(x / 2600, z / 2600, 3) * 14; // drowned ridge under the sea
  for (const isle of ISLANDS) {
    const dx = x - isle.x, dz = z - isle.z;
    const d2 = (dx * dx + dz * dz) / (isle.radius * isle.radius);
    if (d2 > 4) continue;
    const bump = Math.exp(-d2 * 1.9);
    const rough = 0.62 + fbm(x / 420, z / 420, isle.seed) * 0.75;
    h = Math.max(h, -18 + isle.peak * bump * rough);
  }
  // Runway plateau: blend to 14 m inside an east-west strip.
  const rx = Math.abs(x - RUNWAY.x), rz = Math.abs(z - RUNWAY.z);
  if (rx < 950 && rz < 260) {
    const t = Math.min(1, Math.max(0, (950 - rx) / 320)) * Math.min(1, Math.max(0, (260 - rz) / 150));
    h = h * (1 - t) + 14 * t;
  }
  return h;
}

export function isWater(x, z) { return heightAt(x, z) < 1.5; }

export function biomeAt(x, z, h) {
  if (h < 1.5) return 'sea';
  if (h < 7) return 'sand';
  if (h < 90) return fbm(x / 300, z / 300, 31) > 0.52 ? 'pine' : 'grass';
  if (h < 240) return fbm(x / 260, z / 260, 47) > 0.45 ? 'pine' : 'rock';
  if (h < 380) return 'rock';
  return 'snow';
}

// Live fire state (copied so a restart is clean).
export function freshFires() {
  return FIRES.map(f => ({ ...f, alive: true, smoke: 0 }));
}

export function freshRings() {
  return RINGS.map(r => ({ ...r, threaded: false, pulse: 0 }));
}

// Fishing boats working the channel, each on its own slow circuit.
export const BOATS = [
  { name: 'FV Brine',   cx: 1700, cz: 900,  r: 420, speed: 0.021, phase: 0.4, hull: '#c84b32' },
  { name: 'FV Tern',    cx: 900,  cz: 4300, r: 560, speed: 0.016, phase: 2.1, hull: '#2e6f8e' },
  { name: 'FV Mackerel', cx: -1600, cz: 1500, r: 480, speed: 0.019, phase: 4.0, hull: '#d9a441' },
  { name: 'FV Widow',   cx: 4300, cz: -1200, r: 520, speed: 0.014, phase: 1.2, hull: '#5d7a4e' },
  { name: 'FV Cinder',  cx: 300,  cz: -3300, r: 440, speed: 0.018, phase: 5.3, hull: '#7a4e8e' },
];

export function boatPose(boat, t) {
  const a = boat.phase + t * boat.speed;
  return {
    x: boat.cx + Math.cos(a) * boat.r,
    z: boat.cz + Math.sin(a) * boat.r,
    heading: Math.atan2(-Math.sin(a), Math.cos(a)),
    bob: Math.sin(t * 1.3 + boat.phase * 7) * 0.7,
  };
}

// Pines and harbour houses, scattered once from the seed — never Math.random.
export function scatterProps() {
  const pines = [], houses = [], buoys = [];
  for (const isle of ISLANDS) {
    for (let i = 0; i < 260; i++) {
      const a = hash2(i, isle.seed, 5) * Math.PI * 2;
      const r = Math.sqrt(hash2(i, isle.seed, 6)) * isle.radius * 0.92;
      const x = isle.x + Math.cos(a) * r, z = isle.z + Math.sin(a) * r;
      const h = heightAt(x, z);
      if (h > 9 && h < 300 && !(Math.abs(z) < 130 && Math.abs(x) < 850)) pines.push({ x, z, h, s: 0.7 + hash2(i, 3, isle.seed) * 0.9, lean: hash2(i, 4, 1) - 0.5 });
    }
    if (isle.town) {
      for (let i = 0; i < 46; i++) {
        const a = hash2(i, isle.seed, 21) * Math.PI * 2;
        const r = 180 + hash2(i, isle.seed, 22) * 620;
        const x = isle.x + Math.cos(a) * r, z = isle.z + Math.sin(a) * r;
        const h = heightAt(x, z);
        if (h > 6 && h < 70 && Math.abs(z) > 140) {
          houses.push({ x, z, h, w: 14 + hash2(i, 1, 2) * 16, rot: hash2(i, 2, 2) * Math.PI,
            wall: ['#e8dcc0', '#d9b48a', '#b7c9c2', '#e0a184'][i % 4], roof: ['#8e4432', '#5d6e7a', '#a35d33'][i % 3] });
        }
      }
    }
  }
  for (let i = 0; i < 14; i++) {
    const x = 500 + i * 260, z = 620 + Math.sin(i * 1.7) * 130;
    buoys.push({ x, z, phase: i * 0.9 });
  }
  return { pines, houses, buoys };
}

// Cloud deck: flat-bottomed cumulus billboards drifting with the wind.
export function cloudDeck() {
  const clouds = [];
  for (let i = 0; i < 42; i++) {
    clouds.push({
      x: (hash2(i, 8, 4) - 0.5) * 15000,
      z: (hash2(i, 9, 4) - 0.5) * 15000,
      alt: 620 + hash2(i, 10, 4) * 420,
      scale: 260 + hash2(i, 11, 4) * 520,
      shade: 0.82 + hash2(i, 12, 4) * 0.18,
    });
  }
  return clouds;
}

// Weather: a sea breeze that veers and gusts; the HUD reads it, the plane feels it.
export function windAt(t) {
  const dirDeg = 235 + Math.sin(t / 47) * 26;
  const kt = 11 + Math.sin(t / 13) * 4 + Math.sin(t / 3.7) * 2.2;
  return { dirDeg, kt: Math.max(3, kt) };
}

export const LIGHTHOUSE = { x: -1050, z: 780, name: 'Mero Light' };
export const HARBOUR = { x: 620, z: 560, name: 'Port Mero harbour' };
