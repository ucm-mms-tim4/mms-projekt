import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import {
  AppendSceneAsync,
  ImportMeshAsync,
} from "@babylonjs/core/Loading/sceneLoader";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Node } from "@babylonjs/core/node";
import { Scene } from "@babylonjs/core/scene";
import "@babylonjs/core/Culling/ray";
import { Glow } from "../glow";
import { HeldItems } from "../heldItems";
import type { RoomHud } from "../hud";
import { Player } from "../player";
import { Tweens } from "../tweens";
import {
  Room1Logic,
  solveTask,
  targetName,
  WHEELS,
  type Ball,
  type Outcome,
  type RoomEvent,
  type Target,
} from "./room1Logic";
import { ICONS } from "./room1Icons";
import roomUrl from "../assets/models/room1-cryochamber-optimized.glb?url";
import labBotUrl from "../assets/models/lab-bot-idle-optimized.glb?url";

// The glTF loader mirrors the X axis, so in Babylon the capsule is at +X
// and the hatch at -X (the opposite of the Blender file).
// The player wakes up standing in the open cryo pod. Its floor is 0.43 m
// high, the player drops onto it on the first frame.
const START = new Vector3(4.05, 0.45, 0);
const START_YAW = -Math.PI / 2; // facing the hatch
const EXIT_RADIUS = 1; // m, measured on the floor from the hatch center
const REACH = 2.5; // m, how far the player can click things
// In view at the start, to the right of the way to the hatch.
const LAB_BOT_POSITION = new Vector3(-0.8, 0, 1.7);

// Model node -> what it is for the room logic. Clicking a child part counts
// as clicking the named node above it.
export const TARGETS: Record<string, Target> = {
  INT_SklenenaTyc: "glassRod",
  INT_PlastovaTyc: "plasticRod",
  INT_HodvabnaUtierka: "silkCloth",
  INT_VlnenaVlozka: "woolLiner",
  INT_Gulocka_A: "ballA",
  INT_Gulocka_B: "ballB",
  INT_Elektroskop: "electroscope",
  INT_Elektrometer_Rucicka: "electrometer",
  Analogovy_Panel: "electrometer",
  INT_UzemnovaciKabel: "groundingCable",
  INT_Poklop_Dvere: "hatch",
  INT_Poklop_KovovyRam: "hatch",
  INT_MedenyDrot: "copperWire",
  INT_DrevenaPalicka: "woodStick",
  INT_SklenenaRurka: "glassTube",
  INT_GumenaBuzirka: "rubberSleeve",
  INT_UhlikovaTycinka: "carbonRod",
  INT_PlastovaPaska: "plasticTape",
  Iskry: "cableRepair",
  Napajaci_Kabel_A: "cableRepair",
  Napajaci_Kabel_B: "cableRepair",
  // Seen from the room, Kod_1 is the rightmost wheel. The code reads left
  // to right, so wheel1 is Kod_4.
  INT_Skrinka_Kod_4: "wheel1",
  INT_Skrinka_Kod_3: "wheel2",
  INT_Skrinka_Kod_2: "wheel3",
  INT_Skrinka_Kod_1: "wheel4",
  Archiv_Patentov: "patentArchive",
  INT_Ziarovka_A: "bulbA",
  INT_Ziarovka_B: "bulbB",
  INT_Ziarovka_C: "bulbC",
  INT_Reflektor_PredneSklo: "reflector",
  Nudzovy_Reflektor: "reflector",
};
// All model meshes of a target, for the glow.
function meshesOf(scene: Scene, targets: Target[]): Mesh[] {
  return Object.entries(TARGETS)
    .filter(([, target]) => targets.includes(target))
    .flatMap(([name]) => {
      const node = scene.getNodeByName(name);
      if (!node) {
        return [];
      }
      return [node, ...node.getChildMeshes(false)].filter(
        (mesh) => mesh instanceof Mesh,
      );
    });
}

const NODE_OF = Object.fromEntries(
  Object.entries(TARGETS).map(([node, target]) => [target, node]),
) as Partial<Record<Target, string>>;
// The latch case is one transparent mesh around both balls.
const LATCH = "INT_ElektrostatickyZamok";
// Frost lumps on the pod floor: many tiny meshes the player would snag on.
const NO_COLLISION_MATERIALS = new Set(["Namraza", "Namraza_Podlaha"]);

