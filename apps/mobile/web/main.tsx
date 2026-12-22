import { StrictMode, useEffect, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { Chat } from "./chat.tsx";
import { History } from "./history.tsx";
import "./main.css";
import { clearProblem, connect, getState, subscribe } from "./runtime.ts";
import { Memories } from "./memories.tsx";
import { Settings } from "./settings.tsx";
import { Tools } from "./tools.tsx";
import { Tracker, Trackers } from "./trackers.tsx";
import { Icon } from "./ui.tsx";

const TRACKER = "#tracker/";

/** Pages are hashes, so the phone's back button works. */
function usePage(): string {
  const [page, setPage] = useState(location.hash);
  useEffect(() => {
    const change = () => {
      clearProblem();
      setPage(location.hash);
    };
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);
  return page;
}

function App() {
  const state = useSyncExternalStore(subscribe, getState);
  const page = usePage();
  if (state.settings === undefined) return <p className="empty">正在启动…</p>;
  return (
    <>
      {page === "#settings" ? (
        <Settings settings={state.settings} update={state.update} />
      ) : page === "#tools" ? (
        <Tools tools={state.tools} />
      ) : page === "#memories" ? (
        <Memories items={state.memories} />
      ) : page === "#trackers" ? (
        <Trackers items={state.trackers} hasModel={state.settings.model !== ""} />
      ) : page.startsWith(TRACKER) ? (
        <Tracker key={page} id={page.slice(TRACKER.length)} items={state.trackers} loaded={state.entries} />
      ) : (
        <Chat settings={state.settings} conversation={state.conversation} tools={state.tools} />
      )}
      {page === "#history" && <History items={state.history} shown={state.conversation?.id} />}
      {state.problem !== "" && (
        <button type="button" className="problem" onClick={clearProblem}>
          {state.problem}
          <Icon name="cross" />
        </button>
      )}
    </>
  );
}

createRoot(document.querySelector("#root") as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
void connect();
