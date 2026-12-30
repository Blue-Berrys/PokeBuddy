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
  platforms: ["android", "ios"],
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
| `permissions` | Android permissions it needs. On an iPhone the Swift module asks for its own |
| `platforms` | Where it exists: `android`, `ios`. Elsewhere it is not in the catalog |
| `retry` | `safe` or `never`: what may happen after an unknown result |

The catalog, the Tools page, permission requests and confirmation cards are all built from it.

## The owner's choice

Each tool is off, asks every time, or runs without asking. The declaration gives the default. Kotlin
keeps the choice. Changing it to "do not ask" needs a native card; `always` tools do not offer it.
A tool that is off is not offered to the model, and the gate refuses it.

## Sources

A source lists tools and runs them by name. V1 has seven: phone tools (Kotlin), and the web, memory,
trackers, watches, schedules and views in the chat (Node). V2 adds work for computers (Node).
Remote MCP servers (V3) are more sources. A source that is off lists nothing.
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

On an iPhone `alarm.set` needs iOS 26 and makes an alarm of PokeBuddy itself, and `map.navigate` opens Apple Maps.
The `watch` and `schedule` tools do not exist there.

Memory has its own section below.

**Acceptance:** a new phone tool needs one declaration and one module for each of its platforms, with no change to the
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

## Schedules

Applied ADR: [0019](../adr/0019-the-herder-comes-back-at-a-time.md).

| Tool | Default |
| --- | --- |
| `schedule.create` | Asks. A reminder or a report; once, daily, on weekdays, weekly or monthly; at most 50 |
| `schedule.remove` | Asks |

- A reminder is a notification with "done" and "in 10 minutes". When it is late, it says when it was due.
- A report runs its task as a turn that sees nothing else of the conversation and gets only tools with the
  effect `read`. The answer is a notification and stays in the chat.
- A report that comes back is skipped when it is more than 3 hours late.
- A monthly one on the 31st comes on the last day of a shorter month.

## Work for a computer (V2)

Applied ADR: [0012](../adr/0012-commands-go-to-the-home-of-a-task.md).

| Tool | Default |
| --- | --- |
| `computer.find` | Runs without asking. Looks in the folders the computers listed; when none fits, asks those that are online, for at most 20 seconds |
| `computer.start` | Always asks. The card shows the computer, the folder, the owner's words and what the Herder adds |

- Both exist only while a paired computer allows this phone.
- `words` must be a part of one message the owner typed. Code refuses anything else. `context` reaches the agent marked as not
  from the owner.
- The Herder names a folder by an id the computer gave out, never by a path. With several that fit, it asks.
- The computer picks the agent and the model, and its own rules and approvals hold.
- The Herder has no tool to stop, end, add words or answer an approval. The owner does these on the page of the task.
- A sensitive approval opens a native card with the whole content, and needs a fingerprint or the screen lock.
- An approval is answered one at a time, with the text the owner saw; the computer refuses an answer to another text or to
  one that is closed. One that must be allowed in the chat or on the computer can only be refused on the phone.
- Work waits up to 24 hours for the computer. The owner can take it back until it starts, and send it again when it was
  refused or got no answer. The computer does not do the same work twice.

## Turns

- Words and pictures the owner sends during a turn wait, also over a restart, and start the next turn together. They
  can be taken back until then. "Stop" goes on with them; after a failure they wait for "continue" or the next message.
- When a turn ends and the app is not on screen 3 seconds later, a notification shows the answer or the failure. If the
  owner has not allowed notifications, the app asks once, when they are back.

## Views in the chat

Applied ADR: [0014](../adr/0014-the-herder-shows-pieces-of-the-app.md).

A result may carry `shows: { kind, id }`. The chat then draws that piece of the app below the tool step.

| Kind | Shown by | What the owner can do |
| --- | --- | --- |
| `tracker` | `tracker.create`, `tracker.update`, `tracker.add`, `tracker.read`, `ui.show` | See the newest entry, record one, open its page |
| `event` | `calendar.create` | Open it in the calendar, or undo it. Kotlin removes only events the Herder made, and the Herder learns of it |
| `alarm` | `alarm.set` | Open the clock |
| `schedule` | `schedule.create` | Open the schedules, or remove it |
| `command` | `computer.start` | See how the work goes, open its task, take it back or send it again |

