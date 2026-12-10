import { Constants } from "@babylonjs/core/Engines/constants";
import { HighlightLayer } from "@babylonjs/core/Layers/highlightLayer";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";

// Warning yellow from the ADD palette. The room is steel blue and turquoise,
// so a turquoise glow disappeared into it.
const COLOR = Color3.FromHexString("#F2B705");
const PULSE_SECONDS = 2;
// Above 1: added on top, the halo fades out from its edge with the square
// of the blur, so it needs the extra brightness to be seen.
const MIN_STRENGTH = 3;
const MAX_STRENGTH = 6;
const FADE_SECONDS = 0.3;

type Group = { meshes: Mesh[]; color: Color3; fade: number };

// A soft pulsing halo around the objects the player needs for the next step.
// An object fades out while the player aims at it, so they see what they pick.
export class Glow {
  private readonly layer: HighlightLayer;
  private groups = new Map<string, Group>();
  private readonly glass: Mesh[] = [];
  private time = 0;

  constructor(scene: Scene) {
    // The halo is a fixed number of pixels wide, so a wide one covered small
    // objects seen from afar. Additive blending blurs with half this size.
    this.layer = new HighlightLayer("glow", scene, {
      mainTextureRatio: 0.5,
      blurTextureSizeRatio: 0.5,
      // Added on top of the image, so a fading (darker) color fades the halo.
      // The default blending draws it as an opaque color, and black at the end.
      alphaBlendingMode: Constants.ALPHA_ADD,
      // Keeps colors above 1.
      mainTextureType: Constants.TEXTURETYPE_HALF_FLOAT,
    });
    this.layer.blurHorizontalSize = 6;
    this.layer.blurVerticalSize = 6;
    // Only the halo around the object, which also saves a full-screen pass.
    this.layer.innerGlow = false;
  }

  // Glass is drawn after the objects behind it and would overwrite the
  // stencil mark that keeps the halo off them, so the halo filled them.
  // Glass that glows itself (the glass rod) must keep its mark.
  addGlass(mesh: AbstractMesh) {
    if (mesh instanceof Mesh) {
      this.glass.push(mesh);
    }
  }

  // One group per object, so each object fades on its own.
  set(groups: Map<string, Mesh[]>) {
    const kept = [...groups.values()].flat();
    for (const mesh of this.glass) {
      if (kept.includes(mesh)) {
        this.layer.removeExcludedMesh(mesh);
      } else {
        this.layer.addExcludedMesh(mesh);
      }
    }
    for (const group of this.groups.values()) {
      for (const mesh of group.meshes) {
        if (!kept.includes(mesh)) {
          this.layer.removeMesh(mesh);
        }
      }
    }
    const next = new Map<string, Group>();
    for (const [key, meshes] of groups) {
      // The layer keeps a reference to the color, so changing it later
      // changes the glow.
      const group = this.groups.get(key) ?? {
        meshes,
        color: new Color3(),
        fade: 1,
      };
      group.meshes = meshes;
      for (const mesh of meshes) {
        this.layer.addMesh(mesh, group.color);
      }
      next.set(key, group);
    }
    this.groups = next;
  }

  update(dt: number, aimed: string | null) {
    this.time += dt;
    const wave = (1 - Math.cos((this.time / PULSE_SECONDS) * 2 * Math.PI)) / 2;
    const strength = MIN_STRENGTH + (MAX_STRENGTH - MIN_STRENGTH) * wave;
    for (const [key, group] of this.groups) {
      const goal = key === aimed ? 0 : 1;
      const step = dt / FADE_SECONDS;
      group.fade += Math.max(-step, Math.min(step, goal - group.fade));
      COLOR.scaleToRef(strength * group.fade, group.color);
    }
  }
}
