# Plan 001: A test APK proves the runtime and one tool from end to end

> **Executor instructions:** Follow the steps in order and run every **Verify**. If a STOP condition
> happens, stop and report. When done, set the state in `plans/README.md`.

## Status

- Version: V1
- Size: L
- Risk: HIGH (the whole architecture rests on the embedded Node)
- Depends on: nothing
- Planned at: 2026-12-22, before the first commit

## Why this matters

ADR 0004 is a guess until a phone runs it. This plan answers Q01 to Q04 before real UI is written.

## Current state

There is no code. The development computer has JDK 21, Android SDK 36 and an Android 16 x86_64
emulator. There is no real phone.

## Scope

**In scope:** a throwaway UI with one button per check, the runtime, one model turn against a local
fake service, `alarm.set` through a first version of the pipeline.

**Out of scope:** the V1 pages, real model keys, other tools, sync, release signing. The test APK uses
a temporary `applicationId`.

## Steps

### Step 1: Node starts

Choose an embedded Node 24 build. Record its source, version, license and checksum. Load it in a
minimal Capacitor app.

**Verify:** the app shows `process.version` from the embedded Node on the emulator, and the APK
contains `x86_64` and `arm64-v8a` libraries.

### Step 2: SQLite works

**Verify:** a WAL database in the app's folder survives an app restart, and an FTS5 query finds a row.

### Step 3: The Herder's code loads

Pin an AgentHerd commit. Bundle only what the phone needs. If the entry of `core` blocks this, try the
upstream Pi packages, and record which way works and why.

**Verify:** the loop runs one turn with a scripted model on the emulator.

### Step 4: A streamed turn

**Verify:** a turn against a fake model service on the computer arrives in more than one piece and
ends normally. Stopping it half way works.

### Step 5: One tool through the pipeline

**Verify:** the scripted model calls `alarm.set`. Refusing the native card sets no alarm. Allowing it
sets one. Killing the app after the start is recorded shows the action as unsure and does not repeat it.

### Step 6: Background

**Verify:** with the foreground service on and the app in the background, a turn that sends something
every minute is still running after 30 minutes.

## Results (2026-12-22, emulator, Android 16, x86_64)

| Step | Result |
| --- | --- |
| 1 | `v24.5.0 android x64`; the APK has `arm64-v8a` and `x86_64` libraries |
| 2 | WAL; 2 starts and 2 rows found after a restart |
| 3 | `herder-loop` ran a scripted turn; non-ASCII text came back whole |
| 4 | 8 pieces and a normal end; a stop after 3 pieces closed the connection |
| 5 | Refused: no alarm, no record. Killed after the start: `unsure`, no alarm, not repeated after 25 s. Allowed: the system lists an alarm for 07:00 |
| 6 | Unplugged, screen off, forced deep Doze. Run 1: the connection broke after 1.8 minutes, cause unknown. Then the test runtime was changed to log the cause of a broken request. Run 2: 32 of 32 pieces in 32 minutes |

## Done criteria

- [x] Q01 to Q04 have an answer with evidence, or say what only a real phone can show
- [x] ADR 0004 is updated for the maintainer to accept, or replaced
- [x] `plans/README.md` state updated

## STOP conditions

- No Node 24 build starts, neither as a library nor as an executable.
- A step needs code under a license that does not fit MIT.
- A check fails twice after a fix.

## Maintenance notes

The emulator is x86_64 with 4 KB pages. ARM, 16 KB pages and vendor background limits stay unproven
until a real phone runs the same checks.
