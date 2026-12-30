# 05. Delivery

## Scenarios

| ID | Scenario | Version |
| --- | --- | --- |
| E2E-CHAT | The owner sets a model service and gets a streamed answer | V1 |
| E2E-ANTHROPIC | The owner adds a second service, with the Anthropic API, and switches to it in the chat; the conversation goes on, and tools work | V1 |
| E2E-ALARM | "Wake me at 7" shows a card; after the owner allows it, the alarm exists | V1 |
| E2E-CALENDAR | After the system's question and a card, an event is in the calendar, and the Herder finds it there | V1 |
| E2E-WEB | Asked for today's news, the Herder searches, reads a page and answers with links; a link nobody gave it is refused | V1 |
| E2E-MAP | "Take me to the station" shows a card with the destination; after the owner allows it, the map app opens with it | V1 |
| E2E-DENY | The owner refuses a card; nothing runs and the Herder says so | V1 |
| E2E-OFFER | Asked for a trip plan, the Herder answers with the plan and offers to add it to the calendar; a card shows only after the owner agrees. Asked for an event, it shows the card at once | V1 |
| E2E-PERMISSION | A refused calendar permission fails the tool and does not break the chat | V1 |
| E2E-RESUME | The app is killed during a turn; after a restart the turn can continue and no write runs twice | V1 |
| E2E-TRACKER | One sentence makes a tracker after a card; the owner records by hand; the Herder answers from the entries, and is refused when reading is off | V1 |
| E2E-SHOW | A new tracker appears in the chat; the owner records in it there; after a restart it is still there with the entry; "show" puts it into the chat again, and the first one stays | V1 |
| E2E-CHANGE | The Herder adds the BMI to the weight tracker after a card; the entries that are there show it, and nobody types it | V1 |
| E2E-TEMPLATES | A goal adds up what the owner records with one tap; a streak counts today after one tap | V1 |
| E2E-SMS | After two cards and the system's question, a bank's text message fills the spending; one with a code does not; those that arrive while the app is not running are there at the next start | V1 |
| E2E-NOTIFICATION | A notification fills the same tracker; when the bank reports the same payment, it counts once | V1 |
| E2E-SHARE | A picture and words shared from other apps wait in the message field; after the owner sends them the model sees the picture; it is still in the chat after a restart; one sent during an answer waits for its end | V1 |
| E2E-PICTURE | On an iPhone the owner picks a picture in the chat; it waits in the message field, and the model sees it after the owner sends it | V1 |
| E2E-UNDO | The chat offers to open a new event in the calendar, and "undo" removes it | V1 |
| E2E-QUEUE | Words sent during an answer wait, and are answered after it | V1 |
| E2E-REMIND | A reminder comes while the app is not running; "in 10 minutes" plans it once more | V1 |
| E2E-REPORT | A report runs while the app is not running; its answer is a notification and in the chat | V1 |
| E2E-AWAY | The owner leaves during an answer; a notification shows it, and goes away when they are back | V1 |
| E2E-BACKGROUND | The page shows that the battery is limited; after the owner allows it in the system's question, it shows that too | V1 |
| E2E-WIDGET | A widget shows the newest entry; the owner records from it while the app is not running; it survives a restart of the phone | V1 |
| E2E-MEMORY | After some talk, a fact the Herder did not write down is in the memories with the owner's words; the owner takes it back | V1 |
| E2E-UPDATE | An older release finds, downloads and installs a newer one; conversations and settings stay | V1 |
| E2E-PAIR | The owner opens a computer's link on the phone; both show the same digits; after the yes on the computer each shows the other online, also after a restart of the app; then the phone leaves | V2 |
| E2E-TASKS | The phone says when a computer does not let it see tasks; after the owner allows it, it shows them with report and open approvals, also after a restart and while the computer is offline; the switch off removes them | V2 |
| E2E-GIVE | The owner asks for a change in a project; after the card the computer starts the task, and the chat shows how it goes; the owner adds words and ends it; with the computer off it waits and can be taken back | V2 |
| E2E-APPROVE | A task on the computer asks; the owner refuses on the phone and the command does not run; a task that stopped for it says 你拒绝了, not 失败; the next one is allowed on the phone and runs; the card closes on both sides; one that belongs in the chat can only be refused | V2 |
| E2E-SIGN | The owner turns the switch on at the computer and both sides show the same digits; a task wants to send a message in 企业微信; closing the card sends nothing; after the screen lock it is sent once, with what the card showed | V2 |
| E2E-NEW-TOOL | A test tool is added by a declaration and a module only | V1 |

