import type { Model } from "@earendil-works/pi-ai";
import type { ModelApi, Problem, SavedService, ServiceAddress } from "./page.ts";
import type { Store } from "./store.ts";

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

const same = (a: ServiceAddress, b: ServiceAddress): boolean => a.api === b.api && a.baseUrl === b.baseUrl;

const modelKey = ({ api, baseUrl, model }: ModelSettings): string => [api, baseUrl, model].join(" ");

/** The service in its other API. OpenAI addresses mostly end in /v1, and Anthropic ones never do. */
export function switched({ api, baseUrl, other }: SavedService): ServiceAddress {
  return api === "anthropic-messages"
    ? { api: "openai-completions", baseUrl: other ?? `${baseUrl}/v1` }
    : { api: "anthropic-messages", baseUrl: other ?? baseUrl.replace(/\/v1$/, "") };
}

/** The services the owner saved, and the model in use. Addresses are checked before they come here. */
export class Services {
  private readonly store: Store;

  constructor(store: Store) {
    this.store = store;
  }

  current(): ModelSettings | undefined {
    const json = this.store.meta("model");
    return json ? ({ api: "openai-completions", ...JSON.parse(json) } as ModelSettings) : undefined;
  }

  list(): SavedService[] {
    const json = this.store.meta("services");
    if (json !== undefined) return JSON.parse(json) as SavedService[];
    // Before there could be several.
    const current = this.current();
    return current === undefined ? [] : [{ api: current.api, baseUrl: current.baseUrl, models: [current.model] }];
  }

  add({ api, baseUrl }: ServiceAddress, model?: string): void {
    const services = this.list();
    let service = services.find((saved) => same(saved, { api, baseUrl }));
    if (service === undefined) services.push((service = { api, baseUrl, models: [] }));
    if (model !== undefined && !service.models.includes(model)) service.models.push(model);
    this.save(services);
    if (model !== undefined && this.current() === undefined) this.use({ api, baseUrl, model });
  }

  use(settings: ModelSettings): void {
    this.store.setMeta("model", JSON.stringify(settings));
    this.add(settings, settings.model);
  }

  /** Models that refused a picture. Services do not say it in their lists. */
  private blind(): string[] {
    return JSON.parse(this.store.meta("blind") ?? "[]") as string[];
  }

  sees(settings: ModelSettings): boolean {
    return !this.blind().includes(modelKey(settings));
  }

  setSees(settings: ModelSettings, on: boolean): void {
    if (on === this.sees(settings)) return;
    const key = modelKey(settings);
    this.store.setMeta("blind", JSON.stringify(on ? this.blind().filter((other) => other !== key) : [...this.blind(), key]));
  }

  /** Its models stay, and so does its use. When the owner saved it in both APIs, both stay as they are. */
  switch(address: ServiceAddress): ServiceAddress {
    const services = this.list();
    const service = services.find((saved) => same(saved, address));
    if (service === undefined) return address;
    const next = switched(service);
    if (services.some((saved) => same(saved, next))) return next;
    this.save(services.map((saved) => (saved === service ? { ...next, models: service.models, other: service.baseUrl } : saved)));
    const current = this.current();
    if (current !== undefined && same(current, address)) this.store.setMeta("model", JSON.stringify({ ...next, model: current.model }));
    return next;
  }

  /** Without a model the whole service goes. When it was in use, the next one takes its place. */
  remove(address: ServiceAddress, model?: string): void {
    const services = this.list()
      .filter((saved) => model !== undefined || !same(saved, address))
      .map((saved) => (same(saved, address) ? { ...saved, models: saved.models.filter((name) => name !== model) } : saved));
    this.save(services);
    const current = this.current();
    if (current === undefined || !same(current, address) || (model !== undefined && model !== current.model)) return;
    const next = services.find((saved) => same(saved, address) && saved.models.length > 0) ?? services.find((saved) => saved.models.length > 0);
    const name = next?.models[0];
    this.store.setMeta("model", next === undefined || name === undefined ? "" : JSON.stringify({ api: next.api, baseUrl: next.baseUrl, model: name }));
  }

  private save(services: SavedService[]): void {
    this.store.setMeta("services", JSON.stringify(services));
  }
}

/** Without `sees`, words take the place of pictures. */
export function modelOf(settings: ModelSettings, sees = true): Model<ModelApi> {
  return {
    id: settings.model,
    name: settings.model,
    api: settings.api,
    provider: "owner",
    baseUrl: settings.baseUrl,
    reasoning: false,
    input: sees ? ["text", "image"] : ["text"],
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
