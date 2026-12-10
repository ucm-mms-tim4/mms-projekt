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
// Thousands of collision steps take ~3 s here and about twice that on CI.
const LONG_SIMULATION = 30_000;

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
    setReference: () => undefined,
    panelShown: () => false,
    setPrompt: (name) => (shown.prompt = name),
    setInventory: (slots) => (shown.inventory = slots.map((slot) => slot.name)),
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

function wait(room: Room1, seconds: number) {
  for (let t = 0; t < seconds; t += STEP) {
    room.player.update(still, noLook, STEP);
  }
}

const POD_FLOOR = 0.43;
const FLOOR = 0;

// Where the glyph of each digit sits on a code wheel, in the wheel's own
// YZ plane (read from the model): 0 at 160.5 degrees, then 36 degrees less per digit.
function digitDirection(digit: number) {
  const angle = ((160.5 - 36 * digit) * Math.PI) / 180;
  return new Vector3(0, Math.sin(angle), Math.cos(angle));
}

// The digits the player reads on the code wheels, left to right. The player
// stands in the room facing the cabinet (+z), so +x is to the right.
function shownCode(room: Room1) {
  const wheels = [1, 2, 3, 4]
    .map((n) => room.scene.getTransformNodeByName(`INT_Skrinka_Kod_${n}`))
    .filter((node) => node !== null)
    .map((node) => node.computeWorldMatrix(true))
    .sort((a, b) => a.getTranslation().x - b.getTranslation().x);
  return wheels.map((world) => {
    const facing = (digit: number) =>
      -Vector3.TransformNormal(digitDirection(digit), world).normalize().z;
    return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].reduce((best, digit) =>
      facing(digit) > facing(best) ? digit : best,
    );
  });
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

  it("starts with the player standing in the cryo pod", async () => {
    const room = await load();
    wait(room, 0.5);
    expect(room.player.onGround).toBe(true);
    expect(room.player.position.y).toBeCloseTo(POD_FLOOR, 1);
  });

  it("lets the player step back up into the pod", async () => {
    const room = await load();
    room.player.teleport(new Vector3(2, FLOOR, 0), Math.PI / 2);
    walk(room, 3);
    expect(room.player.position.x).toBeGreaterThan(3.6);
    expect(room.player.position.y).toBeCloseTo(POD_FLOOR, 1);
  });

  it("jumps about 0.45 m and lands again", async () => {
    const room = await load();
    room.player.teleport(new Vector3(0, FLOOR, 0), 0);
    wait(room, 0.2);
    room.player.update(still, noLook, STEP, true);
    let top = 0;
    for (let t = 0; t < 1.5; t += STEP) {
      room.player.update(still, noLook, STEP);
      top = Math.max(top, room.player.position.y);
    }
    expect(top - FLOOR).toBeGreaterThan(0.4);
    expect(top - FLOOR).toBeLessThan(0.5);
    expect(room.player.onGround).toBe(true);
    expect(room.player.position.y).toBeCloseTo(FLOOR, 2);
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
    room.update(10, false, 0);
    room.update(10, false, 0);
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

    room.update(0, false, 0);
    expect(shown.prompt).toBe("sklenená tyč");
    room.update(0, true, 0);
    expect(shown.inventory).toEqual(["sklenená tyč"]);
    // A copy goes to the hand, drawn over the room so it never sinks into a wall.
    const held = room.scene.getTransformNodeByName("INT_SklenenaTyc_held");
    const parts = held?.getChildMeshes() ?? [];
    expect(parts.length).toBeGreaterThan(0);
    for (const part of parts) {
      expect(part.isEnabled()).toBe(true);
      expect(part.renderingGroupId).toBe(1);
    }
    expect(
      room.scene.getTransformNodeByName("INT_SklenenaTyc")?.isEnabled(),
    ).toBe(false);
  });

  it("holds only the selected item and puts used ones away", async () => {
    const room = await load();
    const heldRod = (node: string) =>
      room.scene.getTransformNodeByName(`${node}_pivot`);

    room.solveTask(); // takes both rods, the plastic one is selected last
    room.update(1, false, 0);
    expect(heldRod("INT_PlastovaTyc")?.isEnabled()).toBe(true);
    expect(heldRod("INT_SklenenaTyc")?.isEnabled()).toBe(false);

    room.update(1, false, 1); // mouse wheel
    expect(heldRod("INT_PlastovaTyc")?.isEnabled()).toBe(false);
    expect(heldRod("INT_SklenenaTyc")?.isEnabled()).toBe(true);

    room.solveTask(); // both balls in their wells, the rods leave the inventory
    room.update(1, false, 0);
    expect(heldRod("INT_PlastovaTyc")).toBeNull();
    expect(heldRod("INT_SklenenaTyc")).toBeNull();
  });

  it("turns the code wheels so the code faces the player", async () => {
    const room = await load();
    expect(shownCode(room)).toEqual([0, 0, 0, 0]);
    for (let task = 0; task < TASK_COUNT; task++) {
      room.solveTask();
    }
    room.update(5, false, 0);
    // The right code swings the cabinet door open, with the wheels on it.
    room.scene
      .getTransformNodeByName("INT_Skrinka_Dvierka")
      ?.rotationQuaternion?.copyFromFloats(0, 0, 0, 1);
    expect(shownCode(room)).toEqual([1, 8, 7, 9]);
  });

  it(
    "keeps the player inside the walls",
    async () => {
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
    },
    LONG_SIMULATION,
  );

  it("does not trap the player who jumps into the debris pile", async () => {
    const room = await load();
    // This jump used to land the body center on the floor with the
    // collider inside the debris beside it.
    room.player.teleport(new Vector3(2.3, FLOOR, 3.6), 1.27);
    wait(room, 0.3);
    for (let t = 0; t < 1.5; t += STEP) {
      room.player.update(ahead, noLook, STEP, Math.abs(t - 0.3) < STEP / 2);
    }
    const landed = room.player.position.clone();
    let farthest = 0;
    for (let heading = 0; heading < 8; heading++) {
      room.player.teleport(landed, (heading * Math.PI) / 4);
      walk(room, 0.5);
      farthest = Math.max(
        farthest,
        Vector3.Distance(landed, room.player.position),
      );
    }
    expect(farthest).toBeGreaterThan(0.5);
  });

  it(
    "never traps the player when jumping around the room",
    async () => {
      const room = await load();
      // Fixed seed, so the run is the same every time.
      let seed = 7;
      const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      let stuckSegments = 0;
      for (let segment = 0; segment < 120; segment++) {
        const turn = { x: (random() * 2 * Math.PI) / MOUSE_SENSITIVITY, y: 0 };
        room.player.update(still, turn, STEP);
        const start = room.player.position.clone();
        for (let t = 0; t < 0.8; t += STEP) {
          room.player.update(ahead, noLook, STEP, random() < 0.1);
        }
        const moved = Vector3.Distance(start, room.player.position);
        // Walking into a wall is fine once, but not in every direction in a row.
        stuckSegments = moved < 0.05 ? stuckSegments + 1 : 0;
        expect(stuckSegments).toBeLessThan(4);
        expect(Math.abs(room.player.position.x)).toBeLessThan(5);
        expect(Math.abs(room.player.position.z)).toBeLessThan(4);
      }
    },
    LONG_SIMULATION,
  );

  it("lets noclip fly through the walls", async () => {
    const room = await load();
    room.player.noclip = true;

    // Start faces the hatch wall at x = -5. Rise a bit, then fly through it.
    room.player.update({ ...still, up: 1 }, noLook, 0.5);
    for (let t = 0; t < 5; t += STEP) {
      room.player.update(ahead, noLook, STEP);
    }
    expect(room.player.position.x).toBeLessThan(-5);
    expect(room.player.position.y).toBeGreaterThan(0);
  });

  it("drops the player to the floor when noclip is turned off", async () => {
    const room = await load();
    room.player.noclip = true;
    room.player.teleport(new Vector3(0, 1, 0), 0);
    room.player.noclip = false;
    wait(room, 1.5);
    expect(room.player.onGround).toBe(true);
    expect(room.player.position.y).toBeCloseTo(FLOOR, 2);
  });
});
