import type { EntryValues, EntryView, TrackerColor, TrackerField, TrackerView } from "@pokebuddy/runtime/page";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { EntryForm } from "./entry-form.tsx";
import { send } from "./runtime.ts";
import { Icon } from "./ui.tsx";

const clock = new Intl.DateTimeFormat("zh-CN", { timeStyle: "short" });
const date = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric" });
const amount = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 3 });
const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];

const COLORS: Record<TrackerView["view"], TrackerColor> = { line: "indigo", goal: "blue", total: "teal", streak: "green", list: "orange" };
export const colorOf = ({ color, view }: TrackerView): TrackerColor => color ?? COLORS[view];

export function valueText({ type, unit }: TrackerField, value: EntryValues[string]): string {
  if (type === "check") return value ? "✓" : "✗";
  return `${typeof value === "number" ? amount.format(value) : value}${unit === undefined ? "" : ` ${unit}`}`;
}

export function summary(fields: TrackerField[], values: EntryValues): string {
  return fields.flatMap((field) => (Object.hasOwn(values, field.name) ? [`${field.name} ${valueText(field, values[field.name] as EntryValues[string])}`] : [])).join(" · ");
}

const startOfDay = (at: number): number => new Date(at).setHours(0, 0, 0, 0);
const daysSince = (at: number): number => Math.round((startOfDay(Date.now()) - startOfDay(at)) / 86_400_000);

/** Noon of a day some days ago. Noon exists on every day, also when the clocks change. */
function daysAgo(count: number): Date {
  const day = new Date();
  day.setHours(12, 0, 0, 0);
  day.setDate(day.getDate() - count);
  return day;
}

