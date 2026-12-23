import type { EntryValues, EntryView, TrackerView } from "@pokebuddy/runtime/page";
import { useState } from "react";
import { send } from "./runtime.ts";

/** For <input type="datetime-local">, which has no time zone. */
function inputTime(at: number): string {
  return new Date(at - new Date(at).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function EntryForm({ tracker, entry, done }: { tracker: TrackerView; entry?: EntryView; done?: () => void }) {
  const start = () => Object.fromEntries(Object.entries(entry?.values ?? {}).map(([name, value]) => [name, String(value)]));
  const [draft, setDraft] = useState<Record<string, string>>(start);
  // Empty means now, so that a page left open does not record an old time.
  const [at, setAt] = useState(entry === undefined ? "" : inputTime(entry.at));
  const set = (name: string, value: string) => setDraft({ ...draft, [name]: value });

  // The app fills in the calculated ones.
  const fields = tracker.fields.filter(({ formula }) => formula === undefined);
  const values: EntryValues = {};
  for (const { name, type } of fields) {
    const text = (draft[name] ?? "").trim();
    if (text === "") continue;
    values[name] = type === "number" ? Number(text) : type === "check" ? text === "true" : text;
  }
  const save = () => {
    // Seconds are not shown, so an unchanged time keeps them.
    const millis = at === "" ? Date.now() : entry !== undefined && at === inputTime(entry.at) ? entry.at : new Date(at).getTime();
    send({ name: "entry.save", trackerId: tracker.id, id: entry?.id ?? null, at: millis, values });
    if (entry === undefined) {
      setDraft({});
      setAt("");
    }
    done?.();
  };
  // In the chat an entry is of now. Another time is set on the page of the tracker.
  const quick = entry === undefined && done !== undefined;
  return (
    <section className={done === undefined ? "group form" : "form"}>
      {fields.map(({ name, type, unit }, index) => (
        <label key={name}>
          {name}
          {unit !== undefined && `（${unit}）`}
          {type === "check" ? (
            <select value={draft[name] ?? ""} onChange={(event) => set(name, event.target.value)}>
              <option value="">不填</option>
              <option value="true">是</option>
              <option value="false">否</option>
            </select>
          ) : (
            <input
              type={type}
              autoFocus={quick && index === 0}
              step="any"
              inputMode={type === "number" ? "decimal" : undefined}
              maxLength={500}
              value={draft[name] ?? ""}
              onChange={(event) => set(name, event.target.value)}
            />
          )}
        </label>
      ))}
      {!quick && (
        <label>
          时间{entry === undefined && "（不填就是现在）"}
          <input type="datetime-local" value={at} onChange={(event) => setAt(event.target.value)} />
        </label>
      )}
      <div className="pair">
        {done !== undefined && (
          <button type="button" className="quiet" onClick={done}>
            取消
          </button>
        )}
        <button type="button" className="primary" disabled={Object.keys(values).length === 0 || (entry !== undefined && at === "")} onClick={save}>
          {entry === undefined ? "记一笔" : "保存"}
        </button>
      </div>
    </section>
  );
}
