import type { SettingsView, UpdateView } from "@pokebuddy/runtime/page";
import { useState } from "react";
import { send } from "./runtime.ts";
import { DeleteSheet, Header, Icon } from "./ui.tsx";

function About({ update }: { update: UpdateView }) {
  const { version, state, next, percent, error } = update;
  const messages: Record<UpdateView["state"], string> = {
    idle: "",
    checking: "正在检查…",
    latest: `${version} 已是最新版本`,
    available: `有新版本 ${next}。安装前系统会再问你一次。`,
    downloading: `正在下载 ${next}：${percent}%`,
    failed: `更新失败：${error}`,
  };
  return (
    <>
      <h2>关于</h2>
      <div className="group">
        <button
          type="button"
          className="line"
          disabled={state === "checking" || state === "downloading"}
          onClick={() => send({ name: state === "available" ? "update.install" : "update.check" })}
        >
          <span>
            {state === "available" ? "下载并安装" : "检查更新"}
            <small>{messages[state] || `当前版本 ${version}`}</small>
          </span>
          <Icon name="next" />
        </button>
      </div>
    </>
  );
}

export function Settings({ settings, update, hasMessages }: { settings: SettingsView; update: UpdateView | undefined; hasMessages: boolean }) {
  const [clearing, setClearing] = useState(false);
  const [baseUrl, setBaseUrl] = useState(settings.baseUrl);
  const [model, setModel] = useState(settings.model);
  const saved = settings.model !== "" && baseUrl.trim().replace(/\/+$/, "") === settings.baseUrl && model.trim() === settings.model;
  return (
    <>
      <Header title="设置" />
      <main>
        <h2>模型服务</h2>
        <div className="group form">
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
        <button type="button" className="primary" disabled={saved} onClick={() => send({ name: "settings.save", baseUrl, model })}>
          {saved ? "已保存" : "保存"}
        </button>
        </div>
        <p className="note">支持 OpenAI 兼容接口。对话只会发给你填的这个服务。</p>
        <h2>API Key</h2>
        <div className="group">
          <button type="button" className="line" disabled={!saved} onClick={() => send({ name: "key.edit" })}>
            <span>
              {settings.hasKey ? "更换 API Key" : "填写 API Key"}
              <small>{settings.hasKey ? "已加密存在这台手机上" : saved ? "还没有填写" : "先保存上面的模型服务"}</small>
            </span>
            <Icon name="next" />
          </button>
        </div>
        <p className="note">换服务地址后需要重新填写。</p>
        <h2>主管</h2>
        <div className="group">
          <a className="line" href="#tools">
            <Icon name="tool" />
            <span>工具</span>
            <Icon name="next" />
          </a>
          <a className="line" href="#memories">
            <Icon name="memory" />
            <span>记忆</span>
            <Icon name="next" />
          </a>
          <button type="button" className="line" disabled={!hasMessages} onClick={() => setClearing(true)}>
            <Icon name="trash" />
            <span>清空对话</span>
          </button>
        </div>
        {clearing && (
          <DeleteSheet
            title="清空对话？"
            text="和主管的全部消息都会删除，无法恢复。记忆和组件会保留。"
            action="清空对话"
            onClose={() => setClearing(false)}
            onDelete={() => send({ name: "clear" })}
          />
        )}
        {update !== undefined && <About update={update} />}
      </main>
    </>
  );
}
