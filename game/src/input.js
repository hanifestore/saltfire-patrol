// Keyboard and mouse: arrows/WASD fly, mouse steers toward the cursor,
// R/F work the throttles, SPACE scoops low or drops high, C swaps camera.

export class PatrolInput {
  constructor(canvas, hooks) {
    this.keys = new Set();
    this.mouse = { x: 0.5, y: 0.5, active: false, down: false };
    this.hooks = hooks;
    window.addEventListener('keydown', e => {
      const key = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
      if (!e.repeat) {
        if (key === 'enter') hooks.onEnter();
        if (key === 'c') hooks.onCamera();
        if (key === 'p') hooks.onPause();
        if (key === 'm') hooks.onMute();
        if (key === ' ') hooks.onDropTap();
      }
      this.keys.add(key);
    });
    window.addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase()));
    canvas.addEventListener('pointermove', e => {
      this.mouse.x = e.clientX / window.innerWidth;
      this.mouse.y = e.clientY / window.innerHeight;
      this.mouse.active = true;
    });
    canvas.addEventListener('pointerdown', e => {
      this.mouse.down = true;
      hooks.onPointer();
      if (e.button === 0) hooks.onDropTap();
    });
    window.addEventListener('pointerup', () => { this.mouse.down = false; });
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      hooks.onWheel(e.deltaY < 0 ? 0.09 : -0.09);
    }, { passive: false });
  }

  // Continuous control axes for the flight model, each -1..1.
  axes() {
    const k = this.keys;
    let roll = (k.has('arrowright') || k.has('d') ? 1 : 0) - (k.has('arrowleft') || k.has('a') ? 1 : 0);
    let pitch = (k.has('arrowup') || k.has('w') ? 1 : 0) - (k.has('arrowdown') || k.has('s') ? 1 : 0);
    if (roll === 0 && pitch === 0 && this.mouse.active) {
      roll = clampAxis((this.mouse.x - 0.5) * 2.6);
      pitch = clampAxis((0.5 - this.mouse.y) * 2.2);
      if (Math.abs(roll) < 0.08) roll = 0;
      if (Math.abs(pitch) < 0.08) pitch = 0;
    }
    const throttleDelta = (k.has('r') || k.has('shift') ? 1 : 0) - (k.has('f') || k.has('control') ? 1 : 0);
    return {
      roll, pitch, throttleDelta,
      scoopDrop: k.has(' ') || this.mouse.down,
    };
  }
}

function clampAxis(v) { return Math.max(-1, Math.min(1, v)); }