- `ui.show` runs without asking by default. It changes nothing, and refuses an id that does not exist.
- A view shows the present data, also in older turns. It stays where it was shown; within one turn the same thing
  is shown once.
- An entry recorded in the chat is of now; another time is set on the page of the tracker.
- A step whose result is drawn is not listed. Other steps that went well are a quiet line; the rest stand out.
- While the owner fills in a form, an answer that still arrives does not scroll the chat.
- A result that failed, was refused or is unsure shows nothing. Neither does a thing that was deleted.
- `shows` stays on the phone. The model only gets the text of the result.

## Trackers

Applied ADRs: [0007](../adr/0007-trackers-are-data-not-code.md),
[0015](../adr/0015-a-tracker-can-change-and-calculate.md),
[0016](../adr/0016-trackers-are-drawn-from-templates.md).

| View | For | The card shows |
| --- | --- | --- |
| `line` | A number that goes up and down, such as weight | The newest number, one more number, the change, a chart of the last 7 |
| `goal` | Amounts that add up over a day, such as water | The total of today, a ring, up to 3 amounts to record with one tap |
| `total` | Amounts that add up without a goal, such as spending | The total of this month and of today, a chart of the last 14 days |
| `streak` | Done or not each day, such as exercise; needs a check field | How many days in a row, the last 7 days, a button to finish today |
| `list` | Words and everything else | The newest entry |

- A streak goes on while today is not done yet, and is counted 400 days back.
- The Herder picks the view. It may set one of six colors; otherwise the view has its own.

| Tool | Default |
| --- | --- |
| `tracker.create` | Asks, and the card lists the fields |
| `tracker.update` | Asks, and the card lists the changes |
| `tracker.add` | Runs without asking |
| `tracker.read` | Runs without asking; refused while the owner has reading off for that tracker |

- A field is a number (with a unit), a text, a check or a date. Values that do not fit are refused.
- A number can have a formula, such as `{体重} / (1.77 * 1.77)`: numbers, names of number fields the owner fills in,
  `+ - * /` and brackets. The app calculates it for every entry, rounds it to two places and does not save it. When
  a value is missing, so is the result. Forms do not ask for it.
- `tracker.update` changes the name, the view and the color, and adds fields. Entries stay. Only calculated fields can be
  removed or replaced.
- Names and fields of trackers are in every prompt. Entries are not; only `tracker.read` gives them to the
  model.
- The owner's own entries and changes do not go through the Herder.

### Filled by messages

Applied ADR: [0017](../adr/0017-messages-fill-trackers.md).

A watch fills one tracker from one source: text messages, or notifications of one app.

| Tool | Default |
| --- | --- |
| `watch.examples` | Always asks. The card shows the exact text the model gets: at most 5 messages, each digit as 0 |
| `watch.create` | Asks. The card shows the rule and what it finds in the text messages of the last 90 days |

- A pattern has fixed words, `*` for up to 60 characters of anything, and `{field}` for a number or a text. It needs at
  least two letters of fixed words. A watch has at most 5 patterns; the first that fits counts. `set` gives values
  that are always the same.
- The same words from the same sender count once: within 10 minutes for text messages, within 10 seconds for
  notifications. Another sender with the same numbers within 3 minutes means the same event. A deleted entry does not
  come back.
- Text messages that arrived while the app could not run are read from the inbox at the next start. Notifications
  that are gone by then are missed.
- Nothing is recorded from the time a source or a watch was off, unless `past_days` asks for it.
- An entry shows its sender. The owner can correct and delete it like any other.
- The page 自动记录 in Settings turns the sources on and off, shows when the last message arrived, and lets the owner
  pause and delete watches. A watch that no longer fits its tracker is marked there.

### On the home screen

Applied ADR: [0008](../adr/0008-widgets-draw-from-a-copy.md).

- A widget shows the newest entry of one tracker. The first filled field is large.
- Its button opens a small window to record an entry of now. The window closes only when the entry is saved.
- A tap elsewhere opens the page of the tracker.
- When its tracker is deleted, the widget says so and lets the owner choose another.
- Only the owner puts a widget on the home screen. The Herder has no tool for it.
