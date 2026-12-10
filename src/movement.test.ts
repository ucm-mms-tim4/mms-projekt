import { describe, expect, it } from "vitest";
import {
  accelerate,
  flyStep,
  headBob,
  jumpSpeed,
  moveAxes,
  walkStep,
  type MoveAxes,
} from "./movement";

function axes(forward: number, right: number, up = 0): MoveAxes {
  return { forward, right, up, fast: false };
}

describe("moveAxes", () => {
  it("maps WASD and arrows", () => {
    expect(moveAxes(new Set(["KeyW"]))).toEqual(axes(1, 0));
    expect(moveAxes(new Set(["ArrowDown", "KeyD"]))).toEqual(axes(-1, 1));
  });

  it("cancels opposite keys", () => {
    expect(moveAxes(new Set(["KeyA", "KeyD"]))).toEqual(axes(0, 0));
  });

  it("maps Q and E to down and up, Shift to fast", () => {
    expect(moveAxes(new Set(["KeyE", "ShiftLeft"]))).toEqual({
      ...axes(0, 0, 1),
      fast: true,
    });
    expect(moveAxes(new Set(["KeyQ"]))).toEqual(axes(0, 0, -1));
  });
});

describe("walkStep", () => {
  it("does not move without input", () => {
    expect(walkStep(axes(0, 0), 1, 2)).toEqual({ x: 0, z: 0 });
  });

  it("walks along +Z at yaw 0 and +X when strafing right", () => {
    const ahead = walkStep(axes(1, 0), 0, 2);
    expect(ahead.x).toBeCloseTo(0);
    expect(ahead.z).toBeCloseTo(2);

    const right = walkStep(axes(0, 1), 0, 2);
    expect(right.x).toBeCloseTo(2);
    expect(right.z).toBeCloseTo(0);
  });

  it("follows the yaw", () => {
    const step = walkStep(axes(1, 0), Math.PI / 2, 1);
    expect(step.x).toBeCloseTo(1);
    expect(step.z).toBeCloseTo(0);
  });

  it("is not faster diagonally", () => {
    const step = walkStep(axes(1, 1), 0.3, 1);
    expect(Math.hypot(step.x, step.z)).toBeCloseTo(1);
  });

  it("ignores up", () => {
    expect(walkStep(axes(0, 0, 1), 0, 1)).toEqual({ x: 0, z: 0 });
  });
});

describe("flyStep", () => {
  it("does not move without input", () => {
    expect(flyStep(axes(0, 0), 1, 0.5, 2)).toEqual({ x: 0, y: 0, z: 0 });
  });

  it("matches walking when looking straight ahead", () => {
    const fly = flyStep(axes(1, 1), 0.7, 0, 2);
    const walk = walkStep(axes(1, 1), 0.7, 2);
    expect(fly.x).toBeCloseTo(walk.x);
    expect(fly.y).toBeCloseTo(0);
    expect(fly.z).toBeCloseTo(walk.z);
  });

  it("goes down when looking down", () => {
    const step = flyStep(axes(1, 0), 0, Math.PI / 2, 1);
    expect(step.y).toBeCloseTo(-1);
    expect(step.z).toBeCloseTo(0);
  });

  it("goes straight up with E", () => {
    expect(flyStep(axes(0, 0, 1), 1, 0.5, 2)).toEqual({ x: 0, y: 2, z: 0 });
  });

  it("is not faster diagonally", () => {
    const step = flyStep(axes(1, 1), 0.3, 0.4, 1);
    expect(Math.hypot(step.x, step.y, step.z)).toBeCloseTo(1);
  });
});

describe("accelerate", () => {
  it("moves toward the target by at most the given change", () => {
    const velocity = accelerate({ x: 0, z: 0 }, { x: 3, z: 4 }, 1);
    expect(velocity.x).toBeCloseTo(0.6);
    expect(velocity.z).toBeCloseTo(0.8);
  });

  it("reaches the target when it is close enough", () => {
    expect(accelerate({ x: 1, z: 1 }, { x: 1.2, z: 1 }, 1)).toEqual({
      x: 1.2,
      z: 1,
    });
  });
});

describe("jumpSpeed", () => {
  it("is the speed that rises to the given height", () => {
    const speed = jumpSpeed(0.45, 9.81);
    // h = v² / (2g)
    expect((speed * speed) / (2 * 9.81)).toBeCloseTo(0.45);
  });
});

describe("headBob", () => {
  it("stays still when standing", () => {
    const bob = headBob(1.3, 0);
    expect(bob.side).toBeCloseTo(0);
    expect(bob.down).toBeCloseTo(0);
  });

  it("dips the head once per step", () => {
    expect(headBob(0, 1).down).toBeGreaterThan(0);
    expect(headBob(Math.PI / 2, 1).down).toBeCloseTo(0);
    expect(headBob(Math.PI, 1).down).toBeCloseTo(headBob(0, 1).down);
  });

  it("moves the head smoothly, without a sudden turn", () => {
    const h = 0.001;
    for (let phase = 0; phase < 2 * Math.PI; phase += 0.05) {
      const before = headBob(phase, 1).down - headBob(phase - h, 1).down;
      const after = headBob(phase + h, 1).down - headBob(phase, 1).down;
      expect(Math.abs(after - before)).toBeLessThan(1e-6);
    }
  });
});
