import type { SigningView } from "./page.ts";
import type { Store } from "./store.ts";

/** What the phone says when it can sign approvals. */
export const APPROVALS_ABILITY = "approvals/1";

/** As long as the computer waits for a new key. */
const SETUP_MS = 5 * 60_000;
const ANSWER_MS = 20_000;
/** Saved keys, as a list of computers. */
const META = "approval-computers";

type Body = Record<string, unknown>;

export interface ApprovalsOptions {
  store: Store;
  /** Asks Kotlin. Rejects with its reason. */
  native(message: { type: string } & Body): Promise<string>;
  /** Undefined while the phone is in no herd. */
  self(): { herd: string; id: string } | undefined;
  computer(id: string): { name: string; online: boolean } | undefined;
  send(to: string, kind: string, body: Body): void;
  /** The view changed. */
  changed(): void;
  /** Whether the phone can sign has changed. */
  abilityChanged(): void;
}

/**
 * Carries the messages of sensitive approvals between a computer and Kotlin (AgentHerd's ADR 0138).
 * It holds no key and signs nothing: Kotlin shows the text and signs what it showed.
 */
export class PhoneApprovals {
  private readonly options: ApprovalsOptions;
  private able = false;
  private setup: { computer: string; id: string } | undefined;
  private signing: (SigningView & { request?: string }) | undefined;
  private timer: NodeJS.Timeout | undefined;

  constructor(options: ApprovalsOptions) {
    this.options = options;
  }

  /** The owner can set or remove the screen lock at any time. */
  async look(): Promise<void> {
    const able = await this.options.native({ type: "approval.can" }).then((text) => text === "true", () => false);
    if (able === this.able) return;
    this.able = able;
    this.options.abilityChanged();
  }

  can(): boolean {
    return this.able;
  }

  stop(): void {
    this.setup = undefined;
    clearTimeout(this.timer);
  }

  /** Whether that computer has a key of this phone. */
  signs(computer: string): boolean {
    return this.saved().includes(computer);
  }

  view(): SigningView | undefined {
    if (this.signing === undefined) return undefined;
    const { computer, item, state, why } = this.signing;
    return { computer, item, state, why };
  }

  /** Deletes the keys for computers that are not paired any more. */
  keepOnly(computers: readonly string[]): void {
    const kept = this.saved().filter((id) => computers.includes(id));
    if (kept.length === this.saved().length) return;
    this.save(kept);
    void this.options.native({ type: "approval.keep", computers: kept });
  }

  /** The owner wants to allow one. The computer sends the text for the card. */
  open(computer: string, item: string): void {
    if (this.signing !== undefined && this.signing.state !== "ended") return;
    this.signing = { computer, item, state: "opening", why: "" };
    if (this.options.computer(computer)?.online !== true) return this.end("offline");
    this.options.send(computer, "approval.open", { item });
    this.wait("silent");
    this.options.changed();
  }

  /** Runs in the transaction that notes the message, so the work comes after it. */
  receive(from: string, kind: string, at: number, body: Body): void {
    if (!kind.startsWith("approval.")) return;
    void Promise.resolve()
      .then(() => this.hear(from, kind, at, body))
      .catch((error: Error) => {
        if (this.signing?.computer === from && this.signing.state !== "ended") this.end(error.message);
      });
  }

  private async hear(from: string, kind: string, at: number, body: Body): Promise<void> {
    const { native, send } = this.options;
    const { setup } = this;
    if (kind === "approval.key-wanted" && typeof body.setup === "string") {
      // An old one from the server would replace a key that is in use.
      if (Math.abs(Date.now() - at) > SETUP_MS) return;
      const mine = { computer: from, id: body.setup };
      this.setup = mine;
      const made = JSON.parse(await native({ type: "approval.key", computer: from })) as { key: string; commit: string };
      if (this.setup === mine) send(from, "approval.key", { setup: mine.id, ...made });
    } else if (kind === "approval.key-random" && typeof body.random === "string") {
      const self = this.options.self();
      if (setup === undefined || setup.computer !== from || setup.id !== body.setup || self === undefined) return;
      const name = this.options.computer(from)?.name ?? "";
      const random = await native({ type: "approval.digits", herd: self.herd, computer: from, phone: self.id, name, random: body.random });
      if (this.setup === setup) send(from, "approval.key-reveal", { setup: setup.id, random });
    } else if (kind === "approval.key-done") {
      if (setup === undefined || setup.computer !== from || setup.id !== body.setup) return;
      this.setup = undefined;
      const others = this.saved().filter((id) => id !== from);
      this.save(body.saved === true ? [...others, from] : others);
      this.options.changed();
      await native({ type: "approval.end" });
    } else if (kind === "approval.request") {
      await this.show(from, body);
    } else if (kind === "approval.done" && typeof body.result === "string") {
      const now = this.signing;
      if (now?.computer !== from || (now.request === undefined ? now.item !== body.item : now.request !== body.request)) return;
      if (body.result === "off") this.save(this.saved().filter((id) => id !== from));
      this.end(body.result);
    }
  }

  private async show(from: string, { request, item, text, until }: Body): Promise<void> {
    const now = this.signing;
    const self = this.options.self();
    if (now?.computer !== from || now.item !== item || now.state !== "opening" || self === undefined) return;
    if (typeof request !== "string" || typeof text !== "string" || typeof until !== "number") return;
    clearTimeout(this.timer);
    now.request = request;
    now.state = "card";
    this.options.changed();
    let signature: string;
    try {
      signature = await this.options.native({ type: "approval.ask", herd: self.herd, computer: from, phone: self.id, item, request, until, text });
    } catch (error) {
      const why = (error as Error).message;
      if (why === "no-key") this.save(this.saved().filter((id) => id !== from));
      if (this.signing === now) this.end(why);
      return;
    }
    if (this.signing !== now) return;
    // A signature is never kept for later.
    if (this.options.computer(from)?.online !== true) return this.end("offline");
    this.options.send(from, "approval.signed", { request, signature });
    now.state = "checking";
    // The computer may have done it all the same; a late answer still counts.
    this.wait("unsure");
    this.options.changed();
  }

  private wait(why: string): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.end(why), ANSWER_MS);
  }

  private end(why: string): void {
    clearTimeout(this.timer);
    if (this.signing === undefined) return;
    this.signing.state = "ended";
    this.signing.why = why;
    this.options.changed();
  }

  private saved(): string[] {
    return JSON.parse(this.options.store.meta(META) ?? "[]") as string[];
  }

  private save(computers: string[]): void {
    this.options.store.setMeta(META, JSON.stringify(computers));
  }
}
