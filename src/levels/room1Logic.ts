import content from "../content/room1.json";
import type { Motion } from "../heldItems";

export type Item =
  | "glassRod"
  | "plasticRod"
  | "groundingCable"
  | "copperWire"
  | "woodStick"
  | "glassTube"
  | "rubberSleeve"
  | "carbonRod"
  | "plasticTape"
  | "bulbA"
  | "bulbB"
  | "bulbC";

export type Ball = "ballA" | "ballB";
type Wheel = "wheel1" | "wheel2" | "wheel3" | "wheel4";

export type Target =
  | Item
  | Ball
  | Wheel
  | "silkCloth"
  | "woolLiner"
  | "electroscope"
  | "electrometer"
  | "hatch"
  | "cableRepair"
  | "patentArchive"
  | "reflector";

// What the 3D room has to show after an action.
export type RoomEvent =
  | { kind: "pickUp"; item: Item }
  // Animates the selected item in the hand. Items that are used up get no
  // useItem: HeldItems.sync puts them away.
  | { kind: "useItem"; motion: Motion }
  | { kind: "ballToWell"; ball: Ball }
  | { kind: "ballPulled"; ball: Ball }
  | { kind: "latchOpen" }
  | { kind: "leavesSpread" }
  | { kind: "needleUp" }
  | { kind: "grounded" }
  | { kind: "discharge" }
  | { kind: "sparksOff" }
  | { kind: "wheel"; wheel: Wheel; digit: number }
  | { kind: "cabinetOpen" }
  | { kind: "bulbBurned"; item: Item }
  | { kind: "reflectorOn" }
  | { kind: "hatchOpen" };

// A text for the Lab-Bot panel.
export interface Message {
  title: string;
  text: string;
  formula?: string;
  mistake?: boolean;
}

export interface Outcome {
  events: RoomEvent[];
  messages: Message[];
}

// What a click would do. Without run, it is only a hint shown to the player.
export interface Action {
  label: string;
  run?: () => Outcome;
}

export type StepId = keyof typeof content.steps;

// What the player should do next: the goal line, the objects that glow and
// the hints. done counts progress inside a step, like charged rods.
export interface Step {
  id: StepId;
  targets: Target[];
  done: number;
}

export const TASK_COUNT = content.tasks.length;
const CODE = [1, 8, 7, 9];
// Seconds without progress before each Lab-Bot hint.
const HINT_DELAYS = [40, 90];

// Objects of later tasks do nothing until their task is active.
const TASK_OF: Record<Exclude<Target, "hatch">, number> = {
  glassRod: 0,
  plasticRod: 0,
  silkCloth: 0,
  woolLiner: 0,
  ballA: 1,
  ballB: 1,
  electroscope: 2,
  electrometer: 2,
  groundingCable: 2,
  copperWire: 3,
  woodStick: 3,
  glassTube: 3,
  rubberSleeve: 3,
  carbonRod: 3,
  plasticTape: 3,
  cableRepair: 3,
  wheel1: 4,
  wheel2: 4,
  wheel3: 4,
  wheel4: 4,
  patentArchive: 4,
  bulbA: 4,
  bulbB: 4,
  bulbC: 4,
  reflector: 4,
};

export const WHEELS: Wheel[] = ["wheel1", "wheel2", "wheel3", "wheel4"];
const RODS: Item[] = ["glassRod", "plasticRod"];
const BALLS: Ball[] = ["ballA", "ballB"];
const MATERIALS: Item[] = [
  "copperWire",
  "woodStick",
  "glassTube",
  "rubberSleeve",
  "carbonRod",
  "plasticTape",
];
const BULBS: Item[] = ["bulbA", "bulbB", "bulbC"];

const prompts = content.prompts;
const messages = content.messages;

function act(label: string, run: () => Outcome): Action {
  return { label, run };
}

function labBot(text: string, mistake = false): Message {
  return { title: content.labBot, text, mistake };
}

function taskInfo(task: number) {
  const info = content.tasks[task];
  if (!info) {
    throw new Error(`Room 1 has no task ${task}`);
  }
  return info;
}

function taskTitle(task: number): string {
  return content.taskTitle
    .replace("{n}", String(task + 1))
    .replace("{count}", String(TASK_COUNT))
    .replace("{title}", taskInfo(task).title);
}

// Lab-Bot's short line when a task begins.
function taskStart(task: number): Message {
  return { title: taskTitle(task), text: taskInfo(task).start };
}

export function targetName(target: Target): string {
  return content.names[target];
}

export class Room1Logic {
  // Index of the active task. TASK_COUNT means the hatch is open.
  task = 0;
  inventory: Item[] = [];
  selected = 0;

