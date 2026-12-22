# 05. Delivery

## Scenarios

| ID | Scenario | Version |
| --- | --- | --- |
| E2E-CHAT | The owner sets a model service and gets a streamed answer | V1 |
| E2E-ALARM | "Wake me at 7" shows a card; after the owner allows it, the alarm exists | V1 |
| E2E-DENY | The owner refuses a card; nothing runs and the Herder says so | V1 |
| E2E-PERMISSION | A refused calendar permission fails the tool and does not break the chat | V1 |
| E2E-RESUME | The app is killed during a turn; after a restart the turn can continue and no write runs twice | V1 |
| E2E-NEW-TOOL | A test tool is added by a declaration and a module only | V1 |

E2E-CHAT, E2E-ALARM, E2E-DENY and
E2E-PERMISSION ([plan 003](../../plans/003-the-herder-uses-the-calendar-and-remembers.md)) were run by script on the emulator, and E2E-RESUME for a kill in an
answer and at the card ([plan 002](../../plans/002-the-owner-chats-and-a-broken-turn-goes-on.md)). No E2E
test is in the repository yet; unit tests cover retry and recovery.

## Test levels

| Level | Covers |
| --- | --- |
| Unit | Declarations, pipeline, recovery, safety gate rules |
| Emulator | The scenarios, with a local fake model service |
| Real ARM phone | Node on ARM, background running on a vendor system, 16 KB pages where possible |

An emulator run does not replace a real phone. A public release needs at least one real ARM phone.

## Release

Signed APKs on GitHub Releases, with checksums. The app can check for and install a newer release
before the first public version. No app store.
