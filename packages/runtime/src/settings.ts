import type { Model } from "@earendil-works/pi-ai";
import type { ModelApi, Problem, ServiceAddress } from "./page.ts";

export interface ModelSettings extends ServiceAddress {
  model: string;
}

/** Plain HTTP would show the key to everyone on the way, so it is only for the owner's own network. */
function isPrivate(host: string): boolean {
  return /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|\[::1\])$/.test(host);
}

export function checkAddress({ api, baseUrl }: ServiceAddress): ServiceAddress | Problem {
  const url = URL.parse(baseUrl.trim());
  if (url === null || !/^https?:$/.test(url.protocol) || url.username || url.password || url.search || url.hash) return "bad-url";
  if (url.protocol === "http:" && !isPrivate(url.hostname)) return "insecure-url";
  const base = url.href.replace(/\/+$/, "");
  // The Anthropic client adds /v1 itself.
  return { api, baseUrl: api === "anthropic-messages" ? base.replace(/\/v1$/, "") : base };
}

export function checkSettings(address: ServiceAddress, model: string): ModelSettings | Problem {
  const checked = checkAddress(address);
  if (typeof checked === "string") return checked;
  if (model.trim() === "") return "no-model";
  return { ...checked, model: model.trim() };
}

export function modelOf(settings: ModelSettings): Model<ModelApi> {
  return {
    id: settings.model,
    name: settings.model,
    api: settings.api,
    provider: "owner",
    baseUrl: settings.baseUrl,
    reasoning: false,
    input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 128_000,
    maxTokens: 8_192,
    // Services that copy Anthropic's API may refuse its newer request fields.
    ...(settings.api === "anthropic-messages" && new URL(settings.baseUrl).hostname !== "api.anthropic.com"
      ? { compat: { supportsEagerToolInputStreaming: false, supportsLongCacheRetention: false } }
      : {}),
  };
}

/** The ids of the models the service offers. Throws with the reason. */
export async function listModels({ api, baseUrl }: ServiceAddress, key: string): Promise<string[]> {
  const anthropic = api === "anthropic-messages";
  const auth: Record<string, string> = key === "" ? {} : anthropic ? { "x-api-key": key } : { authorization: `Bearer ${key}` };
  const response = await fetch(anthropic ? `${baseUrl}/v1/models?limit=1000` : `${baseUrl}/models`, {
    headers: { accept: "application/json", ...auth, ...(anthropic ? { "anthropic-version": "2023-06-01" } : {}) },
    // A redirect could carry the key to another service.
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`HTTP ${response.status} ${text.replace(/\s+/g, " ").slice(0, 200)}`);
  const { data } = JSON.parse(text) as { data?: { id: string }[] };
  if (!Array.isArray(data)) throw new Error("The answer is not a list of models");
  return data.map(({ id }) => id).sort();
}
