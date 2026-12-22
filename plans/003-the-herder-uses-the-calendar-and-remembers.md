# Plan 003: The Herder uses the calendar, clipboard and notifications, and remembers

> **Executor instructions:** Follow the steps in order and run every **Verify**. If a STOP condition
> happens, stop and report. When done, set the state in `plans/README.md`.

## Status

- Version: V1
- Size: L
- Risk: MEDIUM (the owner can now turn a confirmation off)
- Depends on: plan 002
- Planned at: `9c8b92f`, 2026-12-22

## Why this matters

One tool proves little. This plan adds the other first tools of [03](../docs/spec/03-tools.md), memory,
and the Tools page, and tests the promise that a phone tool is one declaration and one module.

## Current state

`alarm.set` is imported by name in `packages/runtime/src/main.ts`. The safety gate fails when a runtime
permission is missing. Every tool uses the confirmation of its declaration.

## Scope

**In scope:** `calendar.list`, `calendar.create`, `clipboard.write`, `notify.show`, the three memory
tools, permission requests, the Tools and Memories pages.

**Out of scope:** automatic memory without a tool call, meaning-based search, changing or deleting
calendar events, release signing.

## Steps

### Step 1: The gate knows every tool

Kotlin gives Node the declarations and the owner's choice for each tool. The choice is kept in Kotlin.
Changing it to "do not ask" needs a native card. The gate asks for a missing permission.

**Verify:** on the emulator, refusing that card leaves the choice as it was; a tool that is off is
not offered to the model.

### Step 2: The phone tools

**Verify:** on the emulator, each tool does its work, seen in the system itself. A refused calendar
permission fails the tool and the chat goes on (E2E-PERMISSION).

### Step 3: Memory

**Verify:** `pnpm test` → a written memory is in the next prompt; a refused removal keeps it. On the
emulator, the owner reads, edits and deletes memories.

## Results

2026-12-22, Android 16 x86_64 emulator. Not run on a real phone.

| Step | Result |
| --- | --- |
| 1 | Refusing the "do not ask" card saved nothing; agreeing saved it, and the next call ran without a card. With `alarm.set` off, a model that called it anyway got "not found" |
| 2 | Refused calendar permission: the tool failed and the chat went on. Allowed: an event was created and listed (in a local test calendar). Without a calendar, creating failed with that reason. The clipboard text could be pasted, and the notification was in the system's list |
| 3 | 16 unit tests pass on Node 24.5.0. On the emulator a memory was written, found, kept after a refused removal, removed after an allowed one, and edited and deleted by the owner |
| Real model | `claude-haiku-4-5`, through the maintainer's gateway: remembered a fact and used it in a new conversation, read the calendar, and added an event after the card |

The five phone tools needed no change in the pipeline steps. The gate, the catalog and the start of the
runtime changed once, to load every declaration and to respect the owner's choice.

Not checked: a permission refused for good, and a notification while the app is in the background.

## Done criteria

- [x] Every Verify above ran, with its result in "Results"
- [x] Spec and scenario table updated
- [x] `plans/README.md` state updated

## STOP conditions

- The web view can turn a confirmation off without a native card.
- A phone tool needs a change in the Herder, the pipeline or the chat UI.
