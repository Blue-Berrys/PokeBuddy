import type { DeviceStorage } from "@agentherd/devices";
import type { Store } from "./store.ts";

type Known = ReturnType<DeviceStorage["known"]>[number];
type Out = ReturnType<DeviceStorage["out"]>[number];
type Link = NonNullable<ReturnType<DeviceStorage["link"]>>;

/** What the phone knows about the herd. Keys are never here: they are in the key vault. */
export function deviceStorage(store: Store): DeviceStorage {
  const { db } = store;
  db.exec(`
    CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS device_out (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS device_in (id TEXT PRIMARY KEY, at INTEGER NOT NULL);
  `);
  const all = <T>(sql: string): T[] => db.prepare(sql).all().map((row) => JSON.parse(row.json as string) as T);
  return {
    link: () => {
      const json = store.meta("herd");
      return json === undefined ? undefined : (JSON.parse(json) as Link);
    },
    setLink: (link) => {
      if (link === undefined) db.exec("DELETE FROM meta WHERE key = 'herd'");
      else store.setMeta("herd", JSON.stringify(link));
    },
    known: () => all<Known>("SELECT json FROM devices ORDER BY rowid"),
    putKnown: (device) => {
      db.prepare("INSERT INTO devices VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET json = excluded.json").run(device.id, JSON.stringify(device));
    },
    dropKnown: (id) => void db.prepare("DELETE FROM devices WHERE id = ?").run(id),
    out: () => all<Out>("SELECT json FROM device_out ORDER BY seq"),
    putOut: (message) => void db.prepare("INSERT INTO device_out (id, json) VALUES (?, ?)").run(message.id, JSON.stringify(message)),
    dropOut: (id) => void db.prepare("DELETE FROM device_out WHERE id = ?").run(id),
    noteIn: (id, at) => db.prepare("INSERT OR IGNORE INTO device_in VALUES (?, ?)").run(id, at).changes === 1,
    dropInBefore: (at) => void db.prepare("DELETE FROM device_in WHERE at < ?").run(at),
    transaction: (run) => store.transaction(run),
  };
}
