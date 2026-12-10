import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { Tweens } from "./tweens";

// Held items are shrunk to at most this length (m), so a long cable fits the view.
const HELD_SIZE = 0.25;
// The longest side of an item points forward, up and a bit to the left.
const HOLD_DIRECTION = new Vector3(-0.3, 0.45, 1).normalize();
const PICKUP_SECONDS = 0.45;
const SWITCH_SECONDS = 0.2;
// Drawn after the room with its own depth, so a held item never sinks into a wall.
const HELD_RENDERING_GROUP = 1;

export type Motion = "rub" | "push";

interface Held {
  // Centered on the item, it carries the copy and is what the tweens move.
  pivot: TransformNode;
  restRotation: Quaternion;
  restScale: number;
}

// Copies of inventory items that the player holds in front of the camera.
// Only the selected one is visible.
export class HeldItems {
  // Keyed by the room's item names.
  private readonly items = new Map<string, Held>();
  // Between the hand and the items: moves when an item is used.
  private readonly holder: TransformNode;
  private shown: string | null = null;

  constructor(
    scene: Scene,
    hand: TransformNode,
    private readonly tweens: Tweens,
  ) {
    this.holder = new TransformNode("heldItems", scene);
    // Clear only the depth. The glow keeps its halo off the glowing objects
    // through the stencil, and clearing it filled them with the glow.
    scene.setRenderingAutoClearDepthStencil(
      HELD_RENDERING_GROUP,
      true,
      true,
      false,
    );
    this.holder.parent = hand;
  }

  // Copies the item lying in the room. The copy flies from there into the hand.
  take(key: string, original: TransformNode) {
    const copy = original.clone(`${original.name}_held`, original.parent);
    if (!copy) {
      return;
    }
    const meshes = copy.getChildMeshes(false);
    if (copy instanceof AbstractMesh) {
      meshes.push(copy);
    }
    for (const mesh of meshes) {
      mesh.isPickable = false;
      mesh.checkCollisions = false;
      mesh.renderingGroupId = HELD_RENDERING_GROUP;
    }

    // A pivot at the item's center with world axes, so the item can be turned
    // around its middle whatever origin the model gave it.
    const { min, max } = copy.getHierarchyBoundingVectors(true);
    const pivot = new TransformNode(`${original.name}_pivot`, copy.getScene());
    pivot.position = Vector3.Center(min, max);
    const rotation = Quaternion.Identity();
    pivot.rotationQuaternion = rotation;
    // setParent keeps the world position (parent = would not),
    // so the copy starts where the item lies.
    copy.setParent(pivot);
    pivot.setParent(this.holder);

    const size = max.subtract(min);
    const length = Math.max(size.x, size.y, size.z);
    const longest =
      length === size.x
        ? Vector3.Right()
        : length === size.y
          ? Vector3.Up()
          : Vector3.Forward();
    const restRotation = new Quaternion();
    Quaternion.FromUnitVectorsToRef(longest, HOLD_DIRECTION, restRotation);
    const held = {
      pivot,
      restRotation,
      restScale: Math.min(1, HELD_SIZE / length),
    };
    this.items.set(key, held);
    // The flight is the pickup animation, sync() must not add the switch one.
    this.show(key);

    const from = {
      position: pivot.position.clone(),
      rotation: rotation.clone(),
      scale: pivot.scaling.clone(),
    };
    const { restScale } = held;
    const restScaling = new Vector3(restScale, restScale, restScale);
    this.tweens.add(PICKUP_SECONDS, (t) => {
      Vector3.LerpToRef(from.position, Vector3.ZeroReadOnly, t, pivot.position);
      Quaternion.SlerpToRef(from.rotation, restRotation, t, rotation);
      Vector3.LerpToRef(from.scale, restScaling, t, pivot.scaling);
    });
  }

  // Matches the hand to the inventory: drops used items, shows the selected one.
  sync(inventory: readonly string[], selected: string | null) {
    for (const [key, held] of this.items) {
      if (!inventory.includes(key)) {
        this.items.delete(key);
        this.putAway(held, key === this.shown);
      }
    }
    if (selected === this.shown) {
      return;
    }
    this.show(selected);
    const shown = selected === null ? undefined : this.items.get(selected);
    if (!shown) {
      return;
    }
    // The new item comes up from below the view.
    const position = shown.pivot.position;
    this.tweens.add(SWITCH_SECONDS, (t) => {
      position.y = -0.25 * (1 - t);
    });
  }

  use(motion: Motion) {
    const position = this.holder.position;
    if (motion === "push") {
      // Toward the target and back.
      this.tweens.add(0.5, (t) => {
        position.z = 0.15 * Math.sin(Math.PI * t);
      });
      return;
    }
    // Three strokes left and right, as when rubbing a rod with a cloth.
    this.tweens.add(0.9, (t) => {
      position.x = 0.06 * Math.sin(6 * Math.PI * t);
    });
  }

  private show(selected: string | null) {
    this.shown = selected;
    for (const [key, held] of this.items) {
      held.pivot.setEnabled(key === selected);
    }
  }

  // A used item moves forward and shrinks away, as if placed in front of the player.
  private putAway(held: Held, visible: boolean) {
    if (!visible) {
      held.pivot.dispose();
      return;
    }
    const { pivot } = held;
    this.tweens.add(
      0.35,
      (t) => {
        pivot.position.z = 0.2 * t;
        pivot.scaling.setAll(held.restScale * (1 - t));
      },
      () => {
        pivot.dispose();
      },
    );
  }
}
