import type { Model } from "@earendil-works/pi-ai";
import type { Problem } from "./page.ts";

export interface ModelSettings {
  baseUrl: string;
  model: string;
}

/** Plain HTTP would show the key to everyone on the way, so it is only for the owner's own network. */
function isPrivate(host: string): boolean {
  return /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|\[::1\])$/.test(host);
}

export function checkSettings(baseUrl: string, model: string): ModelSettings | Problem {
  const url = URL.parse(baseUrl.trim());
  if (url === null || !/^https?:$/.test(url.protocol) || url.username || url.password || url.search || url.hash) return "bad-url";
  if (url.protocol === "http:" && !isPrivate(url.hostname)) return "insecure-url";
  if (model.trim() === "") return "no-model";
  return { baseUrl: url.href.replace(/\/+$/, ""), model: model.trim() };
}

export function modelOf(settings: ModelSettings): Model<"openai-completions"> {
  return {
    id: settings.model,
    name: settings.model,
    api: "openai-completions",
    provider: "owner",
    baseUrl: settings.baseUrl,
    reasoning: false,
    input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 128_000,
    maxTokens: 8_192,
  };
}
