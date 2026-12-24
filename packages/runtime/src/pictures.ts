import { mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import type { ImageContent, UserMessage } from "@earendil-works/pi-ai";
import type { ChatMessage } from "./store.ts";

/** For one message. Kotlin has the same number. */
export const MAX_PICTURES = 4;
/** How many of the newest ones go to the model. Each costs as much as a page of text, in every request. */
const MAX_SENT = 8;
const DAY = 86_400_000;
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** The picture ids in a message. In a saved message `data` is the id; the picture itself is a file (ADR 0018). */
export const picturesOf = (message: ChatMessage | undefined): string[] =>
  message?.role !== "user" || typeof message.content === "string" ? [] : message.content.flatMap((part) => (part.type === "image" ? [part.data] : []));

/** The content of a saved message, from the owner's words and the ids of the pictures. */
export const contentOf = (text: string, pictures: readonly string[]): UserMessage["content"] =>
  pictures.length === 0
    ? text
    : [...pictures.map((id): ImageContent => ({ type: "image", data: id, mimeType: "image/jpeg" })), ...(text === "" ? [] : [{ type: "text" as const, text }])];

/** The owner's pictures, as Kotlin made them: small JPEGs without the place and time a camera adds. */
export class Pictures {
  private readonly folder: string;

  constructor(folder: string) {
    this.folder = folder;
    mkdirSync(folder, { recursive: true });
  }

  /** Throws for an id that could lead out of the folder. */
  path(id: string): string {
    if (!ID.test(id)) throw new Error("This is not a picture");
    return join(this.folder, `${id}.jpg`);
  }

  has(id: string): boolean {
    return ID.test(id) && statSync(this.path(id), { throwIfNoEntry: false }) !== undefined;
  }

  remove(ids: Iterable<string>): void {
    for (const id of ids) if (ID.test(id)) rmSync(this.path(id), { force: true });
  }

  /** Removes what was picked or shared but never sent. */
  tidy(used: ReadonlySet<string>): void {
    for (const name of readdirSync(this.folder)) {
      const path = join(this.folder, name);
      if (!used.has(name.replace(/\.jpg$/, "")) && statSync(path).mtimeMs < Date.now() - DAY) rmSync(path, { force: true });
    }
  }

  /** The messages with the newest pictures in them. Words take the place of the others. */
  load(messages: readonly ChatMessage[]): ChatMessage[] {
    let left = MAX_SENT;
    return messages
      .toReversed()
      .map((message): ChatMessage => {
        if (message.role !== "user" || typeof message.content === "string") return message;
        const content = message.content.map((part) => {
          if (part.type !== "image") return part;
          if (left === 0 || !this.has(part.data)) return { type: "text" as const, text: "(A picture the owner sent earlier. You cannot see it any more.)" };
          left -= 1;
          return { ...part, data: readFileSync(this.path(part.data), "base64") };
        });
        return { ...message, content };
      })
      .toReversed();
  }
}

/** Whether a service refused the request because the model cannot see. Services have no code for it. */
export const cannotSee = (reason: string): boolean =>
  /image|vision|multi-?modal|图片|图像|视觉/i.test(reason) && !/too (large|big|many|long)|exceed|resolution|pixel|过大|过多|超过/i.test(reason);