export interface Room1 {
  scene: Scene;
  player: Player;
  spawn: { position: Vector3; yaw: number };
  exit: Vector3;
  reachedExit(): boolean;
  // Called every frame while playing.
  // scroll: mouse wheel steps since the last frame.
  update(dt: number, click: boolean, scroll: number): void;
  // Dev tools and tests: solve the active task as if the player did it.
  solveTask(): void;
}

interface Sources {
  room: string | ArrayBufferView;
  labBot: string | ArrayBufferView;
}

// Tests pass the file bytes because NullEngine in Node cannot fetch the Vite URL.
export async function loadRoom1(
  engine: AbstractEngine,
  hud: RoomHud,
  sources: Sources = { room: roomUrl, labBot: labBotUrl },
): Promise<Room1> {
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0, 0, 0, 1);
  await AppendSceneAsync(sources.room, scene, { pluginExtension: ".glb" });
  const labBot = await loadLabBot(scene, sources.labBot);

  const glow = new Glow(scene);
  // Each pixel pays for 4 lights, and many surfaces overlap on screen.
  // Drawing depth first means each visible pixel is lit only once.
  for (const mesh of scene.meshes) {
    const material = mesh.material;
    mesh.checkCollisions = !NO_COLLISION_MATERIALS.has(material?.name ?? "");
    if (material && !material.needAlphaBlendingForMesh(mesh)) {
      material.needDepthPrePass = true;
    }
    if (material?.needAlphaBlendingForMesh(mesh)) {
      glow.addGlass(mesh);
      // Glass in front of things (the decontamination box) must not catch clicks.
      if (!targetNodeOf(mesh)) {
        mesh.isPickable = false;
      }
    }
  }
  const lights = addLights(scene);

  const player = new Player(scene, START, START_YAW);
  // The round opening starts 0.35 m above the floor, higher than the player
  // can step, so the room ends at the open hatch, not inside the tunnel.
  const exit = centerOf(scene, "INT_Poklop_KovovyRam");
  const logic = new Room1Logic();
  const tweens = new Tweens();
  const held = new HeldItems(scene, player.hand, tweens);
  const effects = new Effects(scene, tweens, hud, held, lights.sparks);

  const show = (outcome: Outcome) => {
    for (const event of outcome.events) {
      effects.play(event);
    }
    held.sync(logic.inventory, logic.selectedItem);
    hud.showMessages(outcome.messages);
    const objective = logic.objective;
    hud.setObjective(objective.task, objective.goal);
    hud.setReference(logic.reference);
    glow.set(
      new Map(
        logic.step.targets.map((target) => [target, meshesOf(scene, [target])]),
      ),
    );
    hud.setInventory(
      logic.inventory.map((item) => ({
        id: item,
        name: logic.itemName(item),
        icon: ICONS[item],
      })),
      logic.selected,
    );
  };
  show({ events: [], messages: logic.start() });

  // Compile shaders now, under the loading screen, not during the first seconds of play.
  await scene.whenReadyAsync();

  return {
    scene,
    player,
    spawn: { position: START, yaw: START_YAW },
    exit,
    reachedExit: () =>
      effects.hatchOpened &&
      Math.hypot(player.position.x - exit.x, player.position.z - exit.z) <
        EXIT_RADIUS,
    update(dt, click, scroll) {
      tweens.update(dt);
      const target = aimedTarget(scene);
      glow.update(dt, target);
      // Time spent reading Lab-Bot does not count as being stuck, and a hint
      // must not replace a message the player is reading.
      if (!hud.panelShown()) {
        hud.showMessages(logic.idle(dt));
      }
      faceTowards(labBot, player.position);
      if (scroll !== 0) {
        logic.scrollSelection(scroll);
        show({ events: [], messages: [] });
      }
      const action = target ? logic.action(target) : null;
      hud.setPrompt(
        target && action ? targetName(target) : null,
        action?.label ?? null,
        action?.run !== undefined,
      );
      if (click && action?.run) {
        show(action.run());
      }
    },
    solveTask() {
      for (const outcome of solveTask(logic)) {
        show(outcome);
      }
    },
  };
}

