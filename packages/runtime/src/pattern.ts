// Finds values in a message with a pattern such as "消费*{金额}元" (ADR 0017). It is no regular expression:
// the model writes the pattern and strangers write the messages, so the work must stay small for both.
import type { TrackerField } from "./page.ts";

type Part = { kind: "words"; text: string } | { kind: "gap" } | { kind: "number" | "text"; name: string };

const MAX_PATTERN = 200;
const MAX_MESSAGE = 1_000;
/** How much a gap or a text may cover. */
const MAX_GAP = 60;
const NUMBER = /\d+(?:,\d{3})*(?:\.\d+)?/y;

/** Wide digits and signs become plain ones, and any space is one space. */
export const plainText = (text: string): string => text.normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, MAX_MESSAGE);

export interface Pattern {
  fields: string[];
  /** The values of the fields, or undefined when the message does not fit. */
  match(message: string): Record<string, number | string> | undefined;
}

function parse(pattern: string, fields: TrackerField[]): Part[] {
  if (pattern.length > MAX_PATTERN) throw new Error(`A pattern has at most ${MAX_PATTERN} characters`);
  const parts = plainText(pattern)
    .split(/(\*+|\{[^{}]*\})/)
    .filter((piece) => piece !== "")
    .map((piece): Part => {
      if (piece.startsWith("*")) return { kind: "gap" };
      if (!/^\{.*\}$/.test(piece)) return { kind: "words", text: piece };
      const name = piece.slice(1, -1).trim();
      const field = fields.find((candidate) => plainText(candidate.name) === name);
      if (field === undefined || field.formula !== undefined) throw new Error(`The tracker has no field "${name}" to fill in`);
      if (field.type !== "number" && field.type !== "text") throw new Error(`"${name}" is a ${field.type}; only numbers and texts are read from a message`);
      return { kind: field.type, name: field.name };
    });
  const words = parts.map((part) => (part.kind === "words" ? part.text : "")).join("");
  if (words.replace(/[^\p{L}\p{N}]/gu, "").length < 2) throw new Error("A pattern needs at least two letters of fixed words, or it fits everything");
  const names = parts.flatMap((part) => ("name" in part ? [part.name] : []));
  if (new Set(names).size !== names.length) throw new Error("A field is twice in the pattern");
  parts.forEach((part, index) => {
    const next = parts[index + 1];
    if (part.kind === "text" && next !== undefined && next.kind !== "words") throw new Error(`Fixed words must follow {${part.name}}`);
    if (part.kind === "gap" && next?.kind === "text") throw new Error(`Fixed words must stand before {${next.name}}`);
  });
  return parts;
}

export function parsePattern(pattern: string, fields: TrackerField[]): Pattern {
  const parts = parse(pattern, fields);
  const match = (message: string) => {
    const text = plainText(message);
    /** Places from which the rest does not fit, so that none is tried twice. */
    const failed = new Set<number>();
    const values: Record<string, number | string> = {};

    const rest = (index: number, at: number): boolean => {
      const part = parts[index];
      if (part === undefined) return true;
      const key = index * (MAX_MESSAGE + 1) + at;
      if (failed.has(key)) return false;
      if (fits(part, index, at)) return true;
      failed.add(key);
      return false;
    };

    const fits = (part: Part, index: number, at: number): boolean => {
      if (part.kind === "words") return text.startsWith(part.text, at) && rest(index + 1, at + part.text.length);
      if (part.kind === "number") {
        // Not in the middle of a longer number. A comma may also stand between two numbers.
        const before = text.slice(Math.max(0, at - 2), at);
        if (/\d\.?$/.test(before) || (/\d,$/.test(before) && /^\d{3}(?!\d)/.test(text.slice(at, at + 4)))) return false;
        NUMBER.lastIndex = at;
        const [number] = NUMBER.exec(text) ?? [];
        if (number === undefined || !rest(index + 1, at + number.length)) return false;
        values[part.name] = Number(number.replaceAll(",", ""));
        return true;
      }
      const last = Math.min(text.length, at + MAX_GAP);
      if (part.kind === "text" && index === parts.length - 1) {
        const value = text.slice(at, last).trim();
        if (value !== "") values[part.name] = value;
        return value !== "";
      }
      for (let end = at; end <= last; end++) {
        const value = text.slice(at, end).trim();
        if (part.kind === "text" && value === "") continue;
        if (!rest(index + 1, end)) continue;
        if (part.kind === "text") values[part.name] = value;
        return true;
      }
      return false;
    };

    for (let start = 0; start < text.length; start++) if (rest(0, start)) return values;
    return undefined;
  };
  return { fields: parts.flatMap((part) => ("name" in part ? [part.name] : [])), match };
}
