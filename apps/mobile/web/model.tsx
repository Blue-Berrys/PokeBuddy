import type { ModelApi, ServiceAddress, ServiceView, SettingsView } from "@pokebuddy/runtime/page";
import { useEffect, useState } from "react";
import { send } from "./runtime.ts";
import { Header, Icon, Sheet, Tile } from "./ui.tsx";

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

export const presetOf = (address: ServiceAddress): Preset => PRESETS.find((preset) => same(preset, address)) ?? CUSTOM;

const Letter = ({ of }: { of: Preset }) => (of === CUSTOM ? <Tile name="model" /> : <i className="tile" aria-hidden="true">{of.name[0]}</i>);

function ModelSheet({ models, onPick, onClose }: { models: string[]; onPick: (model: string) => void; onClose: () => void }) {
  const [words, setWords] = useState("");
  const shown = models.filter((model) => model.toLowerCase().includes(words.trim().toLowerCase()));
  return (
    <Sheet title="选择模型" onClose={onClose}>
      {(close) => (
        <>
          <input aria-label="搜索模型" placeholder="搜索" value={words} autoCapitalize="none" onChange={(event) => setWords(event.target.value)} />
          <div className="choices">
            {shown.map((model) => (
              <button key={model} type="button" className="line" onClick={() => close(() => onPick(model))}>
                <span>{model}</span>
              </button>
            ))}
            {shown.length === 0 && <p>没有匹配的模型。</p>}
          </div>
        </>
      )}
    </Sheet>
  );
}

export function ModelService({ settings, service }: { settings: SettingsView; service: ServiceView | undefined }) {
  const start = settings.model === "" ? OPENAI : settings;
  const [preset, setPreset] = useState(() => presetOf(start));
  const [api, setApi] = useState(start.api);
  const [baseUrl, setBaseUrl] = useState(start.baseUrl);
  const [model, setModel] = useState(settings.model);
  const [sheet, setSheet] = useState<"service" | "model">();
  const address = { api, baseUrl };
  const known = service !== undefined && same(service.address, address) ? service : undefined;
  const saved = settings.model !== "" && same(settings, address) && model.trim() === settings.model;

  const open = (next: ServiceAddress) => {
    if (next.baseUrl.trim() !== "") send({ name: "service.open", api: next.api, baseUrl: next.baseUrl });
  };
  useEffect(() => open(address), []);
  // Saving may tidy the address.
  useEffect(() => {
    if (settings.model === "") return;
    setApi(settings.api);
    setBaseUrl(settings.baseUrl);
    open(settings);
  }, [settings.api, settings.baseUrl]);

  const choose = (next: Preset) => {
    // The saved service comes back with its model.
    const from = settings.model !== "" && presetOf(settings) === next ? settings : { ...next, model: "" };
    setPreset(next);
    setApi(from.api);
    setBaseUrl(from.baseUrl);
    setModel(from.model);
    open(from);
  };

  return (
    <>
      <Header title="模型服务" />
      <main>
        <div className="group">
          <button type="button" className="line" onClick={() => setSheet("service")}>
            <Letter of={preset} />
            <span>
              服务商
              {preset !== CUSTOM && <small>{baseUrl}</small>}
            </span>
            <em>{preset.name}</em>
            <Icon name="next" />
          </button>
          {preset === CUSTOM && (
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
                  onChange={(event) => setBaseUrl(event.target.value)}
                  onBlur={() => open(address)}
                />
              </label>
            </div>
          )}
          <button type="button" className="line" disabled={baseUrl.trim() === ""} onClick={() => send({ name: "key.edit", ...address })}>
            <Tile name="key" />
            <span>
              API Key
              <small>{known?.hasKey ? "已加密存在这台手机上" : "只会发给这个服务"}</small>
            </span>
            <em>{known?.hasKey ? "更换" : "填写"}</em>
            <Icon name="next" />
          </button>
        </div>
        <div className="group form">
          <div className="field">
            <h2>模型</h2>
            <button
              type="button"
              disabled={baseUrl.trim() === "" || known?.state === "listing"}
              onClick={() => (known?.state === "listed" ? setSheet("model") : send({ name: "models.list", ...address }))}
            >
              {known?.state === "listing" ? "正在获取…" : known?.state === "listed" ? `从 ${known.models.length} 个模型里选` : "获取模型列表"}
            </button>
          </div>
          <input aria-label="模型" value={model} placeholder="模型名" autoCapitalize="none" autoCorrect="off" onChange={(event) => setModel(event.target.value)} />
          {known?.state === "failed" && <p>没有取到模型列表，可以直接填模型名。{known.error}</p>}
        </div>
        {!saved && (
          <button type="button" className="primary" onClick={() => send({ name: "settings.save", ...address, model })}>
            保存
          </button>
        )}
        <p className="note">{saved && "已保存。"}对话只会发给保存的这个服务。</p>
      </main>
      {sheet === "service" && (
        <Sheet title="选择服务商" onClose={() => setSheet(undefined)}>
          {(close) => (
            <div className="choices">
              {PRESETS.map((item) => (
                <button key={item.name} type="button" className="line" aria-pressed={item === preset} onClick={() => close(() => item !== preset && choose(item))}>
                  <Letter of={item} />
                  <span>
                    {item.name}
                    {item === CUSTOM && <small>OpenAI 或 Anthropic 兼容接口</small>}
                  </span>
                  {item === preset && <Icon name="check" />}
                </button>
              ))}
            </div>
          )}
        </Sheet>
      )}
      {sheet === "model" && known !== undefined && <ModelSheet models={known.models} onPick={setModel} onClose={() => setSheet(undefined)} />}
    </>
  );
}
