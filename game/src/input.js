// Keyboard and mouse controller with pitch-coordinate aiming, charge release, and tactical hotkeys.

import { WORLD } from './config.js';

export class InputController {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.keys = new Set();
    this.mouseX = WORLD.centerX + 120;
    this.mouseY = WORLD.centerY;
    this.mouseActive = false;
    this.mouseLastMoved = -10;
    this.leftDown = false;
    this.rightDown = false;
    this.pendingEvents = [];

    this.onKeyDown = this.handleKeyDown.bind(this);
    this.onKeyUp = this.handleKeyUp.bind(this);
    this.onMouseMove = this.handleMouseMove.bind(this);
    this.onMouseDown = this.handleMouseDown.bind(this);
    this.onMouseUp = this.handleMouseUp.bind(this);
    this.onContextMenu = (e) => e.preventDefault();
    this.onBlur = () => {
      this.keys.clear();
      this.leftDown = false;
      this.rightDown = false;
    };

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    canvas.addEventListener('mousemove', this.onMouseMove);
    canvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    canvas.addEventListener('contextmenu', this.onContextMenu);
  }

  screenToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.mouseX = ((clientX - rect.left) / rect.width) * WORLD.width;
    this.mouseY = ((clientY - rect.top) / rect.height) * WORLD.height;
    this.mouseActive = true;
    this.mouseLastMoved = performance.now() * 0.001;
  }

  handleMouseMove(event) {
    this.screenToWorld(event.clientX, event.clientY);
  }

  handleMouseDown(event) {
    if (this.callbacks.onUserInteract) this.callbacks.onUserInteract();
    this.screenToWorld(event.clientX, event.clientY);
    if (event.button === 0) {
      this.leftDown = true;
      this.pendingEvents.push({ type: 'chargeStart', action: 'shoot', source: 'mouseLeft' });
    } else if (event.button === 2) {
      this.rightDown = true;
      this.pendingEvents.push({ type: 'chargeStart', action: 'pass', source: 'mouseRight' });
    }
  }

  handleMouseUp(event) {
    if (event.button === 0 && this.leftDown) {
      this.leftDown = false;
      this.pendingEvents.push({ type: 'chargeRelease', action: 'shoot', source: 'mouseLeft' });
    } else if (event.button === 2 && this.rightDown) {
      this.rightDown = false;
      this.pendingEvents.push({ type: 'chargeRelease', action: 'pass', source: 'mouseRight' });
    }
  }

  handleKeyDown(event) {
    if (this.callbacks.onUserInteract) this.callbacks.onUserInteract();
    const code = event.code;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      event.preventDefault();
    }
    if (this.keys.has(code)) return;
    this.keys.add(code);

    if (code === 'Space' || code === 'KeyJ') {
      this.pendingEvents.push({ type: 'chargeStart', action: 'shoot', source: code });
    } else if (code === 'KeyE' || code === 'KeyK') {
      this.pendingEvents.push({ type: 'chargeStart', action: 'pass', source: code });
    } else if (code === 'KeyF' || code === 'KeyL') {
      this.pendingEvents.push({ type: 'chargeStart', action: 'through', source: code });
    } else if (code === 'KeyC') {
      this.pendingEvents.push({ type: 'chargeStart', action: 'lob', source: code });
    } else if (code === 'KeyQ' || code === 'Tab') {
      event.preventDefault();
      this.pendingEvents.push({ type: 'switchPlayer' });
    } else if (code === 'Digit1') {
      this.pendingEvents.push({ type: 'setTactic', tactic: 'balanced' });
    } else if (code === 'Digit2') {
      this.pendingEvents.push({ type: 'setTactic', tactic: 'highPress' });
    } else if (code === 'Digit3') {
      this.pendingEvents.push({ type: 'setTactic', tactic: 'counter' });
    } else if (code === 'KeyP' || code === 'Escape') {
      this.pendingEvents.push({ type: 'togglePause' });
    } else if (code === 'KeyM') {
      this.pendingEvents.push({ type: 'toggleMute' });
    } else if (code === 'Enter') {
      this.pendingEvents.push({ type: 'confirm' });
    }
  }

  handleKeyUp(event) {
    const code = event.code;
    this.keys.delete(code);

    if (code === 'Space' || code === 'KeyJ') {
      this.pendingEvents.push({ type: 'chargeRelease', action: 'shoot', source: code });
    } else if (code === 'KeyE' || code === 'KeyK') {
      this.pendingEvents.push({ type: 'chargeRelease', action: 'pass', source: code });
    } else if (code === 'KeyF' || code === 'KeyL') {
      this.pendingEvents.push({ type: 'chargeRelease', action: 'through', source: code });
    } else if (code === 'KeyC') {
      this.pendingEvents.push({ type: 'chargeRelease', action: 'lob', source: code });
    }
  }

  getMoveVector() {
    let dx = 0;
    let dy = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) dy -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) dy += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dx += 1;
    const mag = Math.hypot(dx, dy);
    if (mag > 0) {
      dx /= mag;
      dy /= mag;
    }
    return { x: dx, y: dy, mag };
  }

  isSprinting() {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  isPressingTeammate() {
    return this.keys.has('KeyF') || this.keys.has('KeyL');
  }

  getAimAngle(player) {
    const move = this.getMoveVector();
    const recentlyMovedMouse = this.mouseActive && (performance.now() * 0.001 - this.mouseLastMoved) < 8;
    if (recentlyMovedMouse) {
      const dx = this.mouseX - player.x;
      const dy = this.mouseY - player.y;
      if (Math.hypot(dx, dy) > 8) {
        return Math.atan2(dy, dx);
      }
    }
    if (move.mag > 0.1) {
      return Math.atan2(move.y, move.x);
    }
    return player.facing;
  }

  consumeEvents() {
    if (this.pendingEvents.length === 0) return [];
    const copy = this.pendingEvents;
    this.pendingEvents = [];
    return copy;
  }
}
