import type { Prepared, ToolCall, ToolDeclaration, ToolOutcome, ToolSource } from "@pokebuddy/tools";
import type { PhoneDevices } from "./devices.ts";
import type { Store } from "./store.ts";
import type { FolderPlace } from "./tasks.ts";

/** The pipeline has checked them against the declarations. */
interface FindInput {
  name: string;
}
interface StartInput {
  computer: string;
  folder: string;
  title: string;
  words: string;
  context?: string;
}

export interface ComputerSourceOptions {
  store: Store;
  declarations: ToolDeclaration[];
  /** The safety gate asks the owner. */
  ask(call: ToolCall, question: string): Promise<Prepared>;
  devices: Pick<PhoneDevices, "canGive" | "find" | "place" | "give">;
}

const line = ({ computer, name, online, folder, label, project }: FolderPlace): string =>
  `- computer [${computer}] "${name}" (${online ? "online" : "offline, the task would wait up to 24 hours"}), folder [${folder}] ${label}, project "${project}"`.replace(/\s+/g, " ");

/** Lets the Herder give work to a computer. What it does there is decided by that computer (ADR 0012). */
export class ComputerSource implements ToolSource {
  private readonly options: ComputerSourceOptions;

  constructor(options: ComputerSourceOptions) {
    this.options = options;
  }

  /** Nothing until a computer allows this phone, so the model does not offer what cannot work. */
  list(): ToolDeclaration[] {
    return this.options.devices.canGive() ? this.options.declarations : [];
  }

  async prepare(call: ToolCall): Promise<Prepared> {
    const { ask, devices, store } = this.options;
    if (call.tool === "computer.find") {
      const { name } = call.input as FindInput;
      return ask(call, name);
    }
    const { computer, folder, title, words, context } = call.input as StartInput;
    const place = devices.place(computer, folder);
    if (place === undefined) return { ok: false, reason: "There is no such folder on a computer that allows this phone. Use computer_find" };
    const conversation = store.newestConversation();
    const typed = conversation === null ? [] : store.wordsAfter(conversation, 0).filter(({ role }) => role === "owner");
    if (words.trim() === "" || !typed.some(({ text }) => text.includes(words.trim()))) {
      return { ok: false, reason: "words must be copied exactly from one message of the owner" };
    }
    const lines = [title, `${place.name} · ${place.label}`];
    if (!place.online) lines.push("这台电脑不在线，24 小时内上线才会开始。");
    lines.push("", words.trim());
    if (context !== undefined) lines.push("", `主管的补充：${context}`);
    return ask(call, lines.join("\n"));
  }

  async run({ tool, input }: ToolCall): Promise<ToolOutcome> {
    const { devices } = this.options;
    if (tool === "computer.find") {
      const { name } = input as FindInput;
      const { places, silent } = await devices.find(name);
      const lines = places.map(line);
      if (silent.length > 0) lines.push(`These computers could not be asked now: ${silent.join(", ")}`);
      return { ok: true, text: lines.join("\n") || "No computer has a project with this name" };
    }
    const { computer, folder, title, words, context } = input as StartInput;
    // It may have changed while the card was open.
    const place = devices.place(computer, folder);
    if (place === undefined) return { ok: false, text: "The computer does not allow this phone any more" };
    const id = devices.give(computer, { type: "start", folder, title, words: words.trim(), ...(context === undefined ? {} : { context }) });
    return {
      ok: true,
      text: place.online
        ? `Sent to "${place.name}". It has not started yet. The chat shows the owner how it goes`
        : `"${place.name}" is offline, so nothing has reached it. The task starts if it comes online within 24 hours. The chat shows the owner how it goes`,
      shows: { kind: "command", id },
    };
  }
}
