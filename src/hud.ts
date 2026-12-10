import type { Message } from "./levels/room1Logic";

export interface InventorySlot {
  // Tells the slots apart between calls.
  id: string;
  name: string;
  icon: string;
}

// What a room shows on the HUD. Tests pass a stub, the game passes Hud.
export interface RoomHud {
  setObjective(task: string, goal: string): void;
  // The task card the player opens with H.
  setReference(message: Message): void;
  // Not clickable means the action text is only a hint, like "select a rod".
  setPrompt(
    name: string | null,
    action: string | null,
    clickable: boolean,
  ): void;
  setInventory(slots: InventorySlot[], selected: number): void;
  panelShown(): boolean;
  showMessages(messages: Message[]): void;
  flash(): void;
}

// Seconds a Lab-Bot message stays: a moment to notice it, then time to read
// it at about 2.5 words per second.
function readingTime(messages: Message[]): number {
  const text = messages.map((m) => `${m.text} ${m.formula ?? ""}`).join(" ");
  return 3 + text.split(/\s+/).length / 2.5;
}

const SLOT_ANIMATION: KeyframeAnimationOptions = {
  duration: 250,
  easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
};
// A slot squeezed to nothing: items grow out of this into the bar and shrink
// back into it when used up, so the other slots slide instead of jumping.
const COLLAPSED: Keyframe = {
  width: "0px",
  padding: "0px",
  borderWidth: "0px",
  margin: "0px",
  opacity: 0,
};

function element(id: string): HTMLElement {
  const found = document.getElementById(id);
  if (!found) {
    throw new Error(`Missing #${id} in index.html`);
  }
  return found;
}

export class Hud implements RoomHud {
  private readonly objectiveTask = element("objective-task");
  private readonly objectiveGoal = element("objective-goal");
  private readonly crosshair = element("crosshair");
  private readonly prompt = element("prompt");
  private readonly promptName = element("prompt-name");
  private readonly promptAction = element("prompt-action");
  private readonly inventory = element("inventory-slots");
  private readonly inventoryName = element("inventory-name");
  private readonly panel = element("lab-bot");
  private readonly flashLayer = element("flash");
  private lastPrompt = "";
  private reference: Message | null = null;
  private lastMessages: Message[] = [];
  // Opened with H: stays until H again. Otherwise messages hide by themselves.
  private pinned = false;
  private hideIn = 0;

  setObjective(task: string, goal: string) {
    this.objectiveTask.textContent = task;
    if (goal === this.objectiveGoal.textContent) {
      return;
    }
    this.objectiveGoal.textContent = goal;
    // A new goal flashes yellow, so the player notices it changed.
    this.objectiveGoal.animate(
      [
        { opacity: 0, transform: "translateX(-0.5rem)", color: "#f2b705" },
        { opacity: 1, transform: "none", color: "#f2b705", offset: 0.3 },
        {},
      ],
      { duration: 1500, easing: "ease-out" },
    );
  }

  setReference(message: Message) {
    this.reference = message;
  }

  // Called every frame while playing.
  update(dt: number) {
    if (this.pinned || !this.panelShown()) {
      return;
    }
    this.hideIn -= dt;
    if (this.hideIn <= 0) {
      this.panel.classList.remove("shown");
    }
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

  // Slots are kept between calls, not rebuilt, so their size can ease from
  // one selection to the next (transitions in style.css).
  setInventory(slots: InventorySlot[], selected: number) {
    const ids = slots.map((slot) => slot.id);
    for (const li of this.slots()) {
      if (!ids.includes(li.dataset.id ?? "")) {
        this.removeSlot(li);
      }
    }
    slots.forEach((slot, i) => {
      const kept = this.slots();
      const li =
        kept.find((li) => li.dataset.id === slot.id) ??
        this.addSlot(slot, kept[i] ?? null);
      const icon = li.querySelector("img");
      if (icon) {
        icon.alt = slot.name;
      }
      const distance = Math.abs(i - selected);
      li.classList.toggle("selected", distance === 0);
      li.classList.toggle("near", distance === 1);
    });

    const name = slots[selected]?.name ?? "";
    if (name !== this.inventoryName.textContent) {
      this.inventoryName.textContent = name;
      this.inventoryName.animate(
        [{ opacity: 0, transform: "translateY(4px)" }, {}],
        SLOT_ANIMATION,
      );
    }
  }

  // Slots on the bar, without the ones shrinking away.
  private slots(): HTMLLIElement[] {
    return Array.from(
      this.inventory.querySelectorAll<HTMLLIElement>("li:not(.leaving)"),
    );
  }

  private addSlot(
    slot: InventorySlot,
    before: HTMLLIElement | null,
  ): HTMLLIElement {
    const li = document.createElement("li");
    li.dataset.id = slot.id;
    const image = document.createElement("img");
    image.src = slot.icon;
    li.append(image);
    this.inventory.insertBefore(li, before);
    li.animate([COLLAPSED, {}], SLOT_ANIMATION);
    return li;
  }

  private removeSlot(li: HTMLLIElement) {
    li.classList.add("leaving");
    const shrink = li.animate([{}, COLLAPSED], {
      ...SLOT_ANIMATION,
      fill: "forwards",
    });
    shrink.onfinish = () => {
      li.remove();
    };
  }

  showMessages(messages: Message[]) {
    if (messages.length === 0) {
      return;
    }
    this.lastMessages = messages;
    this.pinned = false;
    this.hideIn = readingTime(messages);
    this.renderPanel(messages);
  }

  // H shows the task card and the last messages again, until H is pressed again.
  // On a message that is showing, H closes it.
  panelShown(): boolean {
    return this.panel.classList.contains("shown");
  }

  togglePanel() {
    if (this.panelShown()) {
      this.pinned = false;
      this.panel.classList.remove("shown");
      return;
    }
    this.pinned = true;
    const card = this.reference ? [this.reference] : [];
    this.renderPanel([...card, ...this.lastMessages]);
  }

  private renderPanel(messages: Message[]) {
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
    this.panel.classList.add("shown");
  }

  // A short white flash for a discharge or a burned-out bulb.
  flash() {
    this.flashLayer.animate([{ opacity: 0.8 }, { opacity: 0 }], {
      duration: 400,
      easing: "ease-out",
    });
  }
}