  private taken = new Set<Item>();
  private charged = new Set<Item>();
  private ballsInWell = new Set<Ball>();
  private electroscopeChecked = false;
  private electrometerChecked = false;
  private grounded = false;
  private coreFitted = false;
  private archiveRead = false;
  private code = [0, 0, 0, 0];
  private wheelTipShown = false;
  // Time spent on the current step, for the hints.
  private stepKey = "";
  private stepTime = 0;
  private hintsGiven = 0;

  get selectedItem(): Item | null {
    return this.inventory[this.selected] ?? null;
  }

  get hatchOpen(): boolean {
    return this.task >= TASK_COUNT;
  }

  get objective(): { task: string; goal: string } {
    const step = this.step;
    return {
      task: this.hatchOpen ? content.exitTitle : taskTitle(this.task),
      goal: content.steps[step.id].goal.replace("{n}", String(step.done)),
    };
  }

  // The task card Lab-Bot shows on H: the physics and formulas behind it.
  get reference(): Message {
    if (this.hatchOpen) {
      return { title: content.exitTitle, text: content.steps.exit.goal };
    }
    const info = taskInfo(this.task);
    return {
      title: content.referenceTitle.replace("{title}", info.title),
      text: info.text,
      formula: info.formula || undefined,
    };
  }

  get step(): Step {
    const untaken = (items: Item[]) =>
      items.filter((item) => !this.taken.has(item));
    const holds = (items: Item[]) =>
      items.some((item) => this.inventory.includes(item));
    const step = (id: StepId, targets: Target[], done = 0) => ({
      id,
      targets,
      done,
    });
    switch (this.task) {
      case 0:
        return untaken(RODS).length > 0
          ? step("takeRods", untaken(RODS))
          : step("rubRods", ["silkCloth", "woolLiner"], this.charged.size);
      case 1:
        return step(
          "pushBalls",
          BALLS.filter((ball) => !this.ballsInWell.has(ball)),
          this.ballsInWell.size,
        );
      case 2:
        if (!this.electroscopeChecked) {
          return step("checkElectroscope", ["electroscope"]);
        }
        if (!this.electrometerChecked) {
          return step("checkElectrometer", ["electrometer"]);
        }
        return this.taken.has("groundingCable")
          ? step("groundFrame", ["hatch"])
          : step("takeCable", ["groundingCable"]);
      case 3: {
        // Holding the right material, only the cable glows. Otherwise the
        // materials still on the floor glow too.
        const right: Item[] = this.coreFitted
          ? ["rubberSleeve", "plasticTape"]
          : ["copperWire"];
        const targets: Target[] = holds(right)
          ? ["cableRepair"]
          : ["cableRepair", ...untaken(MATERIALS)];
        if (this.coreFitted) {
          return step("insulate", targets);
        }
        return holds(MATERIALS)
          ? step("fitCore", targets)
          : step("collectMaterials", untaken(MATERIALS));
      }
      case 4:
        if (!this.codeIsRight()) {
          // Each right digit counts as progress for the hint timer.
          const right = this.code.filter((digit, i) => digit === CODE[i]);
          return this.archiveRead
            ? step("enterCode", WHEELS, right.length)
            : step("findCode", ["patentArchive"]);
        }
        return holds(BULBS)
          ? step("insertBulb", ["reflector"])
          : step("chooseBulb", untaken(BULBS));
      default:
        return step("exit", ["hatch"]);
    }
  }

  // Called every frame. A hint when the player is stuck on one step for a while.
  idle(dt: number): Message[] {
    const { id, done, targets } = this.step;
    // Any progress changes the key: a new step, a count or an object taken.
    const key = `${id} ${done} ${targets.join()}`;
    if (key !== this.stepKey) {
      this.stepKey = key;
      this.stepTime = 0;
      this.hintsGiven = 0;
    }
    this.stepTime += dt;
    const hint = content.steps[id].hints[this.hintsGiven];
    const delay = HINT_DELAYS[this.hintsGiven];
    if (hint === undefined || delay === undefined || this.stepTime < delay) {
      return [];
    }
    this.hintsGiven++;
    return [labBot(hint)];
  }

  // Charged rods show their sign, so the player sees which one is which.
  itemName(item: Item): string {
    const name = content.names[item];
    if (!this.charged.has(item)) {
      return name;
    }
    return `${name} (${item === "glassRod" ? "+" : "-"})`;
  }

  // One step per mouse wheel notch: positive to the right, negative to the
  // left. Past either end it wraps around.
  scrollSelection(steps: number) {
    const count = this.inventory.length;
    if (count > 0) {
      this.selected = (((this.selected + steps) % count) + count) % count;
    }
  }

