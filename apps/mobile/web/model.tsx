import type { ModelApi, ServiceAddress, ServiceView, SettingsView } from "@pokebuddy/runtime/page";
import { Fragment, useEffect, useState } from "react";
import { send } from "./runtime.ts";
import { DeleteSheet, Header, Icon, Sheet, Tile } from "./ui.tsx";

interface Preset extends ServiceAddress {
  name: string;
}

const CUSTOM: Preset = { name: "自定义", api: "openai-completions", baseUrl: "" };
const OPENAI: Preset = { name: "OpenAI", api: "openai-completions", baseUrl: "https://api.openai.com/v1" };
const PRESETS: Preset[] = [
  OPENAI,
  { name: "Anthropic", api: "anthropic-messages", baseUrl: "https://api.anthropic.com" },
  { name: "DeepSeek", api: "openai-completions", baseUrl: "https://api.deepseek.com" },
  { name: "通义千问", api: "openai-completions", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1" },
  { name: "Kimi", api: "openai-completions", baseUrl: "https://api.moonshot.cn/v1" },
  { name: "智谱", api: "openai-completions", baseUrl: "https://open.bigmodel.cn/api/paas/v4" },
  { name: "OpenRouter", api: "openai-completions", baseUrl: "https://openrouter.ai/api/v1" },
  CUSTOM,
];
const APIS: [ModelApi, string, string][] = [
  ["openai-completions", "OpenAI 兼容", "https://api.example.com/v1"],
  ["anthropic-messages", "Anthropic 兼容", "https://api.example.com"],
];

const same = (a: ServiceAddress, b: ServiceAddress) => a.api === b.api && a.baseUrl === b.baseUrl;

const presetOf = (address: ServiceAddress): Preset => PRESETS.find((preset) => same(preset, address)) ?? CUSTOM;

/** The name of a provider, or the host of another service. */
export function titleOf(address: ServiceAddress): string {
  const preset = presetOf(address);
  return preset === CUSTOM ? (/^https?:\/\/([^/]+)/.exec(address.baseUrl)?.[1] ?? address.baseUrl) : preset.name;
}

const apiName = (api: ModelApi): string => APIS.find(([value]) => value === api)?.[1] ?? "";
/** Services on the owner's network may need no key. */
const lacksKey = (service: SettingsView["services"][number]): boolean => !service.hasKey && presetOf(service) !== CUSTOM;
/** One address may offer both APIs. */
const kindOf = (address: ServiceAddress): string[] => (presetOf(address) === CUSTOM ? [apiName(address.api)] : []);
const pathOf = ({ api, baseUrl }: ServiceAddress): string => `#service/${api}/${encodeURIComponent(baseUrl)}`;

const Letter = ({ of }: { of: Preset }) => (of === CUSTOM ? <Tile name="model" /> : <i className="tile" aria-hidden="true">{of.name[0]}</i>);

/** Every model the owner added, by service. */
export function ModelPicker({ settings, onClose }: { settings: SettingsView; onClose: () => void }) {
  return (
    <Sheet title="选择模型" onClose={onClose}>
      {(close) => (
        <>
          <div className="choices">
            {settings.services.map((service) => (
              <Fragment key={pathOf(service)}>
                {service.models.length > 0 && <h3>{[titleOf(service), ...kindOf(service)].join(" · ")}</h3>}
                {service.models.map((model) => {
                  const used = same(service, settings) && model === settings.model;
                  return (
                    <button
                      key={model}
                      type="button"
                      className="line"
                      aria-pressed={used}
                      onClick={() => close(() => used || send({ name: "model.use", api: service.api, baseUrl: service.baseUrl, model }))}
                    >
                      <span>
                        {model}
                        {lacksKey(service) && <small>没有 API Key</small>}
                      </span>
                      {used && <Icon name="check" />}
                    </button>
                  );
                })}
              </Fragment>
            ))}
          </div>
          <button type="button" className="quiet" onClick={() => close(() => (location.hash = "model"))}>
            管理模型服务
          </button>
        </>
      )}
    </Sheet>
  );
}

/** The services the owner saved. */
export function Services({ settings }: { settings: SettingsView }) {
  const { services } = settings;
  const [adding, setAdding] = useState(false);
  return (
    <>
      <Header title="模型服务" />
      <main>
        <p className="lead">可以添加多个服务，在聊天页顶部切换。对话只会发给正在使用的那个。</p>
        {services.length > 0 && (
          <div className="group">
            {services.map((service) => (
              <a key={pathOf(service)} className="line" href={pathOf(service)}>
                <Letter of={presetOf(service)} />
                <span>
                  {titleOf(service)}
                  <small>{[...kindOf(service), service.models.join("、") || "还没有选模型", ...(lacksKey(service) ? ["没有 API Key"] : [])].join(" · ")}</small>
                </span>
                {settings.model !== "" && same(service, settings) && <em className="allow">使用中</em>}
                <Icon name="next" />
              </a>
            ))}
          </div>
        )}
        <button type="button" className={services.length === 0 ? "primary" : "quiet"} onClick={() => setAdding(true)}>
          添加服务
        </button>
      </main>
      {adding && (
        <Sheet title="添加服务" onClose={() => setAdding(false)}>
          {(close) => (
            <div className="choices">
              {PRESETS.map((item) => (
                <button key={item.name} type="button" className="line" onClick={() => close(() => (location.hash = pathOf(item)))}>
                  <Letter of={item} />
                  <span>
                    {item.name}
                    {item === CUSTOM && <small>OpenAI 或 Anthropic 兼容接口</small>}
                  </span>
                  {services.some((service) => same(service, item)) && <em>已添加</em>}
                </button>
              ))}
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}

/** More would make the page slow. The search finds the rest. */
const MAX_ROWS = 60;

/** One service. `path` is its API and its address; the address is empty for a new one of the owner's own. */
export function ServicePage({ path, settings, service }: { path: string; settings: SettingsView; service: ServiceView | undefined }) {
  const cut = path.indexOf("/");
  const [api, setApi] = useState(path.slice(0, cut) as ModelApi);
  const [baseUrl, setBaseUrl] = useState(() => decodeURIComponent(path.slice(cut + 1)));
  const [words, setWords] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [typed, setTyped] = useState(path.slice(cut + 1) === "");
  const address = { api, baseUrl };
  const known = service !== undefined && same(service.address, address) ? service : undefined;
  const saved = settings.services.find((item) => same(item, known?.tidy ?? address));
  const empty = baseUrl.trim() === "";

  const open = (next: ServiceAddress) => {
    if (next.baseUrl.trim() !== "") send({ name: "service.open", api: next.api, baseUrl: next.baseUrl });
  };
  useEffect(() => open(address), []);

  const switchApi = ({ switched }: SettingsView["services"][number]) => {
    send({ name: "service.switch", ...address });
    setTyped(false);
    setApi(switched.api);
    setBaseUrl(switched.baseUrl);
    // The same page, so the back button does not stop at the old address.
    history.replaceState(history.state, "", pathOf(switched));
  };

  const added = saved?.models ?? [];
  const wish = words.trim();
  const all = [...new Set([...added, ...(known?.models ?? [])])];
  const shown = all.filter((model) => model.toLowerCase().includes(wish.toLowerCase()));
  const listing = known?.state === "listing";
  // The key comes first, and then the list by itself.
  const waits = presetOf(address) !== CUSTOM && known?.hasKey !== true && all.length === 0;
  return (
    <>
      <Header title={typed && saved === undefined ? "自定义服务" : titleOf(address)} />
      <main>
        <div className="group">
          {typed && saved === undefined ? (
            <div className="form">
              <div className="switcher" role="group" aria-label="接口格式">
                {APIS.map(([value, name]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={api === value}
                    onClick={() => {
                      setApi(value);
                      open({ api: value, baseUrl });
                    }}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <label>
                服务地址
                <input
                  type="url"
                  placeholder={APIS.find(([value]) => value === api)?.[2]}
                  value={baseUrl}
                  autoCapitalize="none"
                  enterKeyHint="go"
                  onChange={(event) => setBaseUrl(event.target.value)}
                  onBlur={() => open(address)}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" || empty) return;
                    // The keyboard covers the button below, so it goes away and the list comes by itself.
                    event.currentTarget.blur();
                    send({ name: "models.list", ...address });
                  }}
                />
              </label>
            </div>
          ) : saved !== undefined && presetOf(address) === CUSTOM ? (
            <div className="form">
              <div className="switcher" role="group" aria-label="接口格式">
                {APIS.map(([value, name]) => (
                  <button key={value} type="button" aria-pressed={api === value} onClick={() => api === value || switchApi(saved)}>
                    {name}
                  </button>
                ))}
              </div>
              <p>{saved.baseUrl}</p>
            </div>
          ) : (
            <div className="line">
              <Letter of={presetOf(address)} />
              <span>
                {apiName(api)}
                <small>{baseUrl}</small>
              </span>
            </div>
          )}
          <button type="button" className="line" disabled={empty} onClick={() => send({ name: "key.edit", ...address })}>
            <Tile name="key" />
            <span>
              API Key
              <small>{known?.hasKey ? "已加密存在这台手机上" : "只会发给这个服务"}</small>
            </span>
            <em>{known?.hasKey ? "更换" : "填写"}</em>
            <Icon name="next" />
          </button>
        </div>
        <h2>模型</h2>
        {waits ? (
          <p className="note">先填 API Key，就会列出可以用的模型。</p>
        ) : (
        <div className="group">
          <div className="form">
            <p>点一下，把它加到聊天页可以切换的模型里。再点一下移除。</p>
            {(all.length > 6 || known?.state === "idle" || known?.state === "failed" || typed) && (
              <input aria-label="模型" placeholder="搜索，或直接填模型名" value={words} autoCapitalize="none" autoCorrect="off" onChange={(event) => setWords(event.target.value)} />
            )}
            {known?.state === "failed" && <p>没有取到模型列表，可以直接填模型名。{known.error}</p>}
          </div>
          {shown.slice(0, MAX_ROWS).map((model) => {
            const on = added.includes(model);
            return (
              <button key={model} type="button" className="line" aria-pressed={on} onClick={() => send({ name: on ? "model.remove" : "model.add", ...address, model })}>
                <span>{model}</span>
                {on && saved !== undefined && same(saved, settings) && model === settings.model && <em>使用中</em>}
                {on && <Icon name="check" />}
              </button>
            );
          })}
          {wish !== "" && !all.includes(wish) && (
            <button
              type="button"
              className="line"
              disabled={empty}
              onClick={() => {
                send({ name: "model.add", ...address, model: wish });
                setWords("");
              }}
            >
              <span>添加“{wish}”</span>
              <Icon name="plus" />
            </button>
          )}
          {known?.state !== "listed" && (
            <button type="button" className="line" disabled={empty || listing} onClick={() => send({ name: "models.list", ...address })}>
              <span>{listing ? "正在获取…" : "获取模型列表"}</span>
              <Icon name="down" />
            </button>
          )}
        </div>
        )}
        {shown.length > MAX_ROWS && <p className="note">还有 {shown.length - MAX_ROWS} 个，搜索就能找到。</p>}
        {saved !== undefined && (
          <button type="button" className="quiet danger" onClick={() => setDeleting(true)}>
            删除这个服务
          </button>
        )}
      </main>
      {deleting && (
        <DeleteSheet
          title={`删除“${titleOf(address)}”？`}
          text="存在手机上的 API Key 也会删除。聊天记录会保留。"
          action="删除服务"
          onClose={() => setDeleting(false)}
          onDelete={() => {
            send({ name: "service.remove", ...address });
            history.back();
          }}
        />
      )}
    </>
  );
}
