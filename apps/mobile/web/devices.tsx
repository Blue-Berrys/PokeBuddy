import type { DevicesView } from "@pokebuddy/runtime/page";
import { useEffect, useState } from "react";
import { clearPairLink, send } from "./runtime.ts";
import { DeleteSheet, Header, Tile } from "./ui.tsx";

const PROBLEMS: Record<string, string> = {
  "wrong-certificate": "服务器的证书和链接里写的不一样，可能有人在冒充它，所以没有连。",
  unreachable: "连不上同步服务器。请确认手机能访问它，防火墙也放行了。",
  silent: "同步服务器没有回应，正在重新连。",
  removed: "这台手机已被移除。要重新加入，请先退出这组设备。",
  "no-keys": "这台手机的设备密钥读不出来。请退出这组设备，再重新加入。",
  "other-host": "服务器的地址和链接里的不一样，中间可能有人转发，所以没有连。",
  "used-twice": "另一台设备在用同一份密钥，两边会互相挤下线。",
  full: "同步服务器存满了，多半是有设备很久没上线。",
  "server-error": "同步服务器出错了，稍后会再试。",
  disconnected: "和同步服务器断开了，请再试一次。",
  over: "这个链接已经用过、取消或过期了。请在电脑上重新生成。",
  "opener-off": "生成链接的那台电脑不在线。",
  "bad-answer": "两边的信息对不上，可能有人在中间改动，所以停下了。请在电脑上重新生成链接。",
  "too-many-devices": "设备太多了，最多 16 台。",
};
const words = (problem: string): string => PROBLEMS[problem] ?? `出错了：${problem}`;

function Join({ opened }: { opened: string }) {
  const [link, setLink] = useState("");
  useEffect(() => {
    if (opened === "") return;
    setLink(opened);
    clearPairLink();
  }, [opened]);
  return (
    <section className="group form">
      <p>在电脑的 AgentHerd 里打开“营地 → 添加设备”，生成链接，10 分钟内粘贴到这里。</p>
      <textarea aria-label="添加设备的链接" rows={4} autoCapitalize="off" spellCheck={false} placeholder="agentherd://pair?…" value={link} onChange={(event) => setLink(event.target.value)} />
      <button type="button" className="primary" disabled={link.trim() === ""} onClick={() => send({ name: "device.join", link })}>
        加入
      </button>
    </section>
  );
}

function Pairing({ pairing }: { pairing: NonNullable<DevicesView["pairing"]> }) {
  const { step, digits = "", name, problem = "" } = pairing;
  return (
    <section className="group form">
      {step === "failed" ? (
        <p role="alert">{words(problem)}</p>
      ) : step === "compare" ? (
        <>
          <p>看看“{name}”上显示的是不是这组数字。一样就在电脑上确认；不一样，或者不想加入，就在电脑和手机上都取消。</p>
          <strong className="digits">{`${digits.slice(0, 3)} ${digits.slice(3)}`}</strong>
        </>
      ) : (
        <p role="status">正在连接电脑…</p>
      )}
      <button type="button" className="quiet" onClick={() => send({ name: "device.cancel" })}>
        {step === "failed" ? "重新填写链接" : "取消"}
      </button>
    </section>
  );
}

function presence({ online, seen }: DevicesView["devices"][number], connected: boolean): string {
  if (!connected) return "不知道在不在线";
  if (online) return "在线";
  if (seen === 0) return "还没上线过";
  return `${new Date(seen).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} 离线`;
}

function Herd({ view }: { view: DevicesView }) {
  const [leaving, setLeaving] = useState(false);
  const connected = view.state === "online";
  const status = connected
    ? `已连上 ${view.server}`
    : view.problem !== undefined
      ? words(view.problem)
      : view.state === "connecting"
        ? "正在连接同步服务器…"
        : "没连上同步服务器，正在重试";
  return (
    <>
      <p className="lead" role="status">{status}</p>
      <div className="group">
        <div className="line">
          <Tile name="device" />
          <span>
            {view.self.name}
            <small>这台手机</small>
          </span>
        </div>
        {view.devices.map((device) => (
          <div key={device.id} className="line">
            <Tile name="device" />
            <span>
              {device.name}
              <small>{[device.system, presence(device, connected)].filter(Boolean).join(" · ")}</small>
            </span>
          </div>
        ))}
      </div>
      <button type="button" className="quiet danger" onClick={() => setLeaving(true)}>
        退出这组设备
      </button>
      <p className="note">电脑允许后，可以在聊天里让主管给电脑派任务，在<a href="#tasks">电脑上的任务</a>里看进度。PokeBuddy 在后台时，手机可能显示为离线。</p>
      {leaving && (
        <DeleteSheet
          title="退出这组设备？"
          text="这台手机会忘记其他设备和密钥。以后要再连，需要在电脑上重新生成链接。对话和记忆会保留。"
          action="退出"
          onClose={() => setLeaving(false)}
          onDelete={() => send({ name: "device.leave" })}
        />
      )}
    </>
  );
}

export function DevicesPage({ view, opened }: { view: DevicesView | undefined; opened: string }) {
  useEffect(() => send({ name: "devices" }), []);
  return (
    <>
      <Header title="设备" />
      <main>
        {view === undefined ? null : view.state !== "off" ? (
          <Herd view={view} />
        ) : view.pairing !== undefined ? (
          <Pairing pairing={view.pairing} />
        ) : (
          <Join opened={opened} />
        )}
      </main>
    </>
  );
}
