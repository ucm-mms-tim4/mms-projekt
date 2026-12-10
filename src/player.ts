import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Ray } from "@babylonjs/core/Culling/ray";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import "@babylonjs/core/Collisions/collisionCoordinator";
import {
  accelerate,
  approach,
  flyStep,
  headBob,
  jumpSpeed,
  walkStep,
  type MoveAxes,
  type Velocity,
} from "./movement";

const EYE_HEIGHT = 1.6;
const WALK_SPEED = 2.5; // m/s
const SPRINT_SPEED = 4.2; // m/s
// How fast the speed changes, in m/s per second. In the air the player
// can steer only a little.
const GROUND_ACCELERATION = 20;
const AIR_ACCELERATION = 4;
const GRAVITY = 9.81; // m/s²
const JUMP_HEIGHT = 0.45; // m
export const MOUSE_SENSITIVITY = 0.002; // radians per pixel
const MAX_PITCH = 1.4; // about 80 degrees up or down
const FLY_SPEED = 4; // m/s, noclip only
const FLY_FAST = 3; // speed multiplier with Shift

// The collider floats this high above the feet, so cables and low clutter
// do not block it. A ray down from the body finds the ground, so the player
// steps onto anything up to this height. The cryo pod floor (0.43 m) takes
// two steps: its base at 0.23 m, then the floor.
const STEP_HEIGHT = 0.3;
const BODY_TOP = 1.8;
const BODY_RADIUS = 0.3;
// The ground may sit this far below the feet and still count as standing on it.
const GROUND_SNAP = 0.05;

const STEP_LENGTH = 1; // m, sets the head bob rhythm
// Bob strength: 1 at walking speed, stronger when sprinting, up to this.
const MAX_BOB = 1.4;
const BOB_FADE_RATE = 10; // per second, see approach()
const FOV = 0.8; // Babylon's default, in radians
const SPRINT_FOV = 0.88;
const FOV_RATE = 6;
// The camera dips 3 cm per m/s of landing speed, up to MAX_LANDING_DIP.
const LANDING_DIP_PER_SPEED = 0.03; // s
const MAX_LANDING_DIP = 0.12; // m
const EYE_RETURN_RATE = 10;
// Where the held item sits, relative to the camera: right, down, ahead.
const HAND_POSITION = new Vector3(0.24, -0.2, 0.62);
// The hand moves half as much as the head bobs, so the item swings a little.
const HAND_BOB_SHARE = 0.5;

export class Player {
  // Held items hang on this node, which moves with the camera.
  readonly hand: TransformNode;
  private readonly body: Mesh;
  private readonly camera: FreeCamera;
  private readonly scene: Scene;
  private yaw: number;
  private pitch = 0;
  private flying = false;
  private velocity: Velocity = { x: 0, z: 0 };
  private verticalSpeed = 0;
  private grounded = false;
  private bobPhase = 0;
  private bobAmount = 0;
  // Set after landing or a step up or down, then eases back to 0.
  private eyeOffset = 0;

  constructor(scene: Scene, start: Vector3, yaw: number) {
    this.scene = scene;
    this.yaw = yaw;

    // An empty mesh: invisible, it only carries the collision ellipsoid.
    this.body = new Mesh("player", scene);
    this.body.position.copyFrom(start);
    const halfHeight = (BODY_TOP - STEP_HEIGHT) / 2;
    this.body.ellipsoid = new Vector3(BODY_RADIUS, halfHeight, BODY_RADIUS);
    this.body.ellipsoidOffset = new Vector3(0, STEP_HEIGHT + halfHeight, 0);

    this.camera = new FreeCamera(
      "playerCamera",
      new Vector3(0, EYE_HEIGHT, 0),
      scene,
    );
    this.camera.parent = this.body;
    // Babylon's default near plane is 1 m, which cuts through walls up close.
    this.camera.minZ = 0.05;
    this.camera.fov = FOV;

    this.hand = new TransformNode("hand", scene);
    this.hand.parent = this.camera;
    this.hand.position.copyFrom(HAND_POSITION);
    this.applyRotation();
  }

  get position(): Vector3 {
    return this.body.position;
  }

  get facing(): number {
    return this.yaw;
  }

  get onGround(): boolean {
    return this.grounded;
  }

  // Noclip: fly anywhere, no collisions, no gravity.
  get noclip(): boolean {
    return this.flying;
  }

  set noclip(on: boolean) {
    // Dev tools set this on every key press, which must not stop a jump.
    if (on === this.flying) {
      return;
    }
    this.flying = on;
    // Turned off, the player falls to whatever is below.
    this.stop();
  }

  teleport(position: Vector3, yaw: number) {
    this.body.position.copyFrom(position);
    this.yaw = yaw;
    this.pitch = 0;
    this.stop();
    this.applyRotation();
  }