/** YYYY-MM-DD in the phone's time zone, as the runtime writes the days. */
function dayKey(day: Date): string {
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

/** The last days, oldest first. */
const lastDays = (count: number): Date[] => Array.from({ length: count }, (_, index) => daysAgo(count - 1 - index));

/** Draws again when the app comes back on another day, because the page may live for days. */
function useDay(): void {
  const [, setDay] = useState(() => startOfDay(Date.now()));
  useEffect(() => {
    const look = () => setDay(startOfDay(Date.now()));
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, []);
}

function when(at: number): string {
  const days = daysSince(at);
  if (days !== 0 && days !== 1) return date.format(at);
  return `${days === 0 ? "今天" : "昨天"} ${clock.format(at)}`;
}

export interface Point {
  at: number;
  value: number;
}

export function pointsOf(field: TrackerField, entries: EntryView[]): Point[] {
  return entries.flatMap(({ at, values }) => {
    const value = values[field.name];
    return typeof value === "number" ? [{ at, value }] : [];
  });
}

/** From the entry before to the newest one. */
function change([newest, before]: Point[], unit = ""): string {
  if (newest === undefined || before === undefined) return "";
  // Without the rounding, 73.5 - 73.8 is -0.29999999999999716.
  const difference = Number((newest.value - before.value).toFixed(4));
  if (difference === 0) return "和上次一样";
  return `比上次${difference > 0 ? "多" : "少"} ${amount.format(Math.abs(difference))} ${unit}`.trimEnd();
}

/** Three round numbers that hold all values. */
function ticksOf(low: number, high: number): [number, number, number] {
  const span = high - low || Math.abs(high) * 0.02 || 1;
  for (let power = 10 ** Math.floor(Math.log10(span / 2)); ; power *= 10) {
    for (const unit of [1, 2, 2.5, 5]) {
      const step = unit * power;
      const first = Math.floor(low / step + 1e-9) * step;
      if (first + 2 * step >= high - 1e-9 * step) return [first, first + step, first + 2 * step];
    }
  }
}

const WIDTH = 320;
/** Room for the numbers beside the lines. */
const SIDE = 40;

function Grid({ ticks, y }: { ticks: number[]; y: (value: number) => number }) {
  return ticks.map((tick) => (
    <g key={tick}>
      <path className="rule" d={`M0 ${y(tick)}H${WIDTH - SIDE}`} />
      <text x={WIDTH} y={y(tick) + 4} textAnchor="end">
        {amount.format(tick)}
      </text>
    </g>
  ));
}

/** Points, newest first. In a card they have equal distances; on the page of the tracker, those of their times. */
export function Plot({ points, height, byTime = false, label }: { points: Point[]; height: number; byTime?: boolean; label?: string }) {
  const shown = [...points].reverse();
  const [oldest, newest] = [shown[0], shown.at(-1)];
  if (oldest === undefined || newest === undefined || shown.length < 2 || (byTime && oldest.at === newest.at)) return null;
  const numbers = shown.map(({ value }) => value);
  const ticks = ticksOf(Math.min(...numbers), Math.max(...numbers));
  const bottom = height - 26;
  const x = ({ at }: Point, index: number) => {
    const part = byTime ? (at - oldest.at) / (newest.at - oldest.at) : index / (shown.length - 1);
    return 6 + part * (WIDTH - SIDE - 14);
  };
  const y = (value: number) => 7 + ((ticks[2] - value) / (ticks[2] - ticks[0])) * (bottom - 7);
  const name = ({ at }: Point) => (daysSince(at) < 7 ? (WEEKDAYS[new Date(at).getDay()] ?? "") : `${new Date(at).getMonth() + 1}/${new Date(at).getDate()}`);
  const last = shown.length - 1;
  return (
    <svg className="plot" viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label={label} aria-hidden={label === undefined}>
      <Grid ticks={ticks} y={y} />
      <polyline points={shown.map((point, index) => `${x(point, index)},${y(point.value)}`).join(" ")} />
      {shown.length <= 31 && shown.slice(0, -1).map((point, index) => <circle key={index} cx={x(point, index)} cy={y(point.value)} r="3" />)}
      <circle className="last" cx={x(newest, last)} cy={y(newest.value)} r="5.5" />
      {shown.map((point, index) => {
        const text = name(point);
        const before = shown[index - 1];
        if (byTime ? index !== 0 && index !== last : before !== undefined && name(before) === text) return null;
        return (
          <text key={index} className={daysSince(point.at) === 0 ? "today" : undefined} x={x(point, index)} y={height - 3} textAnchor={byTime ? (index === 0 ? "start" : "end") : "middle"}>
            {byTime ? date.format(point.at) : text}
          </text>
        );
      })}
    </svg>
  );
}

/** What the last two weeks add up to, with a line at the goal if there is one. */
export function Bars({ tracker, height }: { tracker: TrackerView; height: number }) {
  const days = lastDays(14).map((day) => ({ day, total: tracker.days[dayKey(day)] ?? 0 }));
  const goal = tracker.goal ?? 0;
  const ticks = ticksOf(0, Math.max(goal, ...days.map(({ total }) => total)));
  const bottom = height - 26;
  const y = (value: number) => 7 + ((ticks[2] - value) / ticks[2]) * (bottom - 7);
  const step = (WIDTH - SIDE) / days.length;
  return (
    <svg className="plot" viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label="最近 14 天">
      <Grid ticks={ticks} y={y} />
      {days.map(({ day, total }, index) => (
        <g key={index}>
          {total > 0 && <rect className={total >= goal ? "met" : undefined} x={index * step + step * 0.2} y={y(total)} width={step * 0.6} height={bottom - y(total)} rx="3" />}
          <text className={index === days.length - 1 ? "today" : undefined} x={(index + 0.5) * step} y={height - 3} textAnchor="middle">
            {WEEKDAYS[day.getDay()]}
          </text>
        </g>
      ))}
      {goal > 0 && <path className="goal" d={`M0 ${y(goal)}H${WIDTH - SIDE}`} />}
    </svg>
  );
}

function Ring({ part }: { part: number }) {
  const radius = 31.75;
  const around = 2 * Math.PI * radius;
  return (
    <svg className="ring" viewBox="0 0 72 72" aria-hidden="true">
      <circle cx="36" cy="36" r={radius} />
      {part > 0 && <circle className="part" cx="36" cy="36" r={radius} strokeDasharray={`${around * Math.min(1, part)} ${around}`} />}
    </svg>
  );
}

const Figure = ({ value, unit }: { value: string; unit?: string }) => (
  <p className="figure">
    {value}
    {unit !== undefined && <i>{unit}</i>}
  </p>
);

/** What a template gives to the card. */
interface Drawn {
  /** All of it in words, for a screen reader. */
  words: string;
  when: string;
  body: ReactNode;
  below?: ReactNode;
}

interface Parts {
  tracker: TrackerView;
  small: boolean;
  /** The round button that opens the form; missing while it is open. */
  add: ReactNode;
  open: (() => void) | undefined;
}

function line({ tracker, add }: Parts): Drawn {
  const { fields, recent } = tracker;
  const main = fields.find(({ type, formula }) => type === "number" && formula === undefined) ?? fields.find(({ type }) => type === "number");
  const newest = main === undefined ? undefined : recent.find(({ values }) => Object.hasOwn(values, main.name));
  if (main === undefined || newest === undefined) {
    return {
      words: "还没有记录",
      when: "",
      body: (
        <>
          <div>
            <Figure value="—" unit={main?.unit} />
            <p className="caption">还没有记录</p>
          </div>
          {add}
        </>
      ),
    };
  }
  const points = pointsOf(main, recent);
  const rest = fields.filter((field) => field !== main && Object.hasOwn(newest.values, field.name));
  const beside = rest.filter(({ type }) => type === "number").slice(0, 1);
  const others = summary(rest.filter((field) => !beside.includes(field)), newest.values);
  const today = daysSince(newest.at) === 0;
  const caption = !today ? "今天还没记" : points.length === 1 ? "再记一次就能看到折线" : change(points, main.unit);
  return {
    words: [summary([main, ...rest], newest.values), when(newest.at), caption].join("，"),
    when: when(newest.at),
    body: (
      <>
        <div>
          <Figure value={amount.format(newest.values[main.name] as number)} unit={main.unit} />
          <p className="caption">{caption}</p>
        </div>
        {beside.map(({ name, unit }) => (
          <div key={name} className="beside">
            <b>
              {amount.format(newest.values[name] as number)} {unit}
            </b>
            <p className="caption">{name}</p>
          </div>
        ))}
        {add}
      </>
    ),
    below: (
      <>
        {others !== "" && <p className="caption others">{others}</p>}
        <Plot points={points} height={104} />
      </>
    ),
  };
}

function goal({ tracker, open }: Parts): Drawn {
  const { days, fields, goal: aim = 1, quick = [] } = tracker;
  const field = fields.find(({ type, formula }) => type === "number" && formula === undefined);
  const total = days[dayKey(new Date())] ?? 0;
  const left = Number((aim - total).toFixed(4));
  const caption = `目标 ${amount.format(aim)}，${left > 0 ? `还差 ${amount.format(left)}` : "达到了"}`;
  const record = (value: number) => {
    if (field !== undefined) send({ name: "entry.save", trackerId: tracker.id, id: null, at: Date.now(), values: { [field.name]: value } });
  };
  return {
    words: `今天 ${amount.format(total)} ${field?.unit ?? ""}，${caption}`,
    when: "今天",
    body: (
      <>
        <div>
          <Figure value={amount.format(total)} unit={field?.unit} />
          <p className="caption">{caption}</p>
        </div>
        <Ring part={total / aim} />
      </>
    ),
    below: open !== undefined && (
      <div className="quick">
        {quick.map((value) => (
          <button key={value} type="button" onClick={() => record(value)}>
            +{amount.format(value)}
          </button>
        ))}
        <button type="button" aria-label="记一笔" onClick={open}>
          {quick.length === 0 ? "记一笔" : "其他"}
        </button>
      </div>
    ),
  };
}

function total({ tracker, add }: Parts): Drawn {
  const { days, fields } = tracker;
  const unit = fields.find(({ type, formula }) => type === "number" && formula === undefined)?.unit;
  const today = days[dayKey(new Date())] ?? 0;
  const month = dayKey(new Date()).slice(0, 7);
  const sum = Object.entries(days).reduce((all, [day, value]) => (day.startsWith(month) ? all + value : all), 0);
  const caption = `今天 ${amount.format(today)}${unit === undefined ? "" : ` ${unit}`}`;
  return {
    words: `本月 ${amount.format(sum)} ${unit ?? ""}，${caption}`,
    when: "本月",
    body: (
      <>
        <div>
          <Figure value={amount.format(sum)} unit={unit} />
          <p className="caption">{caption}</p>
        </div>
        {add}
      </>
    ),
    below: Object.keys(days).length > 0 && <Bars tracker={tracker} height={104} />,
  };
}

function streak({ tracker, small, open }: Parts): Drawn {
  const { days, fields } = tracker;
  const field = fields.find(({ type }) => type === "check");
  const done = (day: Date) => (days[dayKey(day)] ?? 0) > 0;
  const today = done(daysAgo(0));
  // A day that is not over yet does not break it.
  let count = 0;
  while (done(daysAgo(count + (today ? 0 : 1)))) count += 1;
  const state = today ? "今天完成了" : "今天还没做";
  const finish = () => {
    if (field !== undefined) send({ name: "entry.save", trackerId: tracker.id, id: null, at: Date.now(), values: { [field.name]: true } });
  };
  return {
    words: `已连续 ${count} 天，${state}`,
    when: small ? "" : state,
    body: (
      <>
        <div>
          <Figure value={String(count)} unit="天" />
          <p className="caption">已连续</p>
        </div>
        {!today && open !== undefined && (
          <button type="button" className="add finish" aria-label="完成今天" onClick={finish}>
            <Icon name="check" />
            {!small && "完成今天"}
          </button>
        )}
      </>
    ),
    below: (
      <div className="week" aria-hidden="true">
        {lastDays(7).map((day, index) => (
          <span key={index}>
            {WEEKDAYS[day.getDay()]}
            <i className={done(day) ? "done" : index === 6 ? "open" : undefined} />
          </span>
        ))}
      </div>
    ),
  };
}

function list({ tracker, add }: Parts): Drawn {
  const { fields, latest } = tracker;
  const [main, ...rest] = latest === null ? [] : fields.filter(({ name }) => Object.hasOwn(latest.values, name));
  if (latest === null || main === undefined) {
    return { words: "还没有记录", when: "", body: <><p className="words dim">还没有记录</p>{add}</> };
  }
  const value = latest.values[main.name] as EntryValues[string];
  return {
    words: `${summary([main, ...rest], latest.values)}，${when(latest.at)}`,
    when: when(latest.at),
    body: (
      <>
        <div>
          {typeof value === "number" ? <Figure value={amount.format(value)} unit={main.unit} /> : <p className="words">{valueText(main, value)}</p>}
          {rest.length > 0 && <p className="caption">{summary(rest, latest.values)}</p>}
        </div>
        {add}
      </>
    ),
  };
}

const TEMPLATES = { line, goal, total, streak, list };

/** A tracker the owner can use in place. It shows the present state, also in an old message. */
export function TrackerCard({ tracker, small = false }: { tracker: TrackerView; small?: boolean }) {
  useDay();
  const [recording, setRecording] = useState(false);
  const box = useRef<HTMLElement>(null);
  // The form may open behind the message field. Not smoothly: a field that moves is easy to miss.
  useLayoutEffect(() => {
    if (recording) box.current?.scrollIntoView({ block: "nearest" });
  }, [recording]);
  const open = recording ? undefined : () => setRecording(true);
  const add = open !== undefined && (
    <button type="button" className="add" aria-label="记一笔" onClick={open}>
      <Icon name="plus" />
    </button>
  );
  const drawn = TEMPLATES[tracker.view]({ tracker, small, add, open });
  return (
    <section ref={box} className={small ? "tracker small" : "tracker"} data-color={colorOf(tracker)} aria-label={tracker.name}>
      <a className="cover" href={`#tracker/${tracker.id}`} aria-label={`${tracker.name}：${drawn.words}`} />
      <div className="top" aria-hidden="true">
        <b>{tracker.name}</b>
        <span>{drawn.when}</span>
      </div>
      <div className="body">{drawn.body}</div>
      {drawn.below}
      {recording && <EntryForm tracker={tracker} done={() => setRecording(false)} />}
    </section>
  );
}
