export interface MoveAxes {
  forward: number;
  right: number;
  // Up only matters in noclip (dev tools).
  up: number;
  // Sprint when walking, fast flight in noclip.
  fast: boolean;
}

const KEYS_FORWARD = ["KeyW", "ArrowUp"];
const KEYS_BACK = ["KeyS", "ArrowDown"];
const KEYS_LEFT = ["KeyA", "ArrowLeft"];
const KEYS_RIGHT = ["KeyD", "ArrowRight"];
const KEYS_UP = ["KeyE"];
const KEYS_DOWN = ["KeyQ"];
const KEYS_FAST = ["ShiftLeft", "ShiftRight"];

// KeyboardEvent.code is the physical key, so Shift, Caps Lock and the keyboard layout do not matter.
export function moveAxes(pressed: ReadonlySet<string>): MoveAxes {
  const held = (codes: string[]) => codes.some((code) => pressed.has(code));
  return {
    forward: Number(held(KEYS_FORWARD)) - Number(held(KEYS_BACK)),
    right: Number(held(KEYS_RIGHT)) - Number(held(KEYS_LEFT)),
    up: Number(held(KEYS_UP)) - Number(held(KEYS_DOWN)),
    fast: held(KEYS_FAST),
  };
}

// Horizontal step for a camera turned by yaw around the Y axis.
// Babylon is left-handed: yaw 0 looks along +Z and right is +X.
export function walkStep(axes: MoveAxes, yaw: number, distance: number) {
  const length = Math.hypot(axes.forward, axes.right);
  if (length === 0) {
    return { x: 0, z: 0 };
  }
  // Normalized so walking diagonally is not faster.
  const forward = (axes.forward / length) * distance;
  const right = (axes.right / length) * distance;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  return {
    x: forward * sin + right * cos,
    z: forward * cos - right * sin,
  };
}

// Noclip step: forward follows where the camera looks, including pitch.
// Positive pitch looks down, so flying forward then goes down.
export function flyStep(
  axes: MoveAxes,
  yaw: number,
  pitch: number,
  distance: number,
) {
  const length = Math.hypot(axes.forward, axes.right, axes.up);
  if (length === 0) {
    return { x: 0, y: 0, z: 0 };
  }
  const forward = (axes.forward / length) * distance;
  const right = (axes.right / length) * distance;
  const up = (axes.up / length) * distance;
  const level = forward * Math.cos(pitch);
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  return {
    x: level * sin + right * cos,
    y: up - forward * Math.sin(pitch),
    z: level * cos - right * sin,
  };
}

export interface Velocity {
  x: number;
  z: number;
}

// Moves the velocity toward the target by at most maxChange,
// so walking starts and stops over a moment instead of instantly.
export function accelerate(
  velocity: Velocity,
  target: Velocity,
  maxChange: number,
): Velocity {
  const dx = target.x - velocity.x;
  const dz = target.z - velocity.z;
  const length = Math.hypot(dx, dz);
  if (length <= maxChange) {
    return { x: target.x, z: target.z };
  }
  const scale = maxChange / length;
  return { x: velocity.x + dx * scale, z: velocity.z + dz * scale };
}

// Eases a value toward a target: a higher rate gets there sooner.
// Used for camera effects, so they fade instead of snapping.
export function approach(
  current: number,
  target: number,
  rate: number,
  dt: number,
) {
  return current + (target - current) * Math.min(1, rate * dt);
}

// Starting speed that reaches the given height: v = sqrt(2 * g * h).
export function jumpSpeed(height: number, gravity: number) {
  return Math.sqrt(2 * gravity * height);
}

const BOB_SIDE = 0.02; // m
const BOB_DOWN = 0.03; // m

// Camera offset while walking. The phase grows by pi per step: the head
// dips once per step and sways to one side and back over two steps.
// It is lowest between steps and highest over each foot, where the sway
// peaks. cos² has no sharp corner, so the head never jerks up or down.
// Amount 0 is standing still, 1 is walking, more is sprinting.
export function headBob(phase: number, amount: number) {
  return {
    side: Math.sin(phase) * BOB_SIDE * amount,
    down: Math.cos(phase) ** 2 * BOB_DOWN * amount,
  };
}
