import type { ToolView } from "@pokebuddy/runtime/page";
import { useEffect, useState } from "react";
import { send } from "./runtime.ts";
import { Header, Icon, Sheet, Tile, toolIcon } from "./ui.tsx";

type Mode = ToolView["mode"];
const PERMISSIONS = { none: "", granted: "系统权限已允许", missing: "用到时会询问系统权限" };
const MODES: [Mode, string, string][] = [
  ["ask", "每次询问", "执行前弹出确认"],
  ["allow", "直接执行", "不再弹出确认"],
  ["off", "关闭", "主管看不到这个工具"],
];

export function Tools({ tools }: { tools: ToolView[] }) {
  const [chosen, setChosen] = useState<ToolView>();
  useEffect(() => {
    const load = () => {
      if (!document.hidden) send({ name: "tools" });
    };
    load();
    // Permissions may change while the owner is in the system settings.
    document.addEventListener("visibilitychange", load);
    return () => document.removeEventListener("visibilitychange", load);
  }, []);
  return (
    <>
      <Header title="工具" />
      <main>
        <p className="lead">主管能替你做的事。每一项都由你决定要不要先问。</p>
        <div className="group">
          {tools.map((tool) => (
            <button key={tool.name} type="button" className="line" onClick={() => setChosen(tool)}>
              <Tile name={toolIcon(tool.name)} />
              <span>
                {tool.title}
                {tool.permission !== "none" && <small>{PERMISSIONS[tool.permission]}</small>}
              </span>
              <em className={tool.mode}>{MODES.find(([mode]) => mode === tool.mode)?.[1]}</em>
            </button>
          ))}
        </div>
        <div className="group">
          <button type="button" className="line" onClick={() => send({ name: "permissions.open" })}>
            <Tile name="settings" />
            <span>打开系统权限</span>
            <Icon name="next" />
          </button>
        </div>
      </main>
      {chosen !== undefined && (
        <Sheet title={chosen.title} onClose={() => setChosen(undefined)}>
          {(close) => (
            <>
              {MODES.filter(([mode]) => mode !== "allow" || chosen.canAllow).map(([mode, title, text]) => (
                <button
                  key={mode}
                  type="button"
                  className="line"
                  aria-pressed={mode === chosen.mode}
                  onClick={() => close(() => send({ name: "tool.mode", tool: chosen.name, mode }))}
                >
                  <span>
                    {title}
                    <small>{text}</small>
                  </span>
                  {mode === chosen.mode && <Icon name="check" />}
                </button>
              ))}
              {!chosen.canAllow && <p>这个工具影响较大，开启时固定要先问你。</p>}
            </>
          )}
        </Sheet>
      )}
    </>
  );
}
