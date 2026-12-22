import type { SettingsView } from "@pokebuddy/runtime/page";
import { useState } from "react";
import { send } from "./runtime.ts";

export function Settings({ settings }: { settings: SettingsView }) {
  const [baseUrl, setBaseUrl] = useState(settings.baseUrl);
  const [model, setModel] = useState(settings.model);
  const saved = settings.model !== "" && baseUrl.trim().replace(/\/+$/, "") === settings.baseUrl && model.trim() === settings.model;
  return (
    <>
      <header>
        <button type="button" onClick={() => history.back()}>
          返回
        </button>
        <h1>设置</h1>
      </header>
      <main className="settings">
        <nav>
          <a href="#tools">工具</a>
          <a href="#memories">记忆</a>
        </nav>
        <h2>模型服务</h2>
        <p>支持 OpenAI 兼容接口。对话只会发给你填的这个服务。</p>
        <label>
          服务地址
          <input
            type="url"
            placeholder="https://api.example.com/v1"
            value={baseUrl}
            autoCapitalize="none"
            onChange={(event) => setBaseUrl(event.target.value)}
          />
        </label>
        <label>
          模型名
          <input value={model} autoCapitalize="none" autoCorrect="off" onChange={(event) => setModel(event.target.value)} />
        </label>
        <button type="button" disabled={saved} onClick={() => send({ name: "settings.save", baseUrl, model })}>
          {saved ? "已保存" : "保存"}
        </button>
        <h2>API Key</h2>
        <p>{settings.hasKey ? "已填写，加密存在这台手机上。" : "还没有填写。"}换服务地址后需要重新填写。</p>
        <button type="button" disabled={!saved} onClick={() => send({ name: "key.edit" })}>
          {settings.hasKey ? "更换" : "填写"}
        </button>
      </main>
    </>
  );
}