// Lab-Bot hovers in place and turns to the player. Only the idle animation
// is in the game so far; reactions come with the team's combined file.
async function loadLabBot(scene: Scene, source: string | ArrayBufferView) {
  const result = await ImportMeshAsync(source, scene, {
    pluginExtension: ".glb",
  });
  const holder = new TransformNode("labBot", scene);
  holder.position.copyFrom(LAB_BOT_POSITION);
  for (const mesh of result.meshes) {
    // Lab-Bot stands near the room's objects and must not catch the aim ray.
    mesh.isPickable = false;
    if (!mesh.parent) {
      mesh.parent = holder;
    }
  }
  // The glTF loader already plays the first animation group in a loop.
  return holder;
}

function faceTowards(node: TransformNode, point: Vector3) {
  // The model faces +Z, and Babylon's yaw turns +Z toward +X.
  node.rotation.y = Math.atan2(
    point.x - node.position.x,
    point.z - node.position.z,
  );
}

function aimedTarget(scene: Scene): Target | null {
  const camera = scene.activeCamera;
  if (!camera) {
    return null;
  }
  // The camera sits on the player body, so its own position is local.
  // The ray must start at the world position.
  const hit = scene.pickWithRay(
    camera.getForwardRay(REACH, undefined, camera.globalPosition),
    (mesh) => mesh.isPickable && mesh.isEnabled(),
  );
  if (!hit?.pickedMesh || !hit.pickedPoint) {
    return null;
  }
  const node = targetNodeOf(hit.pickedMesh);
  if (!node) {
    return null;
  }
  if (node.name === LATCH) {
    return nearestBall(scene, hit.pickedPoint);
  }
  return TARGETS[node.name] ?? null;
}

function targetNodeOf(mesh: AbstractMesh): Node | null {
  let node: Node | null = mesh;
  while (node && !(node.name in TARGETS) && node.name !== LATCH) {
    node = node.parent;
  }
  return node;
}

// The balls are 3 cm, so aiming at the tube around a ball is enough.
function nearestBall(scene: Scene, point: Vector3): Ball {
  const distance = (name: string) =>
    Vector3.Distance(point, centerOf(scene, name));
  return distance("INT_Gulocka_A") <= distance("INT_Gulocka_B")
    ? "ballA"
    : "ballB";
}

// Turns room events into movement, light and flashes.
// The digits are modeled around each code wheel's X axis: 0 sits 19.5
// degrees above the front, each next digit 36 degrees further up and over.
// This turn brings the given digit to the front, where the player reads it.
export function wheelRotation(digit: number): Quaternion {
  const degrees = -(19.5 + 36 * digit);
  return Quaternion.RotationAxis(Vector3.Right(), (degrees * Math.PI) / 180);
}

class Effects {
  // Set when the hatch door has swung open, not when the task is solved.
  hatchOpened = false;
  private readonly leafRest = new Map<string, Quaternion>();
  private readonly needleRest: Quaternion;
  private readonly ballRest = new Map<Ball, Vector3>();
  private readonly ballsInWell = new Set<Ball>();

  constructor(
    private readonly scene: Scene,
    private readonly tweens: Tweens,
    private readonly hud: RoomHud,
    private readonly held: HeldItems,
    private readonly sparksLight: PointLight,
  ) {
    for (const name of ["Elektroskop_Listok_1", "Elektroskop_Listok_2"]) {
      this.leafRest.set(name, this.rotationOf(name).clone());
    }
    this.needleRest = this.rotationOf("INT_Elektrometer_Rucicka").clone();
    for (const ball of ["ballA", "ballB"] as const) {
      this.ballRest.set(ball, this.node(this.ballNode(ball)).position.clone());
    }
    // As modeled, the front of each wheel shows the gap between 9 and 0.
    for (const wheel of WHEELS) {
      this.rotationOf(NODE_OF[wheel]).copyFrom(wheelRotation(0));
    }
  }

