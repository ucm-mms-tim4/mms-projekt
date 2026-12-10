import { describe, expect, it } from "vitest";
import {
  Room1Logic,
  SOLUTION,
  TASK_COUNT,
  solveTask,
  type Item,
  type Target,
} from "./room1Logic";

function click(logic: Room1Logic, target: Target, item: Item | null = null) {
  if (item) {
    logic.selected = logic.inventory.indexOf(item);
  }
  const run = logic.action(target)?.run;
  if (!run) {
    throw new Error(`${target} is not clickable`);
  }
  return run();
}

function eventKinds(outcome: { events: { kind: string }[] }) {
  return outcome.events.map((event) => event.kind);
}

function enterCode(logic: Room1Logic) {
  return [1, 8, 7, 9].flatMap((digit, i) =>
    Array.from({ length: digit }, () =>
      click(logic, `wheel${i + 1}` as Target),
    ),
  );
}

function logicAtTask(task: number) {
  const logic = new Room1Logic();
  while (logic.task < task) {
    solveTask(logic);
  }
  return logic;
}

describe("room 1 logic", () => {
  it("can be solved task by task and opens the hatch at the end", () => {
    const logic = new Room1Logic();
    for (let task = 0; task < TASK_COUNT; task++) {
      expect(logic.task).toBe(task);
      solveTask(logic);
    }
    expect(logic.hatchOpen).toBe(true);
    expect(SOLUTION).toHaveLength(TASK_COUNT);
  });

  it("solves a task the player has already started", () => {
    const logic = new Room1Logic();
    click(logic, "plasticRod");
    solveTask(logic);
    expect(logic.task).toBe(1);
    expect(logic.inventory).toEqual(["plasticRod", "glassRod"]);
  });

  it("ignores objects of later tasks", () => {
    const logic = new Room1Logic();
    expect(logic.action("ballA")).toBeNull();
    expect(logic.action("copperWire")).toBeNull();
    expect(logic.action("reflector")).toBeNull();
  });

  it("does not offer an item that is already taken", () => {
    const logic = new Room1Logic();
    click(logic, "glassRod");
    expect(logic.action("glassRod")).toBeNull();
    expect(logic.inventory).toEqual(["glassRod"]);
  });

  it("charges the rods with either cloth and shows their sign", () => {
    const logic = new Room1Logic();
    click(logic, "glassRod");
    click(logic, "plasticRod");
    click(logic, "woolLiner", "glassRod");
    expect(logic.itemName("glassRod")).toContain("(+)");
    expect(logic.task).toBe(0);

    click(logic, "silkCloth", "plasticRod");
    expect(logic.itemName("plasticRod")).toContain("(−)");
    expect(logic.task).toBe(1);
  });

  it("only hints at the cloth when no rod is selected", () => {
    const logic = new Room1Logic();
    const action = logic.action("silkCloth");
    expect(action?.run).toBeUndefined();
  });

  it("pulls a ball toward a rod with the opposite charge", () => {
    const logic = logicAtTask(1);
    const outcome = click(logic, "ballA", "plasticRod");
    expect(eventKinds(outcome)).toEqual(["ballPulled"]);
    expect(outcome.messages[0]?.mistake).toBe(true);

    expect(eventKinds(click(logic, "ballA", "glassRod"))).toEqual([
      "ballToWell",
    ]);
    expect(eventKinds(click(logic, "ballB", "plasticRod"))).toEqual([
      "ballToWell",
      "latchOpen",
    ]);
    expect(logic.task).toBe(2);
  });

  it("gives a discharge when the hatch is touched before grounding", () => {
    const logic = new Room1Logic();
    const outcome = click(logic, "hatch");
    expect(eventKinds(outcome)).toEqual(["discharge"]);
    expect(outcome.messages[0]?.mistake).toBe(true);
  });

  it("grounds the frame only after both measurements", () => {
    const logic = logicAtTask(2);
    click(logic, "groundingCable");
    expect(logic.action("hatch")?.run).toBeUndefined();

    click(logic, "electroscope");
    click(logic, "electrometer");
    expect(eventKinds(click(logic, "hatch", "groundingCable"))).toEqual([
      "grounded",
    ]);
    expect(logic.inventory).not.toContain("groundingCable");
    expect(logic.task).toBe(3);

    // Grounded, so touching the hatch is safe now.
    expect(eventKinds(click(logic, "hatch"))).toEqual([]);
  });

  it("needs a copper core before the insulation", () => {
    const logic = logicAtTask(3);
    for (const item of [
      "copperWire",
      "carbonRod",
      "rubberSleeve",
      "woodStick",
    ] as const) {
      click(logic, item);
    }

    expect(click(logic, "cableRepair", "carbonRod").messages[0]?.mistake).toBe(
      true,
    );
    expect(
      click(logic, "cableRepair", "rubberSleeve").messages[0]?.mistake,
    ).toBe(true);
    expect(logic.inventory).toContain("rubberSleeve");

    click(logic, "cableRepair", "copperWire");
    expect(click(logic, "cableRepair", "woodStick").messages[0]?.mistake).toBe(
      true,
    );
    expect(eventKinds(click(logic, "cableRepair", "rubberSleeve"))).toEqual([
      "sparksOff",
    ]);
    expect(logic.task).toBe(4);
    // Leftover materials leave the inventory with the repair.
    expect(logic.inventory).toEqual([]);
  });

  it("opens the cabinet with 1879 and keeps the bulbs out of reach before", () => {
    const logic = logicAtTask(4);
    expect(logic.action("bulbC")).toBeNull();

    const outcomes = enterCode(logic);
    expect(eventKinds(outcomes.at(-1) ?? { events: [] })).toEqual([
      "wheel",
      "cabinetOpen",
    ]);
    expect(logic.action("wheel1")).toBeNull();
    expect(logic.action("bulbC")?.run).toBeDefined();
  });

  it("burns out a wrong bulb and lights the right one", () => {
    const logic = logicAtTask(4);
    enterCode(logic);
    click(logic, "bulbA");
    click(logic, "bulbC");

    const burned = click(logic, "reflector", "bulbA");
    expect(eventKinds(burned)).toEqual(["bulbBurned"]);
    expect(logic.inventory).toEqual(["bulbC"]);

    expect(eventKinds(click(logic, "reflector", "bulbC"))).toEqual([
      "reflectorOn",
      "hatchOpen",
    ]);
    expect(logic.hatchOpen).toBe(true);
    expect(logic.action("hatch")).toBeNull();
  });

  it("keeps the selection inside the inventory when items are used up", () => {
    const logic = logicAtTask(3);
    click(logic, "copperWire");
    click(logic, "rubberSleeve");
    expect(logic.selectedItem).toBe("rubberSleeve");
    logic.cycleSelection();
    expect(logic.selectedItem).toBe("copperWire");

    click(logic, "cableRepair", "copperWire");
    expect(logic.selectedItem).toBe("rubberSleeve");
    click(logic, "cableRepair", "rubberSleeve");
    expect(logic.inventory).toEqual([]);
    expect(logic.selectedItem).toBeNull();
  });
});
