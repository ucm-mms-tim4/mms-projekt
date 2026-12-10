/// <reference types="node" />
import { readFileSync } from "node:fs";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { registerBuiltInLoaders } from "@babylonjs/loaders/dynamic";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { RoomHud } from "../hud";
import { MOUSE_SENSITIVITY } from "../player";
import { TASK_COUNT } from "./room1Logic";
import { loadRoom1, TARGETS, type Room1 } from "./room1";

const room = readFileSync("src/assets/models/room1-cryochamber-optimized.glb");
const labBot = readFileSync("src/assets/models/lab-bot-idle-optimized.glb");
const STEP = 1 / 60;
const noLook = { x: 0, y: 0 };
const still = { forward: 0, right: 0, up: 0, fast: false };
const ahead = { ...still, forward: 1 };

let engine: NullEngine;

beforeAll(() => {
  registerBuiltInLoaders();
});

afterEach(() => {
  engine.dispose();
});

// Remembers what the room last showed.
function stubHud() {
  const shown = { prompt: null as string | null, inventory: [] as string[] };
  const hud: RoomHud = {
    setObjective: () => undefined,
    setPrompt: (name) => (shown.prompt = name),
    setInventory: (names) => (shown.inventory = names),
    showMessages: () => undefined,
    flash: () => undefined,
  };
  return { hud, shown };
}

async function load(hud = stubHud().hud) {
  engine = new NullEngine();
  return loadRoom1(engine, hud, {
    room: new Uint8Array(room),
    labBot: new Uint8Array(labBot),
  });
}

function walk(room: Room1, seconds: number) {
  for (let t = 0; t < seconds && !room.reachedExit(); t += STEP) {
    room.player.update(ahead, noLook, STEP);
  }
}

describe("room 1", () => {
  it("has every node the game clicks on", async () => {
    const room = await load();
    for (const name of Object.keys(TARGETS)) {
      const node =
        room.scene.getTransformNodeByName(name) ??
        room.scene.getMeshByName(name);
      expect(node, name).not.toBeNull();
    }
  });

  it("keeps the hatch closed until the tasks are done", async () => {
    const room = await load();
    walk(room, 10);
    expect(room.reachedExit()).toBe(false);
    // The closed hatch door stops the player before the frame.
    expect(room.player.position.x).toBeGreaterThan(-5);
  });

  it("lets the player through the hatch once all tasks are solved", async () => {
    const room = await load();
    for (let task = 0; task < TASK_COUNT; task++) {
      room.solveTask();
    }
    // The hatch starts to swing after a short wait, so it takes two updates.
    // Rendering then refreshes the world matrices that collisions use.
    room.update(10, false, false);
    room.update(10, false, false);
    room.scene.render();

    walk(room, 10);
    expect(room.reachedExit()).toBe(true);
  });

  it("lets the player take the glass rod through the box glass", async () => {
    const { hud, shown } = stubHud();
    const room = await load(hud);
    // In front of the decontamination box, eyes level with the rod tops.
    room.player.teleport(new Vector3(1.23, 0, -2.5), Math.PI);
    room.scene.render();

    room.update(0, false, false);
    expect(shown.prompt).toBe("sklenená tyč");
    room.update(0, true, false);
    expect(shown.inventory).toEqual(["sklenená tyč"]);
  });

  it("keeps the player inside the walls", async () => {
    const room = await load();
    const turn = { x: Math.PI / 4 / MOUSE_SENSITIVITY, y: 0 };

    for (let heading = 0; heading < 8; heading++) {
      room.player.update(still, turn, STEP);
      for (let t = 0; t < 6; t += STEP) {
        room.player.update(ahead, noLook, STEP);
      }
      // Inner walls are at x = ±5 and z = ±4.
      expect(Math.abs(room.player.position.x)).toBeLessThan(5);
      expect(Math.abs(room.player.position.z)).toBeLessThan(4);
    }
  });

  it("lets noclip fly through the walls and land on the floor when turned off", async () => {
    const room = await load();
    room.player.noclip = true;

    // Start faces the hatch wall at x = -5. Rise a bit, then fly through it.
    room.player.update({ ...still, up: 1 }, noLook, 0.5);
    for (let t = 0; t < 5; t += STEP) {
      room.player.update(ahead, noLook, STEP);
    }
    expect(room.player.position.x).toBeLessThan(-5);
    expect(room.player.position.y).toBeGreaterThan(0);

    room.player.noclip = false;
    expect(room.player.position.y).toBe(0);
  });
});
