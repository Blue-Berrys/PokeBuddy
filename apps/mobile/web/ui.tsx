import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";

/** Line drawings on a 24 by 24 grid. */
const ICONS = {
  back: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  picture: "M4 5.5h16v13H4zM4 16l5-5 4 4 2.5-2.5L20 17M15.5 9.2h.01",
  more: "M6 9.5l6 6 6-6",
  down: "M12 5v14M6 13l6 6 6-6",
  up: "M12 19V5M6 11l6-6 6 6",
  trash: "M5 7h14M9.5 7V4.5h5V7M7 7l1 13h8l1-13",
  check: "M5 12.5l4.5 4.5L19 7.5",
  plus: "M12 5v14M5 12h14",
  cross: "M6 6l12 12M18 6L6 18",
  help: "M12 7v6M12 17h.01",
  alarm: "M12 6a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 9.5V13l2.5 2M3.5 6.5l3-3M20.5 6.5l-3-3",
  calendar: "M5 6h14v14H5zM5 10.5h14M9 3.5V7M15 3.5V7",
  schedule: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 7.5V12l3 2",
  clipboard: "M7 5h10v15H7zM10 3.5h4V7h-4z",
  notify: "M6 17V11a6 6 0 0 1 12 0v6M4 17h16M10.5 20.5h3",
  map: "M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11zM12 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
  web: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM4 12h16M12 4c-5 4.5-5 11.5 0 16M12 4c5 4.5 5 11.5 0 16",
  model: "M7 7h10v10H7zM10 3.5V7M14 3.5V7M10 17v3.5M14 17v3.5M3.5 10H7M3.5 14H7M17 10h3.5M17 14h3.5",
  key: "M8 11.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM11 12.5l8-8M15.5 8l3 3",
  memory: "M7 4h10v16l-5-4-5 4z",
  device: "M4 5h16v11H4zM9 20h6M12 16v4",
  computer: "M4 5h16v11H4zM9 20h6M12 16v4",
  task: "M4 6.5l1.5 1.5L8 5.5M4 15.5l1.5 1.5L8 14.5M11.5 7H20M11.5 16H20",
  watch: "M4.5 5.5h15v10.5h-8l-4 3.5v-3.5h-3zM8.5 10.8h.01M12 10.8h.01M15.5 10.8h.01",
  tracker: "M4 19h16M5 15l4-5 4 3 6-8",
  battery: "M3.5 8h14.5v8H3.5zM20.5 10.5v3M6.5 11v2",
  start: "M12 4v7.5M7.8 6.6a7 7 0 1 0 8.4 0",
  power: "M13 3.5l-7 10h5l-1 7 7-10h-5z",
  lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  tool: "M4 8h9M17 8h3M4 16h3M11 16h9M15 5.5v5M9 13.5v5",
  settings: "M10.3 5.3L10.5 2.8L13.5 2.8L13.7 5.3L15.6 6.1L17.5 4.5L19.5 6.5L17.9 8.4L18.7 10.3L21.2 10.5L21.2 13.5L18.7 13.7L17.9 15.6L19.5 17.5L17.5 19.5L15.6 17.9L13.7 18.7L13.5 21.2L10.5 21.2L10.3 18.7L8.4 17.9L6.5 19.5L4.5 17.5L6.1 15.6L5.3 13.7L2.8 13.5L2.8 10.5L5.3 10.3L6.1 8.4L4.5 6.5L6.5 4.5L8.4 6.1zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
};
export type IconName = keyof typeof ICONS;

export const Icon = ({ name }: { name: IconName }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={ICONS[name]} />
  </svg>
);

/** The icon for a tool, by the first part of its name. */
export function toolIcon(tool: string): IconName {
  const area = tool.split(".")[0] ?? "";
  return area in ICONS ? (area as IconName) : "tool";
}

/** An icon on a coloured tile. The colour is in main.css. */
export const Tile = ({ name }: { name: IconName }) => (
  <i className="tile" data-icon={name}>
    <Icon name={name} />
  </i>
);

/** The lead pet of the AgentHerd mark (MIT, see NOTICE.md), one unit for each pixel. */
const Pet = () => (
  <g className="pet" shapeRendering="crispEdges">
    <path fill="#f7f7f2" d="M15 27H16V25H17V23H18V22H19V18H20V17H23V18H24V19H30V18H31V17H34V18H35V22H36V23H37V25H38V27H39V33H38V35H37V36H36V37H34V39H31V38H23V39H20V37H18V36H17V35H16V33H15Z" />
    <path fill="#c9d0cd" d="M20 38H23V39H20ZM31 38H34V39H31ZM23 37H31V38H23Z" />
    <path className="eyes" fill="#1f1b2b" d="M22 23H24V27H22ZM30 23H32V27H30Z" />
    <path fill="#ffb9ae" d="M19 27H22V28H19ZM32 27H35V28H32Z" />
  </g>
);

export const Figure = ({ thinking = false }: { thinking?: boolean }) => (
  <svg className={thinking ? "face thinking" : "face"} viewBox="11 12 32 32" aria-hidden="true">
    <Pet />
  </svg>
);

export function Header({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header>
      <button type="button" className="round" aria-label="返回" onClick={() => history.back()}>
        <Icon name="back" />
      </button>
      <h1>{title}</h1>
      {children}
    </header>
  );
}

type Close = (then?: () => void) => void;

/** A panel from the bottom. It has its own history entry, so the phone's back button closes it. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: (close: Close) => ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const after = useRef<() => void>(undefined);
  const closed = useRef(onClose);
  closed.current = onClose;
  useLayoutEffect(() => {
    dialog.current?.showModal();
    // Otherwise a text field keeps the focus and the keyboard opens.
    dialog.current?.focus();
  }, []);
  useEffect(() => {
    history.pushState(null, "");
    const pop = () => {
      closed.current();
      after.current?.();
    };
    addEventListener("popstate", pop);
    return () => removeEventListener("popstate", pop);
  }, []);
  // What follows waits until the entry is gone, because it may go back itself.
  const close: Close = (then) => {
    after.current = then;
    history.back();
  };
  return (
    <dialog
      ref={dialog}
      className="sheet"
      tabIndex={-1}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => event.target === event.currentTarget && close()}
    >
      <div>
        <h2>{title}</h2>
        {children(close)}
      </div>
    </dialog>
  );
}

export function DeleteSheet({ title, text, action, onDelete, onClose }: { title: string; text: string; action: string; onDelete: () => void; onClose: () => void }) {
  return (
    <Sheet title={title} onClose={onClose}>
      {(close) => (
        <>
          <p>{text}</p>
          <button type="button" className="primary danger" onClick={() => close(onDelete)}>
            {action}
          </button>
          <button type="button" className="quiet" onClick={() => close()}>
            取消
          </button>
        </>
      )}
    </Sheet>
  );
}
