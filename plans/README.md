# Plans

A plan is a list of steps an agent can execute without guessing. Copy [TEMPLATE.md](TEMPLATE.md) to
`NNN-<outcome-in-kebab-case>.md`. Plans are never deleted; their state changes here.

States: `TODO`, `IN PROGRESS`, `DONE`, `BLOCKED: <reason>`, `REJECTED: <reason>`, `SUPERSEDED BY NNN`.

| Plan | Title | Version | Size | Depends on | State |
| --- | --- | --- | --- | --- | --- |
| [001](001-a-test-apk-proves-the-runtime.md) | A test APK proves the runtime and one tool from end to end | V1 | L | — | DONE (emulator only; real phone pending) |
| [002](002-the-owner-chats-and-a-broken-turn-goes-on.md) | The owner chats with a real model, and a broken turn goes on | V1 | L | 001 | DONE (emulator only; real phone pending) |
| [003](003-the-herder-uses-the-calendar-and-remembers.md) | The Herder uses the calendar, clipboard and notifications, and remembers | V1 | L | 002 | DONE (emulator only; real phone pending) |
| [004](004-a-signed-apk-updates-itself.md) | A signed APK is ready to publish and updates itself | V1 | M | 003 | DONE (emulator only; real phone pending) |
| [005](005-the-herder-makes-trackers.md) | The Herder makes a tracker, and the owner records with it | V1 | L | 004 | DONE (emulator only; real phone pending) |
| [006](006-a-tracker-on-the-home-screen.md) | A tracker is on the home screen, and one tap records | V1 | M | 005 | DONE (emulator only; real phone pending) |
| [007](007-the-herder-keeps-what-the-owner-said.md) | The Herder keeps what the owner said, with proof and undo | V1 | L | 003 | DONE (emulator only; real phone pending) |
| [008](008-the-phone-joins-the-owners-devices.md) | The phone joins the owner's devices and shows who is online | V2 | L | — | DONE (emulator only; real phone pending) |
| [009](009-an-iphone-runs-the-same-app.md) | An iPhone runs the same app, signed by its owner | V1 | L | 007 | IN PROGRESS (simulator only; real iPhone pending) |
| [010](010-the-phone-shows-the-tasks-on-the-computers.md) | The phone shows the tasks on the owner's computers | V2 | M | 008 | DONE (emulator only; real phone pending) |
| [011](011-the-owner-gives-a-computer-work-from-the-phone.md) | The owner gives a computer work from the phone | V2 | L | 010 | DONE (emulator only; real phone pending) |
| [012](012-the-owner-answers-approvals-on-the-phone.md) | The owner answers a computer's approvals on the phone | V2 | S | 011 | DONE (emulator only; real phone pending) |
| [013](013-the-owner-signs-sensitive-approvals-on-the-phone.md) | The owner signs a computer's sensitive approvals on the phone | V2 | M | 012 | IN PROGRESS (emulator only; security review and real phone pending) |

Next: the first public release. What it still needs is in [05](../docs/spec/05-delivery.md).
