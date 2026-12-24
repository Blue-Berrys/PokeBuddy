import { useEffect, useState } from "react";
import { type BackgroundPage as Page, type BackgroundView, loadBackground, openBackground } from "./runtime.ts";
import { Header, Icon, type IconName, Tile } from "./ui.tsx";

const BATTERY = {
  free: ["已允许", "系统不会为了省电关掉它"],
  limited: ["未允许", "点一下，然后选“允许”"],
  restricted: ["被禁止", "在应用详情的“电池”里，允许后台活动"],
};

/** The way here, from the settings, the schedules and the automatic records. */
export const BackgroundLink = () => (
  <a className="line" href="#background">
    <Tile name="battery" />
    <span>
      后台运行
      <small>不让手机为了省电关掉它</small>
    </span>
    <Icon name="next" />
  </a>
);

export function BackgroundPage() {
  const [view, setView] = useState<BackgroundView>();
  useEffect(() => {
    const load = () => {
      if (!document.hidden) void loadBackground().then(setView);
    };
    load();
    document.addEventListener("visibilitychange", load);
    return () => document.removeEventListener("visibilitychange", load);
  }, []);
  if (view === undefined) return <Header title="后台运行" />;

  // A second tap while the page opens is refused, and nothing has to follow.
  const open = (page: Page) => void openBackground(page).then(setView, () => undefined);
  const row = (page: Page, icon: IconName, title: string, text: string) => (
    <button type="button" className="line" onClick={() => open(page)}>
      <Tile name={icon} />
      <span>
        {title}
        <small>{text}</small>
      </span>
      <Icon name="next" />
    </button>
  );
  const vivo = view.maker === "vivo";
  const [state, hint] = BATTERY[view.battery];
  return (
    <>
      <Header title="后台运行" />
      <main>
        <p className="lead">手机会为了省电关掉后台的应用，自动记录会漏，定时提醒和汇报也可能不准时。把下面几项都打开。</p>
        <div className="group">
          <button type="button" className="line" onClick={() => open("battery")}>
            <Tile name="battery" />
            <span>
              电池不受限制
              <small>{hint}</small>
            </span>
            <em className={view.battery === "free" ? "allow" : "off"}>{state}</em>
          </button>
          {vivo ? (
            <>
              {row("autostart", "start", "自启动", "找到 PokeBuddy，打开开关")}
              {row("power", "power", "后台高耗电", "找到 PokeBuddy，打开开关")}
            </>
          ) : (
            row("details", "start", "自启动和省电", "小米、华为、OPPO 等手机：在应用详情里允许自启动，省电策略选“无限制”")
          )}
          <div className="line">
            <Tile name="lock" />
            <span>
              在最近任务里锁定
              <small>{vivo ? "打开最近任务，把 PokeBuddy 的卡片往下拉，再点小锁" : "打开最近任务，在 PokeBuddy 卡片的菜单里选锁定。有的手机没有这一项"}</small>
            </span>
          </div>
        </div>
        <p className="note">
          除了电池，系统不会告诉应用其他几项有没有打开。过一晚再看<a href="#watches">自动记录</a>里的“最近一次收到”，就知道有没有用。
        </p>
      </main>
    </>
  );
}
