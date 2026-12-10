interface Tween {
  seconds: number;
  elapsed: number;
  update: (t: number) => void;
  done?: () => void;
}

// Simple timed animations. They advance only when the game calls update,
// so they stop while paused and tests can drive them without rendering.
export class Tweens {
  private active: Tween[] = [];

  // update gets t from 0 to 1, eased in and out.
  add(seconds: number, update: (t: number) => void, done?: () => void) {
    this.active.push({ seconds, elapsed: 0, update, done });
  }

  wait(seconds: number, done: () => void) {
    this.add(seconds, () => undefined, done);
  }

  update(dt: number) {
    // Copied, because a done callback may add new tweens.
    for (const tween of [...this.active]) {
      tween.elapsed += dt;
      const t = Math.min(tween.elapsed / tween.seconds, 1);
      tween.update(t * t * (3 - 2 * t));
      if (t === 1) {
        this.active = this.active.filter((other) => other !== tween);
        tween.done?.();
      }
    }
  }
}
