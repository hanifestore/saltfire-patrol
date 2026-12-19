// SALTFIRE PATROL — boot, sortie loop, camera swap and screenshot poses.
// ?shot=cover|cockpit|scoop|drop freezes a seeded mid-action moment so the
// screenshots are real renders of this code, identical on every machine.

import { scatterProps, cloudDeck } from './world.js';
import { newSortie, stepFlight, dropWater, say, headingDeg, msToKt, mToFt } from './flight.js';
import { drawWorld, drawAircraftChase, drawCockpit } from './render.js';
import { drawHud, drawOverlayCard } from './hud.js';
import { PatrolInput } from './input.js';
import { PatrolAudio } from './audio.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const ctx = canvas.getContext('2d');
const props = scatterProps();
const clouds = cloudDeck();
const audio = new PatrolAudio();

let sortie = newSortie();
let lastTime = performance.now();
let statusClock = 0;
let prevMission = 0, prevRings = 0, prevFiresOut = 0, stallClock = 0;

const params = new URLSearchParams(location.search);
const shotPose = params.get('shot');
if (shotPose) applyShotPose(sortie, shotPose);

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
}
window.addEventListener('resize', resize);
resize();

const input = new PatrolInput(canvas, {
  onEnter() {
    audio.ensureStarted();
    if (sortie.phase === 'ready') {
      sortie.phase = 'flying';
      sortie.throttle = 0.86;
      say(sortie, 'PATROL 7 rolling RWY 09 — rotate at 72 kt, Ring 1 ahead.');
    } else if (sortie.phase === 'crashed' || sortie.phase === 'complete') {
      sortie = newSortie();
      sortie.phase = 'flying';
      sortie.throttle = 0.86;
      prevMission = 0; prevRings = 0; prevFiresOut = 0;
      say(sortie, 'New sortie — dawn patrol, three fires reported.');
    }
  },
  onCamera() {
    sortie.camera = sortie.camera === 'chase' ? 'cockpit' : 'chase';
    say(sortie, sortie.camera === 'cockpit' ? 'Cockpit view — instruments lit.' : 'Chase view — Mackerel-9 in frame.');
  },
  onPause() {
    if (sortie.phase === 'flying') sortie.phase = 'paused';
    else if (sortie.phase === 'paused') sortie.phase = 'flying';
  },
  onMute() { say(sortie, audio.toggleMute() ? 'Sound off.' : 'Sound on.'); },
  onPointer() { audio.ensureStarted(); },
  onWheel(delta) { sortie.throttle = Math.max(0, Math.min(1, sortie.throttle + delta)); },
  onDropTap() {
    audio.ensureStarted();
    // A tap high with water aboard is the drop; held low over the sea it scoops.
    if (sortie.alt > 42 && sortie.water >= 300) {
      if (dropWater(sortie)) audio.dropWhoosh();
    }
  },
});

