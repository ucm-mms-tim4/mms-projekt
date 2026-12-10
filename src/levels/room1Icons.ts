import type { Item } from "./room1Logic";
import bulbA from "../assets/icons/bulb-a.png";
import bulbB from "../assets/icons/bulb-b.png";
import bulbC from "../assets/icons/bulb-c.png";
import carbonRod from "../assets/icons/carbon-rod.png";
import copperWire from "../assets/icons/copper-wire.png";
import glassRod from "../assets/icons/glass-rod.png";
import glassTube from "../assets/icons/glass-tube.png";
import groundingCable from "../assets/icons/grounding-cable.png";
import plasticRod from "../assets/icons/plastic-rod.png";
import plasticTape from "../assets/icons/plastic-tape.png";
import rubberSleeve from "../assets/icons/rubber-sleeve.png";
import woodStick from "../assets/icons/wood-stick.png";

// Placeholders until the team draws real icons. Rendered once in headless
// Chrome: each item of the room model alone, lit from above, on a clear
// background, 128 px, metalness capped at 0.25 (no environment map to
// reflect), long items turned diagonally.
export const ICONS: Record<Item, string> = {
  bulbA,
  bulbB,
  bulbC,
  carbonRod,
  copperWire,
  glassRod,
  glassTube,
  groundingCable,
  plasticRod,
  plasticTape,
  rubberSleeve,
  woodStick,
};