  start(): Message[] {
    return [labBot(content.intro), taskStart(0)];
  }

  action(target: Target): Action | null {
    if (target === "hatch") {
      return this.hatchAction();
    }
    if (TASK_OF[target] !== this.task) {
      return null;
    }
    const item = this.selectedItem;
    switch (target) {
      case "silkCloth":
      case "woolLiner":
        return this.rubAction(item);
      case "ballA":
      case "ballB":
        return this.ballAction(target, item);
      case "electroscope":
        return act(prompts.look, () => {
          this.electroscopeChecked = true;
          return this.result([{ kind: "leavesSpread" }], messages.leavesSpread);
        });
      case "electrometer":
        return act(prompts.read, () => {
          this.electrometerChecked = true;
          return this.result([{ kind: "needleUp" }], messages.needleUp);
        });
      case "cableRepair":
        return this.repairAction(item);
      case "wheel1":
      case "wheel2":
      case "wheel3":
      case "wheel4":
        return this.wheelAction(target);
      case "patentArchive":
        return act(prompts.readArchive, () => {
          this.archiveRead = true;
          return this.result([], messages.archive);
        });
      case "reflector":
        return this.reflectorAction(item);
      default:
        // The bulbs sit inside the cabinet, out of reach until it opens.
        if (
          this.taken.has(target) ||
          (BULBS.includes(target) && !this.codeIsRight())
        ) {
          return null;
        }
        return act(prompts.take, () => this.pickUp(target));
    }
  }

  private rubAction(item: Item | null): Action {
    if (!item || !RODS.includes(item)) {
      return { label: prompts.needRod };
    }
    if (this.charged.has(item)) {
      return { label: prompts.alreadyCharged };
    }
    // Rubbing with either cloth charges the rod with the same sign (triboelectric
    // series), so the cloth does not matter. Lab-Bot names the textbook pairs.
    return act(prompts.rub, () => {
      this.charged.add(item);
      const text =
        item === "glassRod" ? messages.glassCharged : messages.plasticCharged;
      const events: RoomEvent[] = [{ kind: "useItem", motion: "rub" }];
      if (RODS.every((rod) => this.charged.has(rod))) {
        return this.nextTask(events, text);
      }
      return this.result(events, text);
    });
  }

  private ballAction(ball: Ball, item: Item | null): Action {
    if (this.ballsInWell.has(ball)) {
      return { label: prompts.inWell };
    }
    if (!item || !RODS.includes(item)) {
      return { label: prompts.needRod };
    }
    // Ball A is +, ball B is -. The glass rod is +, the plastic rod is -.
    const repels = (ball === "ballA") === (item === "glassRod");
    if (!repels) {
      return act(prompts.approach, () =>
        this.result(
          [
            { kind: "useItem", motion: "push" },
            { kind: "ballPulled", ball },
          ],
          messages.ballAttracted,
          true,
        ),
      );
    }
    return act(prompts.approach, () => {
      this.ballsInWell.add(ball);
      const events: RoomEvent[] = [
        { kind: "useItem", motion: "push" },
        { kind: "ballToWell", ball },
      ];
      if (this.ballsInWell.size === 2) {
        // The rods are not needed anymore, so they stop cluttering the inventory.
        RODS.forEach((rod) => {
          this.remove(rod);
        });
        events.push({ kind: "latchOpen" });
        return this.nextTask(
          events,
          `${messages.ballRepelled} ${messages.latchOpen}`,
        );
      }
      return this.result(events, messages.ballRepelled);
    });
  }

  private hatchAction(): Action | null {
    if (this.hatchOpen) {
      return null;
    }
    if (!this.grounded) {
      if (this.task === 2 && this.selectedItem === "groundingCable") {
        return this.groundAction();
      }
      return act(prompts.touch, () =>
        this.result([{ kind: "discharge" }], messages.discharge, true),
      );
    }
    return act(prompts.touch, () => this.result([], messages.hatchFuse));
  }

  private groundAction(): Action {
    if (!this.electroscopeChecked || !this.electrometerChecked) {
      return { label: prompts.checkFirst };
    }
    return act(prompts.ground, () => {
      this.grounded = true;
      this.remove("groundingCable");
      return this.nextTask([{ kind: "grounded" }], messages.grounded);
    });
  }

