# 02. Architecture

Applied ADRs: [0003](../adr/0003-each-device-has-its-own-herder.md),
[0004](../adr/0004-node-in-the-app-with-capacitor.md),
[0005](../adr/0005-features-are-tools-behind-one-pipeline.md),
[0008](../adr/0008-widgets-draw-from-a-copy.md),
[0013](../adr/0013-the-phone-pairs-with-agentherds-own-code.md),
[0020](../adr/0020-ios-runs-node-without-a-jit-installed-by-the-owner.md).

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

## On an iPhone

Swift takes the place of Kotlin, with the same messages to and from Node. Where the spec says Kotlin, Swift has the
same duty on an iPhone unless a page says otherwise.

| | Android | iPhone |
| --- | --- | --- |
| Node | 24.5.0, with JIT | 24.24.0, `--jitless` |
| Secrets | Encrypted with Android Keystore | Keychain, this device only, readable after the first unlock |
| The owner's choices | Private preferences | `UserDefaults` of the app |
| While a turn runs | Foreground service | About half a minute of background time |

The keychain outlives a deleted app, so a first start deletes what is left there.

## Who does what

| Layer | Does | Does not |
| --- | --- | --- |
| UI | Shows state, sends the owner's input | Decide, run tools, hold keys |
| Herder | Talks, picks tools from the catalog | Know any single feature |
| Pipeline | Runs every tool call in the same steps ([03](03-tools.md)) | Get bypassed by any source |
| Kotlin | Checks last, asks the owner, acts | Trust that Node already checked |

The page must look right in web view 113, because phones may keep an old one: a color function it does not know
leaves the whole page without colors. The build refuses the ones we know of.

Dependencies point down. The UI and the Herder never call a capability module directly.

## Storage

| Data | Where |
| --- | --- |
| Conversations, memories, trackers, action records | SQLite in the app's private folder |
| Pictures in the conversation | Small JPEG files in the app's private folder; SQLite holds their ids |
| Watches; for each message they used, its sender, time and hash | SQLite. The words of messages are not kept |
| What the widgets show: each tracker with its newest entry | A copy in Kotlin's private preferences |
| The owner's choice for each tool, and which message sources are on | Kotlin's private preferences, so Node and the page cannot change it alone |
| The paired devices, the sync server's address, messages on their way | SQLite |
| A copy of the tasks and project folders on the owner's computers; what the phone asked of them, for 40 days | SQLite |
| Model keys, and the keys of this device and the herd | Encrypted with keys from Android Keystore; never in SQLite |

Every conversation, message, action and memory has a globally unique id, a time and the `deviceId`
made at first start.

## Other devices (V2)

The runtime joins the owner's herd with AgentHerd's `packages/devices`. While the app runs it stays
connected to the sync server and tries again after a break. Nothing keeps it connected in the
background yet (Q05). The devices tell each other their name, system, version, type, what they
understand, and whether they are online.

A computer sends its tasks only when the owner allowed this phone there. The phone keeps the newest
state of each task, shows it also while the computer is offline, and cannot change it. It deletes the
copies when the computer says the switch is off, or when that device is not paired any more. Tasks that
ended more than 7 days ago are not shown.

Work for a computer is a command with its own id. The phone saves it before it sends it, and shows it as waiting until the
computer answers done, refused or unsure. Without an answer within 24 hours it says so. Sending again makes a new
command that names the old one, so the computer can refuse it when the old one ran after all.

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
