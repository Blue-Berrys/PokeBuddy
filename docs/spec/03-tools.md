# 03. Tools

Applied ADR: [0005](../adr/0005-features-are-tools-behind-one-pipeline.md).

## Declaration

```ts
{
  name: "alarm.set",
  version: 1,
  title: "设置闹钟",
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
| `title` | Its name for the owner, on the Tools page and on cards |
| `effect` | `read` or `write`. Missing or unknown counts as `write` |
| `confirm` | `ask` or `allow`: the default, which the owner can change. `always`: the owner cannot turn it off |
| `permissions` | System permissions it needs |
| `platforms` | Where it exists. Elsewhere it is not in the catalog |
| `retry` | `safe` or `never`: what may happen after an unknown result |

The catalog, the Tools page, permission requests and confirmation cards are all built from it.

## The owner's choice

Each tool is off, asks every time, or runs without asking. The declaration gives the default. Kotlin
keeps the choice. Changing it to "do not ask" needs a native card; `always` tools do not offer it.
A tool that is off is not offered to the model, and the gate refuses it.

## Sources

A source lists tools and runs them by name. V1 has four: phone tools (Kotlin), and the web, memory and
trackers (Node).
Commands to computers (V2) and remote MCP servers (V3) are more sources. A source that is off lists nothing.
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

## When the Herder acts

- The Herder changes something on the phone only when the owner asked for that very thing, or agreed
  to an offer. "Plan a trip" is not a request for calendar events.
- For a plan, a list or advice it answers in full first. Then it may make one short offer, such as
  adding the plan to the calendar, and waits.
- After a refusal it does not try the tool again unless the owner asks.

These are instructions to the model, not a safety rule. The confirmation card still guards every call
that is set to ask.

## First tools

| Tool | Effect | What it proves |
| --- | --- | --- |
| `alarm.set` | write | A system intent |
| `calendar.list`, `calendar.create` | read, write | A runtime permission, and read against write |
| `clipboard.write` | write | A small local write |
| `notify.show` | write | Something shown while the app is in the background |
| `map.navigate` | write | Opens another app; needs the app on screen, and learns no position |
| `memory.search`, `memory.write`, `memory.remove` | read, write, write | A source without Kotlin |

Memory has its own section below.

**Acceptance:** a new phone tool needs one declaration and one Kotlin module, with no change to the
Herder, the pipeline or the chat UI.

## Web

Applied ADR: [0011](../adr/0011-the-herder-looks-things-up-on-the-web.md).

| Tool | Default |
| --- | --- |
| `web.search` | Runs without asking; at most 10 results from Bing and 360, or from DuckDuckGo when both find nothing |
| `web.read` | Runs without asking; at most 8000 characters of one page |

- The Herder helps with any topic. For news, prices and facts that may have changed it searches first, and
  ends its answer with the links it used.
- `web.read` refuses a link that no search found since the app started and that the owner did not type.
- One request takes at most 12 seconds, 2 MB and 5 redirects. Files that are not text are refused.

## Memory

Applied ADR: [0010](../adr/0010-memory-follows-agentherds-rules.md).

| Kind | Holds |
| --- | --- |
| `profile` | Who the owner is and how to call them |
| `owner` | Preferences, habits and facts of their life |
| `decision` | What they settled for good; only written in a turn |
| `person` | People they know |

- `memory.write` needs the owner's words as `evidence`. Code refuses a quote the owner did not type, a
  question, an "if", and text that looks like a password, key or code.
- The newest memories, up to 4000 characters, are in every prompt as data. The rest is found with
  `memory.search`, which compares pairs of characters for Chinese and words for the rest.
- After a turn, when 10 messages of the owner or 6000 characters are unread, one more request reads them, at
  most 24,000 characters, and proposes up to 10 changes. A failed review changes nothing and shows nothing.
  The next turn tries again. Messages that hold a secret are left out.
- In Settings the owner reads, edits and deletes memories, takes back the last 20 changes one by one, and
  turns reviews off. A deleted memory cannot be brought back.

## Trackers

Applied ADR: [0007](../adr/0007-trackers-are-data-not-code.md).

| Tool | Default |
| --- | --- |
| `tracker.create` | Asks, and the card lists the fields |
| `tracker.add` | Runs without asking |
| `tracker.read` | Runs without asking; refused while the owner has reading off for that tracker |

- A field is a number (with a unit), a text, a check or a date. Values that do not fit are refused.
- Names and fields of trackers are in every prompt. Entries are not; only `tracker.read` gives them to the
  model.
- The owner's own entries and changes do not go through the Herder.

### On the home screen

Applied ADR: [0008](../adr/0008-widgets-draw-from-a-copy.md).

- A widget shows the newest entry of one tracker. The first filled field is large.
- Its button opens a small window to record an entry of now. The window closes only when the entry is saved.
- A tap elsewhere opens the page of the tracker.
- When its tracker is deleted, the widget says so and lets the owner choose another.
- Only the owner puts a widget on the home screen. The Herder has no tool for it.
