# 03. Tools

Applied ADR: [0005](../adr/0005-features-are-tools-behind-one-pipeline.md).

## Declaration

```ts
{
  name: "alarm.set",
  version: 1,
  description: "Set an alarm on this phone",
  input: { time: "HH:mm", label: "string, optional" },
  effect: "write",
  confirm: "ask",
  permissions: ["com.android.alarm.permission.SET_ALARM"],
  platforms: ["android"],
  retry: "never",
}
```

The example shows the fields; the real schema is JSON Schema.

| Field | Meaning |
| --- | --- |
| `name` | `<area>.<verb>`. Never reused for another meaning; other devices will refer to it |
| `version` | Raised when a change is not only a new optional field |
| `effect` | `read` or `write`. Missing or unknown counts as `write` |
| `confirm` | `ask` or `allow`: the default, which the owner can change. `always`: the owner cannot turn it off |
| `permissions` | System permissions it needs |
| `platforms` | Where it exists. Elsewhere it is not in the catalog |
| `retry` | `safe` or `never`: what may happen after an unknown result |

The catalog, the Tools page, permission requests and confirmation cards are all built from it.

## Sources

A source lists tools and runs them by name. V1 has two: phone tools (Kotlin) and memory (Node).
Handover (V2) and remote MCP servers (V3) are more sources. A source that is off lists nothing.
A tool from outside has no trusted hints, so it counts as `write` and `ask`.

When the list grows too long for the prompt, the Herder gets search, show and call tools over the
catalog, as in AgentHerd ADR 0110. V1 lists its few tools directly.

## Pipeline

1. **Check** the name and the input against the declaration.
2. **Permission:** ask for a missing system permission. Refused means the tool fails.
3. **Confirm:** a native card, when the declaration or the owner's choice says so.
   No answer means no.
4. **Record** the start.
5. **Run.** For phone tools, steps 2 and 3 happen in the Kotlin safety gate. It keeps the exact input
   the owner agreed to; the run names only the call's id, and works once.
6. **Record** the end: done, failed or unsure. The Herder gets the same answer.

## First tools

| Tool | Effect | What it proves |
| --- | --- | --- |
| `alarm.set` | write | A system intent |
| `calendar.list`, `calendar.create` | read, write | A runtime permission, and read against write |
| `clipboard.write` | write | A small local write |
| `notify.show` | write | Something shown while the app is in the background |
| `memory.search`, `memory.write`, `memory.remove` | read, write, write | A source without Kotlin |

**Acceptance:** a new phone tool needs one declaration and one Kotlin module, with no change to the
Herder, the pipeline or the chat UI.
