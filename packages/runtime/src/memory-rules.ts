// What may be kept as a memory, checked in code and not only in the prompt (ADR 0010).
// The kinds and the word lists follow AgentHerd (MIT), packages/herder/src/memory.ts.
import type { MemoryKind } from "./page.ts";

export const MEMORY_KINDS: readonly MemoryKind[] = ["profile", "owner", "decision", "person"];
export const MAX_MEMORY = 500;

const LASTING =
  /以后|今后|往后|一直|总是|每次|默认|永远|记住|别再|不要再|都用|都要|都别|always|from now on|remember|never|by default/i;
const SETTLED = /不做|不搞|不要做|别做|不用了|定了|就这么定|决定|一律|统一|别提|不提|不再|don't|do not|settled|decided/i;
const QUESTION = /[?？]\s*$|[吗呢么]\s*$|^(是不是|能不能|要不要|可不可以|会不会)/;
const HYPOTHETICAL = /如果|假如|要是|假设|万一|\bif\b|\bsuppose\b/i;

const SECRETS = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/i,
  /Bearer\s+\S{8,}/i,
  /(?<![\w-])(?:sk-[\w-]{16,}|github_pat_\w{20,}|gh[opsu]_\w{20,}|xox[abpr]-[\w-]{10,}|AKIA[0-9A-Z]{16}|eyJ[\w-]+\.[\w-]+\.[\w-]+)/,
  // A name for a secret, followed by something that looks like one.
  /(?:密码|口令|验证码|密钥|password|passcode|passwd|\bpin\b|api[ _-]?key|token|secret)[^\p{L}\p{N}]{0,3}(?:是|为|is)?[^\p{L}\p{N}]{0,3}(?=[\x21-\x7e]*\d)[\x21-\x7e]{4,}/iu,
];

export const hasSecret = (text: string): boolean => SECRETS.some((pattern) => pattern.test(text));

/** Letters and digits only, so that spaces and punctuation make no difference. */
const plain = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

export const sameWords = (a: string, b: string): boolean => plain(a) === plain(b);

/** Why this may not be kept, or undefined. `typed` is each message the owner typed. */
export function memoryProblem(kind: MemoryKind, text: string, evidence: string, typed: readonly string[]): string | undefined {
  if (!MEMORY_KINDS.includes(kind)) return `kind must be one of ${MEMORY_KINDS.join(", ")}`;
  if (plain(text) === "") return "The text is empty";
  if (text.length > MAX_MEMORY) return `The text is longer than ${MAX_MEMORY} characters`;
  if (hasSecret(text) || hasSecret(evidence)) return "Passwords, keys and codes are never kept";
  const quote = evidence.trim();
  if (plain(quote) === "" || !typed.some((words) => words.includes(quote))) {
    return "evidence must be the owner's own words, copied exactly";
  }
  if (QUESTION.test(quote) || HYPOTHETICAL.test(quote)) return "A question or an if is not something the owner said is true";
  if (kind === "decision" && !LASTING.test(quote) && !SETTLED.test(quote)) {
    return "The owner did not settle this for good, so it is not a decision";
  }
  return undefined;
}

/** Pairs of neighbours for Chinese, which has no spaces, and whole words for the rest. */
function terms(text: string): Set<string> {
  const found = new Set<string>();
  for (const [part] of text.toLowerCase().matchAll(/\p{Script=Han}+|[^\P{L}\p{Script=Han}]+|\p{N}+/gu)) {
    if (!/\p{Script=Han}/u.test(part) || part.length === 1) found.add(part);
    else for (let index = 0; index < part.length - 1; index++) found.add(part.slice(index, index + 2));
  }
  return found;
}

/** The items that share a term with the query, best first; equal ones keep their order. */
export function search<T extends { text: string }>(items: readonly T[], query: string): T[] {
  const wanted = [...terms(query)];
  return items
    .map((item) => {
      const text = item.text.toLowerCase();
      return { item, score: wanted.filter((term) => text.includes(term)).length };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ item }) => item);
}