  play(event: RoomEvent) {
    switch (event.kind) {
      case "pickUp":
        this.held.take(event.item, this.node(NODE_OF[event.item]));
        this.hide(NODE_OF[event.item]);
        break;
      case "useItem":
        this.held.use(event.motion);
        break;
      case "ballToWell":
        this.ballsInWell.add(event.ball);
        this.moveTo(this.ballNode(event.ball), this.wellOf(event.ball), 0.8);
        break;
      case "ballPulled":
        this.pullBall(event.ball);
        break;
      case "latchOpen":
        // The bolt slides back into the latch case, away from the hatch.
        this.moveBy("INT_Zamok_Zavora", new Vector3(0, 0, -0.5), 1);
        break;
      case "leavesSpread":
        this.spreadLeaves(0.5);
        break;
      case "needleUp":
        this.turn("INT_Elektrometer_Rucicka", this.needleRest, 1.2, 0.8);
        break;
      case "grounded":
        // The cable lies by the hatch again, now clamped to the frame.
        this.enable("INT_UzemnovaciKabel");
        this.turn("INT_Elektrometer_Rucicka", this.needleRest, 0, 1.2);
        this.spreadLeaves(0);
        break;
      case "discharge":
      case "bulbBurned":
        this.hud.flash();
        break;
      case "sparksOff":
        this.hide("Iskry");
        this.sparksLight.intensity = 0;
        break;
      case "wheel":
        this.turnWheel(NODE_OF[event.wheel], event.digit);
        break;
      case "cabinetOpen":
        this.turnY("INT_Skrinka_Dvierka", -Math.PI / 2, 1.5);
        break;
      case "reflectorOn":
        this.lightReflector();
        break;
      case "hatchOpen":
        this.tweens.wait(1, () => {
          this.turnY("INT_Poklop_Dvere", Math.PI / 2, 2.5, () => {
            this.hatchOpened = true;
          });
        });
        break;
    }
  }

  private node(name: string | undefined): TransformNode {
    const node = name
      ? (this.scene.getTransformNodeByName(name) ??
        this.scene.getMeshByName(name))
      : null;
    if (!node) {
      throw new Error(`Room 1 model has no node named ${name ?? "?"}`);
    }
    return node;
  }

  private hide(name: string | undefined) {
    this.node(name).setEnabled(false);
  }

  private enable(name: string) {
    this.node(name).setEnabled(true);
  }

  // glTF nodes keep their rotation in a quaternion.
  private rotationOf(name: string | undefined): Quaternion {
    const node = this.node(name);
    node.rotationQuaternion ??= Quaternion.Identity();
    return node.rotationQuaternion;
  }

  private ballNode(ball: Ball) {
    return ball === "ballA" ? "INT_Gulocka_A" : "INT_Gulocka_B";
  }

  // The wells are empty marker nodes in the same group as the balls.
  private wellOf(ball: Ball) {
    const well =
      ball === "ballA" ? "Miesto_Zamok_GulockaA" : "Miesto_Zamok_GulockaB";
    return this.node(well).position;
  }

  private moveTo(name: string, to: Vector3, seconds: number) {
    const position = this.node(name).position;
    const from = position.clone();
    this.tweens.add(seconds, (t) => {
      Vector3.LerpToRef(from, to, t, position);
    });
  }

  private moveBy(name: string, offset: Vector3, seconds: number) {
    this.moveTo(name, this.node(name).position.add(offset), seconds);
  }

  // The rod comes from the left (-Z), so an attracted ball moves toward it and back.
  // The way back is skipped if the right rod pushed the ball to its well meanwhile.
  private pullBall(ball: Ball) {
    const name = this.ballNode(ball);
    const rest = this.ballRest.get(ball);
    if (!rest || this.ballsInWell.has(ball)) {
      return;
    }
    this.moveTo(name, rest.add(new Vector3(0, 0, -0.06)), 0.4);
    this.tweens.wait(0.9, () => {
      if (!this.ballsInWell.has(ball)) {
        this.moveTo(name, rest, 0.6);
      }
    });
  }

