import { DatabaseSync } from "node:sqlite";
import type { ActionEnd, ActionLog, ToolCall } from "@herdpocket/tools";

export interface ActionRow {
  id: string;
  tool: string;
  state: string;
}

export class Store implements ActionLog {
  readonly db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS actions (
        id TEXT PRIMARY KEY, tool TEXT NOT NULL, input TEXT NOT NULL, state TEXT NOT NULL,
        text TEXT, started_at INTEGER NOT NULL, ended_at INTEGER
      );
      CREATE TABLE IF NOT EXISTS starts (id INTEGER PRIMARY KEY, at INTEGER NOT NULL);
      CREATE VIRTUAL TABLE IF NOT EXISTS notes USING fts5(text);
    `);
    // Whoever ran these is gone, and nobody saw how they ended.
    this.db.exec("UPDATE actions SET state = 'unsure' WHERE state = 'started'");
    this.db.prepare("INSERT INTO starts (at) VALUES (?)").run(Date.now());
  }

  start(call: ToolCall): void {
    this.db
      .prepare("INSERT INTO actions (id, tool, input, state, started_at) VALUES (?, ?, ?, 'started', ?)")
      .run(call.id, call.tool, JSON.stringify(call.input), Date.now());
  }

  end(id: string, state: ActionEnd, text: string): void {
    this.db.prepare("UPDATE actions SET state = ?, text = ?, ended_at = ? WHERE id = ?").run(state, text, Date.now(), id);
  }

  actions(): ActionRow[] {
    return this.db.prepare("SELECT id, tool, state FROM actions ORDER BY started_at").all() as unknown as ActionRow[];
  }
}
