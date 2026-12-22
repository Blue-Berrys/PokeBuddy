import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";

/** Line drawings on a 24 by 24 grid. */
const ICONS = {
  menu: "M4 8h16M4 16h10",
  back: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  down: "M12 5v14M6 13l6 6 6-6",
  up: "M12 19V5M6 11l6-6 6 6",
  plus: "M12 5v14M5 12h14",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4 4",
  check: "M5 12.5l4.5 4.5L19 7.5",
  cross: "M6 6l12 12M18 6L6 18",
  help: "M12 7v6M12 17h.01",
  alarm: "M12 6a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 9.5V13l2.5 2M3.5 6.5l3-3M20.5 6.5l-3-3",
  calendar: "M5 6h14v14H5zM5 10.5h14M9 3.5V7M15 3.5V7",
  clipboard: "M7 5h10v15H7zM10 3.5h4V7h-4z",
  notify: "M6 17V11a6 6 0 0 1 12 0v6M4 17h16M10.5 20.5h3",
  memory: "M7 4h10v16l-5-4-5 4z",
  tracker: "M4 19h16M5 15l4-5 4 3 6-8",
  tool: "M4 8h9M17 8h3M4 16h3M11 16h9M15 5.5v5M9 13.5v5",
  settings: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3M6 6l2.1 2.1M15.9 15.9L18 18M18 6l-2.1 2.1M8.1 15.9L6 18",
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

const WOOL = [[41, 47, 9], [54, 40, 11], [67, 47, 9], [39, 60, 9], [69, 60, 9], [47, 69, 9], [61, 69, 9], [54, 56, 15]] as const;

/** The sheep of the app icon, in the icon's own coordinates. */
const SheepShape = () => (
  <g className="sheep">
    <g fill="#fff">
      {WOOL.map(([x, y, r]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={r} />
      ))}
    </g>
    <path fill="#14213d" d="M42 53Q34 51 33 56Q36 61 43 58ZM66 53Q74 51 75 56Q72 61 65 58ZM43 54C43 47 48 46 54 46S65 47 65 54C65 64 61 71 54 71S43 64 43 54Z" />
    <g className="eyes" fill="#fff">
      <circle cx="49" cy="56" r="2.5" />
      <circle cx="59" cy="56" r="2.5" />
    </g>
    <path d="M51 64Q54 66 57 64" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
  </g>
);

export const Sheep = ({ thinking = false }: { thinking?: boolean }) => (
  <svg className={thinking ? "face thinking" : "face"} viewBox="24 24 60 60" aria-hidden="true">
    <circle className="meadow" cx="54" cy="54" r="30" />
    <SheepShape />
  </svg>
);

/** The sheep looks over a hill. Only on an empty conversation. */
export const Meadow = () => (
  <svg className="scene" viewBox="0 0 390 210" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <path className="far" d="M0 132Q90 84 196 122T390 96V210H0Z" />
    <g transform="translate(142 18) scale(2.1)">
      <SheepShape />
    </g>
    <path className="near" d="M0 176Q120 138 250 166T390 158V210H0Z" />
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
  useLayoutEffect(() => dialog.current?.showModal(), []);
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
