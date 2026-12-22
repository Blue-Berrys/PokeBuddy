# Plan 002: The owner chats with a real model, and a broken turn goes on

> **Executor instructions:** Follow the steps in order and run every **Verify**. If a STOP condition
> happens, stop and report. When done, set the state in `plans/README.md`.

## Status

- Version: V1
- Size: L
- Risk: MEDIUM (model keys, and turns that restart)
- Depends on: plan 001, open question Q09
- Planned at: `e77b628`, 2026-12-22

## Why this matters

After this plan the app is useful: the owner sets a model service, chats, and finds earlier
conversations. It implements the Chat and History pages, the model part of Settings
([01](../docs/spec/01-product.md)) and "Interruptions" ([02](../docs/spec/02-architecture.md)).

## Current state

Plan 001 left a test page with one button per check, a test runtime in `packages/runtime/src/main.ts`,
a first pipeline, the safety gate and `alarm.set`. Nothing stores a conversation or a key.

## Scope

**In scope:** a small Herder on `herder-loop`; conversations in SQLite; the key vault; an
OpenAI-compatible model service; the three pages; retry after a broken connection; continue after a kill.

**Out of scope:** memory, more tools, the Tools page, other model protocols, images, folding a long
conversation, release signing.

## Steps

### Step 1: Conversations are stored

Every message is saved when it is complete. A conversation has a turn state: idle, running,
interrupted or failed.

**Verify:** `pnpm test` → a reopened store shows a running turn as interrupted.

### Step 2: The Herder runs and repairs turns

A connection error drops the unfinished answer and asks again, at most 3 times in a row. A tool call
without a saved result gets one that says what is known; it is never run again by itself.

**Verify:** `pnpm test` → retry, no retry after a refused key, stop, and continue after a kill in a tool.

### Step 3: The key vault

The key is typed into a native dialog that names the service, encrypted with Android Keystore, and
given to Node only for that service.

**Verify:** on the emulator, the key is in neither the database, the preferences file nor the log.

### Step 4: The pages

React pages for Chat, History and Settings. The test page and its commands are removed.

**Verify:** on the emulator with the fake service: E2E-CHAT, E2E-ALARM, E2E-DENY and E2E-RESUME, a
connection broken in the middle of an answer, stop, search and delete.

### Step 5: A real service answers

**Verify:** a request with a false key to a public HTTPS service shows that service's own refusal, which
proves name lookup and TLS on the phone.

## Results

2026-12-22, Android 16 x86_64 emulator. Not run on a real phone.

| Step | Result |
| --- | --- |
| 1, 2 | 14 unit tests pass on Node 24.5.0. Node 24.24.0 had hidden an SQLite binding error that stopped the app, so `.node-version` now names the embedded version |
| 3 | The two test keys were in no file of the app and not in the log. A key for one service was not offered to another |
| 4 | Passed with the fake service: chat, stop, search, delete, alarm refused, alarm allowed. A connection broken once was repaired; one that always broke failed after 3 retries. Killed in an answer: continued. Killed while the card was open: nothing ran |
| 5 | `api.deepseek.com` refused a false key with its own 401. Later the same day `claude-haiku-4-5`, through the maintainer's own gateway, answered, remembered the turn before, and called `alarm.set`: refused, no alarm; allowed, the alarm existed |

Killing the app while a tool runs was checked in unit tests only.

Known problem: after a key is saved, screenshots of the app are black until it goes to the background
and returns. The screen itself is right. The cause is not known; the key dialog blocks screenshots
on purpose.

## Done criteria

- [x] Every Verify above ran, with its result in "Results"
- [x] Q09 is answered
- [x] Spec and scenario table updated
- [x] `plans/README.md` state updated

## STOP conditions

- A write tool can run twice without a new card.
- The key has to pass through the web view.
- `herder-loop` cannot go on from stored messages.