  private repairAction(item: Item | null): Action {
    if (!item || !MATERIALS.includes(item)) {
      return { label: prompts.needMaterial };
    }
    if (!this.coreFitted) {
      if (item === "copperWire") {
        return act(prompts.fitCore, () => {
          this.coreFitted = true;
          this.remove(item);
          return this.result([], messages.coreOk);
        });
      }
      const text =
        item === "carbonRod" ? messages.coreCarbon : messages.coreInsulator;
      return act(prompts.fitCore, () =>
        this.result([{ kind: "useItem", motion: "push" }], text, true),
      );
    }
    if (item === "rubberSleeve" || item === "plasticTape") {
      return act(prompts.insulate, () => {
        // The cable is fixed, so the leftover materials leave the inventory too.
        MATERIALS.forEach((material) => {
          this.remove(material);
        });
        return this.nextTask([{ kind: "sparksOff" }], messages.insulateOk);
      });
    }
    const text =
      item === "carbonRod"
        ? messages.insulateConductor
        : messages.insulateRigid;
    return act(prompts.insulate, () =>
      this.result([{ kind: "useItem", motion: "push" }], text, true),
    );
  }

  private wheelAction(wheel: Wheel): Action | null {
    const index = WHEELS.indexOf(wheel);
    if (this.codeIsRight()) {
      return null;
    }
    const label = prompts.turn.replace("{code}", this.code.join(" "));
    return act(label, () => {
      const digit = ((this.code[index] ?? 0) + 1) % 10;
      this.code[index] = digit;
      const events: RoomEvent[] = [{ kind: "wheel", wheel, digit }];
      if (this.codeIsRight()) {
        events.push({ kind: "cabinetOpen" });
        return this.result(events, messages.cabinetOpen);
      }
      return this.result(events);
    });
  }

  private reflectorAction(item: Item | null): Action {
    if (!item || !BULBS.includes(item)) {
      return { label: prompts.needBulb };
    }
    return act(prompts.insertBulb, () => {
      this.remove(item);
      if (item === "bulbC") {
        return this.nextTask(
          [{ kind: "reflectorOn" }, { kind: "hatchOpen" }],
          messages.bulbOk,
        );
      }
      // A wrong bulb burns out and is gone. Bulb C is never lost, so the room stays solvable.
      const text =
        item === "bulbA" ? messages.bulbCopper : messages.bulbCracked;
      return this.result([{ kind: "bulbBurned", item }], text, true);
    });
  }

  private pickUp(item: Item): Outcome {
    this.taken.add(item);
    this.inventory.push(item);
    this.selected = this.inventory.length - 1;
    const events: RoomEvent[] = [{ kind: "pickUp", item }];
    // With two items the player first needs to switch between them.
    if (this.inventory.length === 2 && !this.wheelTipShown) {
      this.wheelTipShown = true;
      return this.result(events, content.tips.wheel);
    }
    return this.result(events);
  }

  private remove(item: Item) {
    this.inventory = this.inventory.filter((owned) => owned !== item);
    this.selected = Math.min(
      this.selected,
      Math.max(0, this.inventory.length - 1),
    );
  }

  private codeIsRight(): boolean {
    return this.code.every((digit, i) => digit === CODE[i]);
  }

  private result(events: RoomEvent[], text?: string, mistake = false): Outcome {
    return { events, messages: text ? [labBot(text, mistake)] : [] };
  }

  private nextTask(events: RoomEvent[], text: string): Outcome {
    this.task++;
    const outcome = this.result(events, text);
    if (this.task < TASK_COUNT) {
      outcome.messages.push(taskStart(this.task));
    }
    return outcome;
  }
}

// One way through each task, in clicks: [target, item selected or null].
// Tests and the dev tools use it to solve tasks without playing them.
export const SOLUTION: [Target, Item | null][][] = [
  [
    ["glassRod", null],
    ["plasticRod", null],
    ["silkCloth", "glassRod"],
    ["woolLiner", "plasticRod"],
  ],
  [
    ["ballA", "glassRod"],
    ["ballB", "plasticRod"],
  ],
  [
    ["electroscope", null],
    ["electrometer", null],
    ["groundingCable", null],
    ["hatch", "groundingCable"],
  ],
  [
    ["copperWire", null],
    ["rubberSleeve", null],
    ["cableRepair", "copperWire"],
    ["cableRepair", "rubberSleeve"],
  ],
  [
    ...CODE.flatMap((digit, i): [Target, null][] =>
      Array.from({ length: digit }, () => [WHEELS[i] ?? "wheel1", null]),
    ),
    ["bulbC", null],
    ["reflector", "bulbC"],
  ],
];

// Clicks through the active task. Returns what each click did.
// Steps the player already did by hand are skipped.
export function solveTask(logic: Room1Logic): Outcome[] {
  const outcomes: Outcome[] = [];
  for (const [target, item] of SOLUTION[logic.task] ?? []) {
    if (item) {
      logic.selected = logic.inventory.indexOf(item);
    }
    const run = logic.action(target)?.run;
    if (run) {
      outcomes.push(run());
    }
  }
  return outcomes;
}