  // Rotation about the local X axis, on top of the rest pose.
  private turn(name: string, rest: Quaternion, angle: number, seconds: number) {
    const rotation = this.rotationOf(name);
    const from = rotation.clone();
    const to = rest.multiply(Quaternion.RotationAxis(Vector3.Right(), angle));
    this.tweens.add(seconds, (t) => {
      Quaternion.SlerpToRef(from, to, t, rotation);
    });
  }

  // The two leaves start slightly apart and spread in opposite directions.
  private spreadLeaves(angle: number) {
    let sign = 1;
    for (const [name, rest] of this.leafRest) {
      this.turn(name, rest, sign * angle, 0.8);
      sign = -sign;
    }
  }

  private turnWheel(name: string | undefined, digit: number) {
    const rotation = this.rotationOf(name);
    const from = rotation.clone();
    const to = wheelRotation(digit);
    this.tweens.add(0.25, (t) => {
      Quaternion.SlerpToRef(from, to, t, rotation);
    });
  }

  private turnY(
    name: string,
    angle: number,
    seconds: number,
    done?: () => void,
  ) {
    const rotation = this.rotationOf(name);
    const from = rotation.clone();
    const to = from.multiply(Quaternion.RotationAxis(Vector3.Up(), angle));
    this.tweens.add(
      seconds,
      (t) => {
        Quaternion.SlerpToRef(from, to, t, rotation);
      },
      done,
    );
  }

  // The sparks light is free since the cable repair, so it becomes the
  // reflector light. A fifth light would go over the 4-light limit.
  private lightReflector() {
    this.sparksLight.position.copyFrom(
      centerOf(this.scene, "INT_Reflektor_PredneSklo"),
    );
    this.sparksLight.diffuse = new Color3(1, 0.9, 0.69); // #FFE6B0
    this.sparksLight.specular = this.sparksLight.diffuse;
    this.tweens.add(1, (t) => {
      this.sparksLight.intensity = 4 * t;
    });
    this.glow("INT_Reflektor_PredneSklo", new Color3(1, 0.9, 0.69));
    this.glow("INT_OptickySenzor", new Color3(0.49, 0.95, 0.6));
  }

  // Materials are shared between objects, so the glowing one gets its own copy.
  private glow(name: string, color: Color3) {
    const node = this.node(name);
    const meshes = node.getChildMeshes(false);
    if (node instanceof AbstractMesh) {
      meshes.push(node);
    }
    for (const mesh of meshes) {
      // The glTF loader makes PBR materials. Checking the property instead of
      // the class keeps PBRMaterial out of the main bundle.
      const material = mesh.material?.clone(`${mesh.material.name}_lit`);
      if (material && "emissiveColor" in material) {
        material.emissiveColor = color;
        mesh.material = material;
      }
    }
  }
}

// The model has no lights, only glowing materials, and glowing materials
// do not light anything around them. These lights stand in for the glow.
// PBR materials use at most 4 lights by default, and this is already 4.
function addLights(scene: Scene) {
  const ambient = new HemisphericLight("ambient", new Vector3(0, 1, 0), scene);
  ambient.intensity = 0.25;
  ambient.diffuse = new Color3(0.6, 0.7, 0.9);
  ambient.groundColor = new Color3(0.1, 0.1, 0.15);

  addGlow(scene, "Kryokomora_Kapsula", new Color3(0.25, 0.85, 1), 6);
  const sparks = addGlow(scene, "Iskry", new Color3(1, 0.6, 0.15), 2);
  addGlow(scene, "Znak_Nudzovy_Vychod", new Color3(0.45, 1, 0.35), 2);
  return { sparks };
}

function addGlow(
  scene: Scene,
  nodeName: string,
  color: Color3,
  intensity: number,
) {
  const light = new PointLight(
    `${nodeName}_light`,
    centerOf(scene, nodeName),
    scene,
  );
  light.diffuse = color;
  light.specular = color;
  light.intensity = intensity;
  return light;
}

function centerOf(scene: Scene, nodeName: string): Vector3 {
  const node =
    scene.getTransformNodeByName(nodeName) ?? scene.getMeshByName(nodeName);
  if (!node) {
    throw new Error(`Room 1 model has no node named ${nodeName}`);
  }
  const { min, max } = node.getHierarchyBoundingVectors(true);
  return Vector3.Center(min, max);
}
