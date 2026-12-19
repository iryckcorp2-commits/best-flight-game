// Input: keyboard (arrows / WASD), mouse steer and touch drag all feed the
// same two axes plus throttle, so the flight model never cares which device
// the pilot is using. One-shot keys (pause, camera, restart...) are queued
// as actions the main loop drains each frame.

export function createInput(canvas) {
  const keys = new Set();
  const actions = [];
  const pointer = { active: false, x: 0, y: 0, id: null };

  const ACTION_KEYS = {
    Enter: 'confirm',
    Space: 'confirm',
    KeyP: 'pause',
    Escape: 'pause',
    KeyC: 'camera',
    KeyM: 'mute',
    KeyR: 'restart',
    KeyH: 'help',
  };

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!e.repeat && ACTION_KEYS[e.code]) actions.push(ACTION_KEYS[e.code]);
    keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  const setPointer = (e) => {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;   // -1 left .. 1 right
    pointer.y = ((e.clientY - rect.top) / rect.height) * 2 - 1;  // -1 top .. 1 bottom
  };
  canvas.addEventListener('pointerdown', (e) => {
    pointer.active = true;
    pointer.id = e.pointerId;
    setPointer(e);
    canvas.setPointerCapture?.(e.pointerId);
    actions.push('confirm');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (pointer.active && e.pointerId === pointer.id) setPointer(e);
    else if (e.pointerType === 'mouse') { setPointer(e); pointer.active = true; }
  });
  const release = (e) => {
    if (e.pointerId === pointer.id) { pointer.active = false; pointer.id = null; }
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  return {
    /** Stick axes in [-1, 1]: roll right is +, pitch up (climb) is +. */
    axes() {
      let roll = 0;
      let pitch = 0;
      if (keys.has('ArrowLeft') || keys.has('KeyA')) roll -= 1;
      if (keys.has('ArrowRight') || keys.has('KeyD')) roll += 1;
      if (keys.has('ArrowUp') || keys.has('KeyW')) pitch += 1;
      if (keys.has('ArrowDown') || keys.has('KeyS')) pitch -= 1;
      if (roll === 0 && pitch === 0 && pointer.active) {
        // Mouse / touch: steer toward the pointer, with a gentle dead zone.
        const dead = 0.08;
        roll = Math.abs(pointer.x) < dead ? 0 : pointer.x;
        pitch = Math.abs(pointer.y) < dead ? 0 : -pointer.y;
      }
      return { roll, pitch };
    },
    /** Throttle change per second: Shift / E up, Ctrl / Q down, 0 to hold. */
    throttleDelta() {
      let d = 0;
      if (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyE')) d += 0.55;
      if (keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('KeyQ')) d -= 0.55;
      return d;
    },
    brake() {
      return keys.has('KeyB');
    },
    /** Drain queued one-shot actions ('confirm', 'pause', 'camera', ...). */
    drainActions() {
      return actions.splice(0, actions.length);
    },
  };
}