  update(
    axes: MoveAxes,
    look: { x: number; y: number },
    dt: number,
    jump = false,
  ) {
    this.yaw += look.x * MOUSE_SENSITIVITY;
    this.pitch += look.y * MOUSE_SENSITIVITY;
    this.pitch = Math.min(MAX_PITCH, Math.max(-MAX_PITCH, this.pitch));
    this.applyRotation();

    if (this.flying) {
      const speed = FLY_SPEED * (axes.fast ? FLY_FAST : 1);
      const fly = flyStep(axes, this.yaw, this.pitch, speed * dt);
      this.body.position.addInPlaceFromFloats(fly.x, fly.y, fly.z);
      this.updateView(dt, false);
      return;
    }

    const sprinting = axes.fast && (axes.forward !== 0 || axes.right !== 0);
    const target = walkStep(
      axes,
      this.yaw,
      sprinting ? SPRINT_SPEED : WALK_SPEED,
    );
    const acceleration = this.grounded ? GROUND_ACCELERATION : AIR_ACCELERATION;
    this.velocity = accelerate(this.velocity, target, acceleration * dt);

    if (jump && this.grounded) {
      this.verticalSpeed = jumpSpeed(JUMP_HEIGHT, GRAVITY);
      this.grounded = false;
    }
    const speedBefore = this.verticalSpeed;
    if (!this.grounded) {
      this.verticalSpeed -= GRAVITY * dt;
    }
    // The average speed over the frame gives the exact height under constant
    // gravity, so the jump height does not depend on the frame rate.
    const dy = ((speedBefore + this.verticalSpeed) / 2) * dt;

    this.moveHorizontally(dt);
    if (dy > 0) {
      this.rise(dy);
    } else {
      this.fall(dy);
    }
    this.updateView(dt, sprinting);
  }

  private stop() {
    this.velocity = { x: 0, z: 0 };
    this.verticalSpeed = 0;
    this.grounded = false;
    this.eyeOffset = 0;
  }

  private moveHorizontally(dt: number) {
    if (this.velocity.x === 0 && this.velocity.z === 0) {
      return;
    }
    const y = this.body.position.y;
    this.moveWithCollisions(this.velocity.x * dt, 0, this.velocity.z * dt);
    // Sliding along slanted surfaces can push the collider up or down.
    // Height is the job of rise() and fall().
    this.body.position.y = y;
  }

  // Going up, the head can hit a ceiling (the inside of the cryo pod).
  private rise(dy: number) {
    const y = this.body.position.y;
    this.moveWithCollisions(0, dy, 0);
    // Moved less than half the way: the head hit something.
    if (this.body.position.y - y < dy / 2) {
      this.verticalSpeed = 0;
    }
  }

  // The ray under the body center finds the ground, the collider stops on
  // anything higher beside it (a landing next to a debris pile).
  private fall(dy: number) {
    const feet = this.body.position.y;
    // Standing, check a little below the feet to notice walking off a ledge.
    const next = feet + (this.grounded ? -GROUND_SNAP : dy);
    // From step height down to below where the feet end up this frame,
    // so a fast fall cannot pass through the floor.
    const top = feet + STEP_HEIGHT;
    const ground = this.groundBelow(top, top - next + GROUND_SNAP);
    const target = ground === null ? next : Math.max(next, ground);
    this.moveWithCollisions(0, target - feet, 0);
    const moved = this.body.position.y - feet;

    const onGround = ground !== null && this.body.position.y >= ground - 0.001;
    const blocked = moved > target - feet + 0.001;
    if (!onGround && !blocked) {
      this.grounded = false;
      return;
    }
    if (!this.grounded) {
      this.eyeOffset -= Math.min(
        -this.verticalSpeed * LANDING_DIP_PER_SPEED,
        MAX_LANDING_DIP,
      );
    }
    // Walking over a bump or a step moves the body at once, the camera
    // follows smoothly. Uneven floor would jerk the view otherwise.
    if (this.grounded || moved > 0) {
      this.eyeOffset -= moved;
    }
    this.verticalSpeed = 0;
    this.grounded = true;
  }

  private moveWithCollisions(x: number, y: number, z: number) {
    if (x === 0 && y === 0 && z === 0) {
      return;
    }
    // Babylon refreshes the world matrix only once per rendered frame.
    // Without this, collisions start from a stale position (and never work in tests).
    this.body.computeWorldMatrix(true);
    this.body.moveWithCollisions(new Vector3(x, y, z));
  }

  // Height of the highest solid surface under the body center, or null.
  private groundBelow(fromY: number, length: number): number | null {
    const { x, z } = this.body.position;
    const ray = new Ray(new Vector3(x, fromY, z), Vector3.Down(), length);
    const hit = this.scene.pickWithRay(
      ray,
      (mesh) => mesh.checkCollisions && mesh.isEnabled() && mesh !== this.body,
    );
    return hit?.pickedPoint ? hit.pickedPoint.y : null;
  }

  private updateView(dt: number, sprinting: boolean) {
    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    const walking = this.grounded && !this.flying;
    const bobTarget = walking ? Math.min(speed / WALK_SPEED, MAX_BOB) : 0;
    this.bobAmount = approach(this.bobAmount, bobTarget, BOB_FADE_RATE, dt);
    this.bobPhase += ((speed * dt) / STEP_LENGTH) * Math.PI;
    const bob = headBob(this.bobPhase, this.bobAmount);

    this.eyeOffset = approach(this.eyeOffset, 0, EYE_RETURN_RATE, dt);
    // The body does not turn, only the camera, so the side sway follows the yaw.
    this.camera.position.set(
      Math.cos(this.yaw) * bob.side,
      EYE_HEIGHT + this.eyeOffset - bob.down,
      -Math.sin(this.yaw) * bob.side,
    );

    const fov = sprinting && speed > WALK_SPEED ? SPRINT_FOV : FOV;
    this.camera.fov = approach(this.camera.fov, fov, FOV_RATE, dt);

    // The held item moves a little against the head, so it swings with the steps.
    this.hand.position.set(
      HAND_POSITION.x + bob.side * HAND_BOB_SHARE,
      HAND_POSITION.y + bob.down * HAND_BOB_SHARE,
      HAND_POSITION.z,
    );
  }

  private applyRotation() {
    this.camera.rotation.set(this.pitch, this.yaw, 0);
  }
}
