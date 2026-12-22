import type { ToolView } from "@pokebuddy/runtime/page";
import { useEffect } from "react";
import { send } from "./runtime.ts";

type Mode = ToolView["mode"];
const PERMISSIONS = { none: "", granted: "系统权限：已允许", missing: "系统权限：用到时会询问" };

export function Tools({ tools }: { tools: ToolView[] }) {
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
      <header>
        <button type="button" onClick={() => history.back()}>
          返回
        </button>
        <h1>工具</h1>
        <button type="button" onClick={() => send({ name: "permissions.open" })}>
          系统权限
        </button>
      </header>
      <main>
        {tools.map(({ name, title, mode, canAllow, permission }) => (
          <label key={name} className="row tool-row">
            <span>
              <strong>{title}</strong>
              <small>{PERMISSIONS[permission]}</small>
            </span>
            <select aria-label={title} value={mode} onChange={(event) => send({ name: "tool.mode", tool: name, mode: event.target.value as Mode })}>
              <option value="off">关闭</option>
              <option value="ask">{canAllow ? "每次询问" : "每次询问（固定）"}</option>
              {canAllow && <option value="allow">直接执行</option>}
            </select>
          </label>
        ))}
      </main>
    </>
  );
}
