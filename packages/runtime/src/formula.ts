import type { EntryValues } from "./page.ts";

type Part = (values: EntryValues) => number;

export interface Formula {
  /** The fields it needs. */
  fields: string[];
  /** Missing when a value is missing, or for a division by zero. */
  calculate(values: EntryValues): number | undefined;
}

const MAX_LENGTH = 200;

/**
 * Arithmetic with the fields of one entry, such as "{体重} / (1.77 * 1.77)". It is read here and never run as
 * code (ADR 0015). Throws when it is not a formula.
 */
export function parseFormula(text: string): Formula {
  if (text.length > MAX_LENGTH) throw new Error("The formula is too long");
  const tokens = text.match(/\d+(?:\.\d+)?|\{[^{}]+\}|\S/g) ?? [];
  const fields = new Set<string>();
  let next = 0;

  const sum = (): Part => {
    let left = product();
    while (tokens[next] === "+" || tokens[next] === "-") {
      const [a, sign] = [left, tokens[next++] === "+" ? 1 : -1];
      const b = product();
      left = (values) => a(values) + sign * b(values);
    }
    return left;
  };
  const product = (): Part => {
    let left = single();
    while (tokens[next] === "*" || tokens[next] === "/") {
      const [a, divide] = [left, tokens[next++] === "/"];
      const b = single();
      left = (values) => (divide ? a(values) / b(values) : a(values) * b(values));
    }
    return left;
  };
  const single = (): Part => {
    const token = tokens[next++] ?? "";
    if (token === "-") {
      const part = single();
      return (values) => -part(values);
    }
    if (token === "(") {
      const part = sum();
      if (tokens[next++] !== ")") throw new Error("The formula misses a )");
      return part;
    }
    if (/^\d/.test(token)) return () => Number(token);
    if (!token.startsWith("{") || token.length < 3) {
      throw new Error(`The formula cannot have "${token}" there. It has numbers, {field names}, + - * / and ( )`);
    }
    const name = token.slice(1, -1).trim();
    fields.add(name);
    return (values) => {
      const value = values[name];
      return typeof value === "number" ? value : Number.NaN;
    };
  };

  const whole = sum();
  if (next < tokens.length) throw new Error(`The formula cannot have "${tokens[next]}" there. It has numbers, {field names}, + - * / and ( )`);
  return {
    fields: [...fields],
    calculate: (values) => {
      const result = whole(values);
      return Number.isFinite(result) ? Number(result.toFixed(2)) : undefined;
    },
  };
}
