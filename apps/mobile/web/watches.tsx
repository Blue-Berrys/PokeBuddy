import type { MessageSource, SourceState, WatchView } from "@pokebuddy/runtime/page";
import { useEffect, useState } from "react";
import { BackgroundLink } from "./background.tsx";
import { type State, send } from "./runtime.ts";
import { DeleteSheet, Header } from "./ui.tsx";

const time = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" });
const SOURCES: [MessageSource, string][] = [
  ["sms", "短信"],
  ["notification", "通知"],
];
const APPS: Record<string, string> = { "com.tencent.mm": "微信", "com.eg.android.AlipayGphone": "支付宝", "com.unionpay": "云闪付" };

/** Who a message is from, in words. */
export const originText = ({ source, from }: { source: MessageSource; from?: string }): string =>
  source === "sms" ? (from === undefined ? "所有短信" : `短信 ${from}`) : `${APPS[from ?? ""] ?? from}的通知`;

function Watch({ watch }: { watch: WatchView }) {
  const [deleting, setDeleting] = useState(false);
  return (
    <div className="watch">
      <b>{watch.trackerName}</b>
      <p>{originText(watch)}</p>
      {watch.patterns.map((pattern) => (
        <p key={pattern}>{pattern}</p>
      ))}
      {watch.broken && <p className="bad">组件改过，这条规则已经不适用。请让主管重新做一条。</p>}
      <div className="actions">
        <button type="button" onClick={() => send({ name: "watch.on", id: watch.id, on: !watch.on })}>
          {watch.on ? "暂停" : "继续记录"}
        </button>
        <button type="button" onClick={() => setDeleting(true)}>
          删除规则
        </button>
      </div>
      {deleting && (
        <DeleteSheet
          title="删除这条规则？"
          text="以后不再自动记录。已经记下的会保留。"
          action="删除规则"
          onClose={() => setDeleting(false)}
          onDelete={() => send({ name: "watch.delete", id: watch.id })}
        />
      )}
    </div>
  );
}

export const WatchList = ({ items }: { items: WatchView[] }) => (
  <div className="group">
    {items.map((watch) => (
      <Watch key={watch.id} watch={watch} />
    ))}
  </div>
);

function Source({ name, title, state }: { name: MessageSource; title: string; state: SourceState }) {
  const { on, allowed, last } = state;
  return (
    <div className="form source">
      <label className="switch">
        读取{title}
        <input type="checkbox" checked={on} onChange={(event) => send({ name: "source.set", source: name, on: event.target.checked })} />
      </label>
      {on && allowed && <p>{last === 0 ? "还没有收到过" : `最近一次收到：${time.format(last)}`}</p>}
      {on && !allowed && (
        <>
          <p className="bad">系统还没有允许。如果开关是灰的，先到系统的应用详情里，允许“受限制的设置”。</p>
          <button type="button" className="quiet" onClick={() => send({ name: "source.set", source: name, on: true })}>
            再试一次
          </button>
          <button type="button" className="quiet" onClick={() => send({ name: "permissions.open" })}>
            打开应用详情
          </button>
        </>
      )}
    </div>
  );
}

export function WatchesPage({ view }: { view: State["watches"] }) {
  useEffect(() => {
    const load = () => {
      if (!document.hidden) send({ name: "watches" });
    };
    load();
    // The access may change while the owner is in the system settings.
    document.addEventListener("visibilitychange", load);
    return () => document.removeEventListener("visibilitychange", load);
  }, []);
  return (
    <>
      <Header title="自动记录" />
      {view !== undefined && (
        <main>
          <p className="lead">按规则把短信和通知记到组件里。全部在手机上处理，不保存原文，验证码会跳过。</p>
          <div className="group">
            {SOURCES.map(([name, title]) => (
              <Source key={name} name={name} title={title} state={view.sources[name]} />
            ))}
          </div>
          <h2>规则</h2>
          {view.items.length === 0 ? (
            <p className="note">还没有规则。在聊天里说，例如“银行发消费短信时，帮我记到支出里”。</p>
          ) : (
            <WatchList items={view.items} />
          )}
          <h2>收不到时</h2>
          <div className="group">
            <BackgroundLink />
          </div>
          <p className="note">
            有的手机会挡住银行短信，请关闭短信应用里的“财务信息保护”或“验证码保护”。漏掉的短信会在下次打开时补上，漏掉的通知补不了。
          </p>
        </main>
      )}
    </>
  );
}