function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  if (!shotPose) {
    if (sortie.phase === 'ready' || sortie.phase === 'crashed' || sortie.phase === 'complete') {
      sortie.t += dt; // the world stays alive behind the card
      sortie.propAngle += dt * (sortie.phase === 'ready' ? 9 : 1.5);
    }
    stepFlight(sortie, input.axes(), dt);
    announceEvents(dt);
    audio.update(sortie);
  }
  const W = canvas.width, H = canvas.height;
  const cam = drawWorld(ctx, sortie, props, clouds, W, H);
  if (sortie.camera === 'cockpit') drawCockpit(ctx, sortie, W, H);
  else drawAircraftChase(ctx, sortie, W, H);
  drawHud(ctx, sortie, cam, W, H);
  if (sortie.phase !== 'flying') drawOverlayCard(ctx, sortie, W, H);
  statusClock += dt;
  if (statusClock > 1.2) {
    statusClock = 0;
    statusEl.textContent =
      `Altitude ${Math.round(mToFt(sortie.alt))} feet, speed ${Math.round(msToKt(sortie.speed))} knots, ` +
      `heading ${Math.round(headingDeg(sortie))} degrees. ${sortie.message}`;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function announceEvents(dt) {
  if (sortie.missionIdx !== prevMission) { prevMission = sortie.missionIdx; audio.missionFanfare(); }
  if (sortie.ringsThreaded !== prevRings) { prevRings = sortie.ringsThreaded; audio.ringChime(true); }
  if (sortie.firesOut !== prevFiresOut) { prevFiresOut = sortie.firesOut; audio.missionFanfare(); }
  stallClock -= dt;
  if (sortie.stallWarn && stallClock <= 0) { stallClock = 0.9; audio.stallHorn(); }
}

// Seeded screenshot poses: mid-action, instruments lit, target ahead.
function applyShotPose(s, name) {
  s.phase = 'flying';
  s.airborne = true;
  s.messageT = 99;
  if (name === 'cover') {
    // Chase view down the fire line: Ring 3 centred, Brine Cay burning beyond.
    Object.assign(s, {
      x: 2665, z: 1838, alt: 288, heading: 0.86, pitch: 0.045, bank: -0.16,
      speed: 63, throttle: 0.78, vsi: 3.4, fuel: 81, water: 2400, hull: 96,
      t: 214, score: 2450, missionIdx: 2, ringsThreaded: 1, scoops: 1, combo: 2,
      camera: 'chase', propAngle: 1.1,
    });
    s.rings[0].threaded = true;
    say(s, 'TANK FULL — Ring 3 on the fire line, smoke drifting left.');
  } else if (name === 'cockpit') {
    // Final for RWY 09 through the windshield, PAPI and threshold ahead.
    Object.assign(s, {
      x: -950, z: 18, alt: 49, heading: Math.PI / 2, pitch: -0.028, bank: 0.05,
      speed: 35, throttle: 0.34, vsi: -2.1, fuel: 47, water: 420, hull: 92,
      t: 522, score: 4180, missionIdx: 4, ringsThreaded: 3, drops: 2, scoops: 2,
      firesOut: 1, camera: 'cockpit', propAngle: 2.4,
    });
    s.rings[0].threaded = s.rings[1].threaded = s.rings[2].threaded = true;
    s.fires[0].alive = false; s.fires[0].intensity = 0;
    say(s, 'FINAL RWY 09 — two white, two red. Grease her on.');
  } else if (name === 'scoop') {
    // On the step in the scoop lane: spray sheeting, buoys and Ring 1 ahead.
    Object.assign(s, {
      x: 1500, z: 150, alt: 17, heading: 0.72, pitch: 0.02, bank: 0.1,
      speed: 45, throttle: 0.92, vsi: 0.4, fuel: 88, water: 1520, hull: 98,
      t: 96, score: 760, missionIdx: 1, ringsThreaded: 1, scooping: true,
      camera: 'chase', propAngle: 0.4,
    });
    s.rings[0].threaded = true;
    for (let i = 0; i < 70; i++) {
      const a = Math.sin(i * 47.3) * 0.5 + 0.5, b = Math.sin(i * 91.7) * 0.5 + 0.5;
      s.spray.push({
        x: s.x - Math.sin(s.heading) * (12 + a * 90) + (b - 0.5) * 46,
        z: s.z - Math.cos(s.heading) * (12 + a * 90) + (a - 0.5) * 46,
        alt: 1 + b * 11, va: 3, life: 1,
      });
    }
    say(s, 'SCOOPING — 1,520 L and climbing, hold her on the step.');
  } else if (name === 'drop') {
    // Dusk drop over Brine Cay: doors open, load pouring onto the flame front.
    Object.assign(s, {
      x: 2538, z: 1668, alt: 338, heading: 0.82, pitch: 0.01, bank: 0.17,
      speed: 58, throttle: 0.66, vsi: 1.2, fuel: 63, water: 0, hull: 94,
      t: 388, score: 3360, missionIdx: 2, ringsThreaded: 2, drops: 1, scoops: 1,
      dropping: 1.25, camera: 'chase', propAngle: 3.0, skyMode: 'dusk',
    });
    s.rings[0].threaded = s.rings[1].threaded = true;
    s.fires[0].intensity = 38;
    for (let i = 0; i < 110; i++) {
      const a = Math.sin(i * 47.3) * 0.5 + 0.5, b = Math.sin(i * 91.7) * 0.5 + 0.5;
      s.particles.push({
        x: s.x + Math.sin(s.heading) * a * 260 + (b - 0.5) * 60,
        z: s.z + Math.cos(s.heading) * a * 260 + (a - 0.5) * 60,
        alt: s.alt - 14 - a * 190, vx: 0, vz: 0, va: -8, life: 2, kind: 'water',
      });
    }
    say(s, 'DIRECT HIT — Brine Cay pine fire at 38%.');
  } else if (name === 'start') {
    s.phase = 'ready';
    Object.assign(s, { x: -720, z: 0, alt: 17.2, heading: Math.PI / 2, speed: 0, throttle: 0.12, t: 8 });
  }
  s.wind = { dirDeg: 238, kt: 13 };
}
