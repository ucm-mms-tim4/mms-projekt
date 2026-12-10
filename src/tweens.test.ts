import { describe, expect, it } from "vitest";
import { Tweens } from "./tweens";

describe("tweens", () => {
  it("goes from 0 to 1 and then calls done once", () => {
    const tweens = new Tweens();
    const values: number[] = [];
    let doneCalls = 0;
    tweens.add(
      1,
      (t) => values.push(t),
      () => doneCalls++,
    );

    tweens.update(0.5);
    tweens.update(0.6);
    tweens.update(0.5);

    expect(values).toEqual([0.5, 1]);
    expect(doneCalls).toBe(1);
  });

  it("starts a tween added by done on a later update", () => {
    const tweens = new Tweens();
    let second = 0;
    tweens.wait(0.1, () => {
      tweens.add(1, (t) => (second = t));
    });

    tweens.update(0.2);
    expect(second).toBe(0);
    tweens.update(1);
    expect(second).toBe(1);
  });
});
