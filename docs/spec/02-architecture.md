# 02. Architecture

Applied ADRs: [0003](../adr/0003-each-device-has-its-own-herder.md),
[0004](../adr/0004-node-in-the-app-with-capacitor.md),
[0005](../adr/0005-features-are-tools-behind-one-pipeline.md),
[0008](../adr/0008-widgets-draw-from-a-copy.md).

```
React UI (Capacitor web view)
   |  commands down, events up
Node 24, in the app process
   Herder (Pi loop)
   Tool catalog  <- phone tools, memory; later commands to computers, MCP
   Action pipeline
   SQLite
   |  capability calls
Kotlin
   Safety gate -> capability modules (alarm, calendar, ...)
   Confirmation cards, key vault, foreground service
```

## Who does what

| Layer | Does | Does not |
| --- | --- | --- |
| UI | Shows state, sends the owner's input | Decide, run tools, hold keys |
| Herder | Talks, picks tools from the catalog | Know any single feature |
| Pipeline | Runs every tool call in the same steps ([03](03-tools.md)) | Get bypassed by any source |
| Kotlin | Checks last, asks the owner, acts | Trust that Node already checked |

Dependencies point down. The UI and the Herder never call a capability module directly.

## Storage

| Data | Where |
| --- | --- |
| Conversations, memories, trackers, action records | SQLite in the app's private folder |
| What the widgets show: each tracker with its newest entry | A copy in Kotlin's private preferences |
| The owner's choice for each tool | Kotlin's private preferences, so Node and the page cannot change it alone |
| Model keys | Encrypted with a key from Android Keystore; never in SQLite |

Every conversation, message, action and memory has a globally unique id, a time and the `deviceId`
made at first start. This is all V1 prepares for sync; no sync code is written before V2.

## Interruptions

- State is saved after each step of a turn: model answer, tool started, tool ended.
- When the connection to the model service breaks or the service is busy, the page shows the service's own
  reason. The unfinished answer is dropped and asked for again,
  at most 3 times in a row. Then the turn is shown as failed, and the owner can continue it.
- An answer the owner stopped stays visible, but the model does not see it again.
- After a restart the turn is shown as interrupted. The owner can continue it.
- A tool that started and has no saved end is **unsure**. A read may run again. Anything else is
  shown to the owner, who decides.
- The foreground service runs while a turn runs. Whether it also stays on when idle is Q05.
