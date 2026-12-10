import type { Message } from "./levels/room1Logic";

// What a room shows on the HUD. Tests pass a stub, the game passes Hud.
export interface RoomHud {
  setObjective(text: string): void;
  // Not clickable means the action text is only a hint, like "select a rod".
  setPrompt(
    name: string | null,
    action: string | null,
    clickable: boolean,
  ): void;
  setInventory(names: string[], selected: number): void;
  showMessages(messages: Message[]): void;
  flash(): void;
}

function element(id: string): HTMLElement {
  const found = document.getElementById(id);
  if (!found) {
    throw new Error(`Missing #${id} in index.html`);
  }
  return found;
}

export class Hud implements RoomHud {
  private readonly objective = element("objective");
  private readonly crosshair = element("crosshair");
  private readonly prompt = element("prompt");
  private readonly promptName = element("prompt-name");
  private readonly promptAction = element("prompt-action");
  private readonly inventory = element("inventory");
  private readonly panel = element("lab-bot");
  private readonly flashLayer = element("flash");
  private lastPrompt = "";

  setObjective(text: string) {
    this.objective.textContent = text;
  }

  setPrompt(name: string | null, action: string | null, clickable: boolean) {
    // Called every frame. Touching the DOM only on a change keeps weak PCs from redoing layout.
    const key = `${name}|${action}|${clickable}`;
    if (key === this.lastPrompt) {
      return;
    }
    this.lastPrompt = key;
    this.prompt.hidden = name === null;
    this.crosshair.classList.toggle("active", clickable);
    if (name === null) {
      return;
    }
    this.promptName.textContent = name;
    this.promptAction.textContent =
      action === null ? "" : clickable ? `Klik: ${action}` : action;
  }

  setInventory(names: string[], selected: number) {
    this.inventory.replaceChildren(
      ...names.map((name, i) => {
        const slot = document.createElement("li");
        slot.textContent = name;
        slot.classList.toggle("selected", i === selected);
        return slot;
      }),
    );
  }

  showMessages(messages: Message[]) {
    if (messages.length === 0) {
      return;
    }
    this.panel.replaceChildren(
      ...messages.map((message) => {
        const block = document.createElement("section");
        block.classList.toggle("mistake", message.mistake === true);
        const title = document.createElement("h3");
        title.textContent = message.title;
        const text = document.createElement("p");
        text.textContent = message.text;
        block.append(title, text);
        if (message.formula) {
          const formula = document.createElement("p");
          formula.className = "formula";
          formula.textContent = message.formula;
          block.append(formula);
        }
        return block;
      }),
    );
    this.panel.hidden = false;
  }

  togglePanel() {
    this.panel.hidden = !this.panel.hidden;
  }

  // A short white flash for a discharge or a burned-out bulb.
  flash() {
    this.flashLayer.animate([{ opacity: 0.8 }, { opacity: 0 }], {
      duration: 400,
      easing: "ease-out",
    });
  }
}
