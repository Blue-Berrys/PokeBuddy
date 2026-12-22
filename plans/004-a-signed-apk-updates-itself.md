# Plan 004: A signed APK is ready to publish and updates itself

> **Executor instructions:** Follow the steps in order and run every **Verify**. If a STOP condition
> happens, stop and report. When done, set the state in `plans/README.md`.

## Status

- Version: V1
- Size: M
- Risk: HIGH (the application id and the signing key can never change after the first release)
- Depends on: plan 003, open question Q06
- Planned at: `f304108`, 2026-12-22

## Why this matters

There is no store, so the app must bring its own updates ([05](../docs/spec/05-delivery.md)). The first
public version already needs this, or its users are stuck on it.

## Current state

Only a debug APK with two processor types exists: 260 MB, with a temporary application id.

## Scope

**In scope:** the final application id, release signing, one compressed APK per processor type, a
release script, "check for updates" in Settings.

**Out of scope:** publishing a release (it needs a real ARM phone), automatic checks, CI builds.

## Steps

### Step 1: The release build

**Verify:** on the emulator, the signed and shrunk release APK starts, chats and runs a tool.

### Step 2: Updates

Node asks GitHub for the newest release, downloads the APK and compares its SHA-256. Kotlin checks the
package and the version. The system asks the owner and compares the signature.

**Verify:** `pnpm test` → a file with a wrong checksum is not installed. On the emulator, an older
release updates itself from a local server and keeps its conversations.

## Results

2026-12-22, Android 16 x86_64 emulator, signed with a throwaway key. Not run on a real phone.

| Step | Result |
| --- | --- |
| 1 | The shrunk release APK started, chatted with the fake service and set an alarm after the card. One processor type is 42 MB (arm64) or 44 MB (x86_64). The arm64 APK was built, not run |
| 2 | 22 unit tests pass on Node 24.5.0. From a local server, 0.1.0 refused a damaged download, then updated itself to 0.1.1; the conversation and the model settings stayed. With the real address, the app says it is up to date, because nothing is released |

Not checked: that a saved model key survives an update, and that the system refuses an APK signed with
another key.

## Done criteria

- [x] Every Verify above ran, with its result in "Results"
- [x] Q06 is answered
- [x] Spec and scenario table updated
- [x] `plans/README.md` state updated

## STOP conditions

- The signing key or its password would enter the repository or a log.
- An update loses the owner's data.
