import { describe, expect, it } from "vitest";
import content from "../content/room1.json";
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
    expect(logic.itemName("plasticRod")).toContain("(-)");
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
    expect(eventKinds(outcome)).toEqual(["useItem", "ballPulled"]);
    expect(outcome.messages[0]?.mistake).toBe(true);

    expect(eventKinds(click(logic, "ballA", "glassRod"))).toEqual([
      "useItem",
      "ballToWell",
    ]);
    expect(eventKinds(click(logic, "ballB", "plasticRod"))).toEqual([
      "useItem",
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
    logic.scrollSelection(1);
    expect(logic.selectedItem).toBe("copperWire");
    logic.scrollSelection(-1);
    expect(logic.selectedItem).toBe("rubberSleeve");
    logic.scrollSelection(-3);
    expect(logic.selectedItem).toBe("copperWire");

    click(logic, "cableRepair", "copperWire");
    expect(logic.selectedItem).toBe("rubberSleeve");
    click(logic, "cableRepair", "rubberSleeve");
    expect(logic.inventory).toEqual([]);
    expect(logic.selectedItem).toBeNull();
  });

  it("leads the player step by step and marks the objects for each step", () => {
    const logic = new Room1Logic();
    const step = () => [logic.step.id, logic.step.targets, logic.step.done];
    expect(step()).toEqual(["takeRods", ["glassRod", "plasticRod"], 0]);
    click(logic, "glassRod");
    expect(step()).toEqual(["takeRods", ["plasticRod"], 0]);
    click(logic, "plasticRod");
    expect(step()).toEqual(["rubRods", ["silkCloth", "woolLiner"], 0]);
    click(logic, "silkCloth", "glassRod");
    expect(logic.objective.goal).toContain("(1/2)");

    solveTask(logic);
    expect(step()).toEqual(["pushBalls", ["ballA", "ballB"], 0]);
    click(logic, "ballA", "glassRod");
    expect(step()).toEqual(["pushBalls", ["ballB"], 1]);

    solveTask(logic);
    expect(logic.step.id).toBe("checkElectroscope");
    click(logic, "electroscope");
    expect(logic.step.id).toBe("checkElectrometer");
    click(logic, "electrometer");
    expect(logic.step.id).toBe("takeCable");
    click(logic, "groundingCable");
    expect(logic.step.id).toBe("groundFrame");

    solveTask(logic);
    expect(logic.step.id).toBe("collectMaterials");
    click(logic, "copperWire");
    expect(logic.step.id).toBe("fitCore");
    // Holding the copper wire, only the cable is left to glow.
    expect(logic.step.targets).toEqual(["cableRepair"]);
    click(logic, "cableRepair", "copperWire");
    expect(logic.step.id).toBe("insulate");

    solveTask(logic);
    expect(logic.step.id).toBe("findCode");
    click(logic, "patentArchive");
    expect(logic.step.id).toBe("enterCode");
    enterCode(logic);
    expect(logic.step.id).toBe("chooseBulb");
    click(logic, "bulbA");
    expect(logic.step.id).toBe("insertBulb");
    click(logic, "reflector", "bulbA");
    expect(step()).toEqual(["chooseBulb", ["bulbB", "bulbC"], 0]);

    solveTask(logic);
    expect(logic.step.id).toBe("exit");
    expect(logic.objective.task).toBe(content.exitTitle);
  });

  it("gives hints only to a player stuck on one step", () => {
    const logic = new Room1Logic();
    const [first, second] = content.steps.takeRods.hints;
    expect(logic.idle(39)).toEqual([]);
    expect(logic.idle(1)[0]?.text).toBe(first);
    expect(logic.idle(49)).toEqual([]);
    expect(logic.idle(1)[0]?.text).toBe(second);
    expect(logic.idle(1000)).toEqual([]);

    // Progress starts the wait again.
    click(logic, "glassRod");
    expect(logic.idle(39)).toEqual([]);
    expect(logic.idle(1)[0]?.text).toBe(first);
  });

  it("explains the mouse wheel when the second item is picked up", () => {
    const logic = new Room1Logic();
    expect(click(logic, "glassRod").messages).toEqual([]);
    expect(click(logic, "plasticRod").messages[0]?.text).toBe(
      content.tips.wheel,
    );
  });

  it("keeps Lab-Bot short: at most three sentences per text (GDD)", () => {
    const { archive, ...results } = content.messages;
    const texts = [
      content.intro,
      ...content.tasks.flatMap((task) => [task.start, task.text]),
      ...Object.values(content.steps).flatMap((step) => step.hints),
      ...Object.values(results),
    ];
    expect(archive).toContain("1879");
    for (const text of texts) {
      const sentences = text.split(/[.!?](?:\s|$)/).filter(Boolean);
      expect(sentences.length, text).toBeLessThanOrEqual(3);
    }
  });
});
