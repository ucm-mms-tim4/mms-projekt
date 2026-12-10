import { moveAxes } from "./movement";

const SCROLL_STEP_PIXELS = 30;

export class Input {
  private readonly pressed = new Set<string>();
  // Keys pressed since the game last asked, for one-shot actions like jumping.
  private readonly tapped = new Set<string>();
  private clicked = false;
  private scrollSteps = 0;
  private scrollPixels = 0;
  private lookX = 0;
  private lookY = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    window.addEventListener("keydown", (event) => {
      this.pressed.add(event.code);
      if (!event.repeat) {
        this.tapped.add(event.code);
      }
    });
    window.addEventListener("keyup", (event) => {
      this.pressed.delete(event.code);
    });
    // Keyup never arrives if the window loses focus while a key is held.
    window.addEventListener("blur", () => {
      this.clear();
    });
    document.addEventListener("mousemove", (event) => {
      if (this.isPointerLocked()) {
        this.lookX += event.movementX;
        this.lookY += event.movementY;
      }
    });
    document.addEventListener("wheel", (event) => {
      if (this.isPointerLocked()) {
        this.addScroll(event);
      }
    });
    // Without the pointer locked, the click only locks it (see Game).
    document.addEventListener("mousedown", (event) => {
      if (event.button === 0 && this.isPointerLocked()) {
        this.clicked = true;
      }
    });
  }

  isPointerLocked() {
    return document.pointerLockElement === this.canvas;
  }

  lockPointer() {
    // Fails when called too soon after the player pressed Esc. Clicking the canvas tries again.
    // Firefox may return undefined instead of a Promise, hence Promise.resolve.
    Promise.resolve(this.canvas.requestPointerLock()).catch(() => undefined);
  }

  unlockPointer() {
    if (this.isPointerLocked()) {
      document.exitPointerLock();
    }
  }

  moveAxes() {
    return moveAxes(this.pressed);
  }

  // Mouse movement in pixels since the last call.
  takeLook() {
    const look = { x: this.lookX, y: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return look;
  }

  // True once per left click.
  takeClick() {
    const clicked = this.clicked;
    this.clicked = false;
    return clicked;
  }

  // Mouse wheel steps since the last call, positive when scrolled down.
  takeScroll() {
    const steps = this.scrollSteps;
    this.scrollSteps = 0;
    return steps;
  }

  // A mouse wheel notch is one step, whatever distance the browser reports
  // for it (Chrome 100 px, Firefox often less, or lines or pages). Touchpads
  // send many small deltas, which add up to a step.
  private addScroll(event: WheelEvent) {
    // With Shift (sprint) held, Windows browsers turn the wheel sideways.
    const delta =
      event.shiftKey && event.deltaY === 0 ? event.deltaX : event.deltaY;
    this.scrollPixels +=
      event.deltaMode === WheelEvent.DOM_DELTA_PIXEL
        ? delta
        : Math.sign(delta) * SCROLL_STEP_PIXELS;
    if (Math.abs(this.scrollPixels) >= SCROLL_STEP_PIXELS) {
      this.scrollSteps += Math.sign(this.scrollPixels);
      this.scrollPixels = 0;
    }
  }

  // True once per key press.
  takeTap(code: string) {
    return this.tapped.delete(code);
  }

  clear() {
    this.pressed.clear();
    this.tapped.clear();
    this.clicked = false;
    this.scrollSteps = 0;
    this.scrollPixels = 0;
    this.lookX = 0;
    this.lookY = 0;
  }
}