E2E-CHAT, E2E-ALARM, E2E-DENY and
E2E-PERMISSION ([plan 003](../../plans/003-the-herder-uses-the-calendar-and-remembers.md)) were run by script on the emulator, and E2E-RESUME for a kill in an
answer and at the card ([plan 002](../../plans/002-the-owner-chats-and-a-broken-turn-goes-on.md)). `apps/mobile/scripts/e2e.mjs`
runs seventeen of the scenarios, also in CI. It deletes the app's data, so use a throwaway emulator.

`apps/mobile/scripts/e2e-ios.mjs` runs E2E-CHAT, -ANTHROPIC, -DENY, -PERMISSION, -CALENDAR, -SHOW, -PICTURE and -RESUME in an iOS
simulator that it makes and deletes. They passed on 2026-12-24 with iOS 27.2. E2E-ALARM needs a real iPhone: that simulator
refuses AlarmKit to every app without asking the owner. **Nothing was run on a real iPhone yet.**

## Test levels

| Level | Covers |
| --- | --- |
| Unit | Declarations, pipeline, recovery, safety gate rules |
| Emulator | The scenarios, with a local fake model service |
| Real ARM phone | Node on ARM, background running on a vendor system, 16 KB pages where possible |

An emulator run does not replace a real phone. A public release needs at least one real ARM phone.

## Release

Signed APKs on GitHub Releases, with checksums. No app store. The owner checks for a newer release in
Settings and installs it from there.

`node scripts/release.mjs` in `apps/mobile` builds one APK for each processor type into `out/`; it
publishes nothing. The version is the one in `apps/mobile/package.json`, and the release tag is
`v<version>`. Keep the names of the files: the app finds its APK by them.

`node scripts/release-ios.mjs` builds an IPA without a signature on a Mac. Everyone signs it with their own Apple
account: [installing on an iPhone](../ios-install.md). `release.yml` does not build it yet.

## Automation

| Workflow | Runs on | Does |
| --- | --- | --- |
| `ci.yml` | Every pull request and `main` | Docs, types and unit tests; a release build with a throwaway key; a debug APK for ARM phones, kept for 7 days; the scenarios of `e2e.mjs` on an x86_64 emulator: E2E-CHAT, -ANTHROPIC, -DENY, -ALARM, -SHOW, -CHANGE, -TEMPLATES, -SMS, -NOTIFICATION, -UNDO, -QUEUE, -REMIND, -REPORT, -AWAY, -SHARE, -BACKGROUND and -RESUME; an IPA without a signature, kept for 7 days |
| `release.yml` | A tag `v<version>` on `main` | The same checks, then signed APKs and checksums in a **draft** release |

The maintainer publishes the draft; until then the app does not find it. The other scenarios
are still run by hand.

The signing key is in the secrets of the GitHub environment `release`: `SIGNING_KEYSTORE_BASE64`,
`SIGNING_STORE_PASSWORD`, `SIGNING_KEY_ALIAS` and `SIGNING_KEY_PASSWORD`. Without them the release
workflow stops. GitHub is not the backup: secrets cannot be read back.

Before the first public release:

- a pass on a real ARM phone (ADR 0004);
- the real signing key, made and backed up by the maintainer.
