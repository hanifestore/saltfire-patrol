// SALTFIRE PATROL — one seaplane, one island chain, three fires before the wind turns.
// Every number the HUD shows comes from these tables, so the panels never lie.

export const GAME_TITLE = 'SALTFIRE PATROL';
export const GAME_TAGLINE = 'Scoop. Soak. Land.';
export const AIRCRAFT_NAME = 'Mackerel-9 water bomber';
export const CALLSIGN = 'PATROL 7';

export const WORLD = {
  seaLevel: 0,
  ceilingFt: 5200,
  stallKt: 58,
  cruiseKt: 132,
  neverExceedKt: 196,
  tankLitres: 2400,
  fuelMinutes: 14,
  runwayHeadingDeg: 90,
  runwayLengthM: 1180,
  runwayWidthM: 46,
};

// Islands are gaussian bumps over a drowned ridge; heightAt() in world.js reads this table.
export const ISLANDS = [
  { name: 'Port Mero',    x: 0,     z: 0,     radius: 1500, peak: 96,  seed: 11, town: true },
  { name: 'Brine Cay',    x: 3400,  z: 2100,  radius: 1150, peak: 210, seed: 23, town: false },
  { name: 'Gull Rock',    x: -2900, z: 3300,  radius: 900,  peak: 330, seed: 37, town: false },
  { name: 'Tern Atoll',   x: 1500,  z: 5600,  radius: 1350, peak: 64,  seed: 41, town: true },
  { name: 'Sable Peak',   x: -4200, z: -1600, radius: 1250, peak: 470, seed: 53, town: false },
  { name: 'Widow Shoal',  x: 5200,  z: -2400, radius: 1000, peak: 150, seed: 67, town: false },
  { name: 'Cinder Holm',  x: 800,   z: -4600, radius: 1100, peak: 260, seed: 71, town: false },
];

export const RUNWAY = { x: 0, z: 0, headingDeg: 90, name: 'Port Mero RWY 09' };

// Wildfires: intensity 0..100, each drop of a full tank removes roughly a third.
export const FIRES = [
  { id: 'brine',  name: 'Brine Cay pine fire',   x: 3300, z: 2250, radius: 210, intensity: 86 },
  { id: 'gull',   name: 'Gull Rock scrub fire',  x: -2750, z: 3450, radius: 170, intensity: 64 },
  { id: 'cinder', name: 'Cinder Holm peat fire', x: 900,  z: -4450, radius: 240, intensity: 100 },
];

// Smoke rings the patrol threads to read the wind before a drop.
export const RINGS = [
  { x: 1200, z: 700,  altM: 210, radius: 46, label: 'RING 1 · HARBOUR' },
  { x: 2300, z: 1500, altM: 260, radius: 42, label: 'RING 2 · CHANNEL' },
  { x: 3050, z: 2050, altM: 300, radius: 38, label: 'RING 3 · FIRE LINE' },
  { x: -1500, z: 2600, altM: 340, radius: 44, label: 'RING 4 · GULL PASS' },
  { x: 700,  z: -3000, altM: 280, radius: 40, label: 'RING 5 · SOUTH DRIFT' },
];

export const MISSIONS = [
  { id: 'climb',  title: '1 · CLIMB OUT',      brief: 'Thread Ring 1 over the harbour',        points: 400 },
  { id: 'scoop',  title: '2 · SCOOP THE SEA',  brief: 'Skim the channel, fill the 2,400 L tank', points: 500 },
  { id: 'douse',  title: '3 · DOUSE BRINE CAY', brief: 'Drop on the pine fire until it dies',   points: 1200 },
  { id: 'rings',  title: '4 · READ THE WIND',  brief: 'Thread Rings 2 and 3 on the fire line', points: 800 },
  { id: 'land',   title: '5 · BRING HER HOME', brief: 'Land on Port Mero RWY 09, gently',      points: 1000 },
];

export const PALETTE = {
  ink: '#0d2436', paper: '#f4ecd8', brass: '#e8a33d', signal: '#ff5a3c',
  sea: '#146b7d', seaDeep: '#0b4258', foam: '#cfe8dd', sand: '#e3cf9e',
  grass: '#5d8f4e', pine: '#2e5d3a', rock: '#7a7268', snow: '#eef2ee',
  hudBg: 'rgba(8,30,44,0.9)', hudLine: 'rgba(244,236,216,0.55)',
  amber: '#ffb454', mint: '#7fe3b1', skyTop: '#2e7fb8', skyLow: '#f2c98a',
};

export const CONTROLS = [
  ['← → / A D', 'bank & turn'], ['↑ ↓ / W S', 'pitch'], ['mouse', 'steer'],
  ['R / F', 'throttle'], ['SPACE', 'scoop / drop'], ['C', 'camera'],
  ['P', 'pause'], ['M', 'sound'], ['ENTER', 'start / restart'],
];
