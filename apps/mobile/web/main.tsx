import { StrictMode, useEffect, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { Chat } from "./chat.tsx";
import "./main.css";
import { BackgroundPage } from "./background.tsx";
import { DevicesPage } from "./devices.tsx";
import { clearProblem, connect, getState, subscribe } from "./runtime.ts";
import { ServicePage, Services } from "./model.tsx";
import { Memories } from "./memories.tsx";
import { SchedulesPage } from "./schedules.tsx";
import { Settings } from "./settings.tsx";
import { TaskPage, TasksPage } from "./tasks.tsx";
import { Tools } from "./tools.tsx";
import { Tracker, Trackers } from "./trackers.tsx";
import { Icon } from "./ui.tsx";
import { WatchesPage } from "./watches.tsx";

const TRACKER = "#tracker/";
const SERVICE = "#service/";
const TASK = "#task/";
/** Every page but the chat. */
const PAGES = /^#(settings|model|tools|memories|devices|watches|schedules|background|tasks|task\/.*|trackers|tracker\/.*|service\/.*)$/;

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
      <div key={page} className={PAGES.test(page) ? "page" : "home"}>
      {page === "#settings" ? (
        <Settings settings={state.settings} update={state.update} hasMessages={state.conversation !== null} tasks={state.tasks} />
      ) : page === "#model" ? (
        <Services settings={state.settings} />
      ) : page.startsWith(SERVICE) ? (
        <ServicePage key={page} path={page.slice(SERVICE.length)} settings={state.settings} service={state.service} />
      ) : page === "#tools" ? (
        <Tools tools={state.tools} />
      ) : page === "#memories" ? (
        <Memories {...state.memories} />
      ) : page === "#devices" ? (
        <DevicesPage view={state.devices} opened={state.pairLink} />
      ) : page === "#tasks" ? (
        <TasksPage view={state.tasks} />
      ) : page.startsWith(TASK) ? (
        <TaskPage key={page} id={page.slice(TASK.length)} view={state.tasks} />
      ) : page === "#watches" ? (
        <WatchesPage view={state.watches} />
      ) : page === "#schedules" ? (
        <SchedulesPage items={state.schedules} />
      ) : page === "#background" ? (
        <BackgroundPage />
      ) : page === "#trackers" ? (
        <Trackers items={state.trackers} hasModel={state.settings.model !== ""} />
      ) : page.startsWith(TRACKER) ? (
        <Tracker key={page} id={page.slice(TRACKER.length)} items={state.trackers} loaded={state.entries} watches={state.watches?.items ?? []} />
      ) : (
        <Chat settings={state.settings} conversation={state.conversation} tools={state.tools} trackers={state.trackers} pictures={state.pictures} sharedText={state.sharedText} schedules={state.schedules} tasks={state.tasks} />
      )}
      </div>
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
