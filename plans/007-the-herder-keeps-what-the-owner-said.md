# Plan 007: The Herder keeps what the owner said, with proof and undo

> **Executor instructions:** Follow the steps in order and run every **Verify**. If a STOP condition
> happens, stop and report. When done, set the state in `plans/README.md`.

## Status

- Version: V1
- Size: L
- Risk: MEDIUM (changes stored memories; adds requests to the owner's model service)
- Depends on: plan 003
- Planned at: `2146898`, 2026-12-23

## Why this matters

A fact the model did not write down in its turn is lost, and Chinese search hardly works. The stored
form should be right before the first release ([ADR 0010](../docs/adr/0010-memory-follows-agentherds-rules.md)).

## Current state

`packages/runtime/src/memory.ts` keeps lines of text without kind, source or history.

## Scope

**In scope:** kinds, evidence, checks, undo, search, the review after a turn, its switch, the page.

**Out of scope:** vectors, nightly clean-up, projects and lessons, sharing with AgentHerd.

## Steps

### Step 1: Rules and search

`packages/runtime/src/memory-rules.ts`, without the database.

**Verify:** `pnpm test` → a made-up quote, a question and a secret are refused; "喜欢什么茶" finds "我喜欢喝茶".

### Step 2: Store and tools

New columns and a table of revisions. Old memories become `owner`.

**Verify:** `pnpm test` → a database of the last version opens with its memories; the same words are kept
once; undo brings back the earlier state.

### Step 3: The review

One request after a turn, once enough is unread. It never delays or fails a turn.

**Verify:** `pnpm test` → a missed fact is kept; a bad answer changes nothing and is read again later;
nothing is sent while reviews are off.

### Step 4: The page

Kind, quote, undo and the switch.

**Verify:** on the emulator, in light and dark mode, with memories from the version before.

## Results

2026-12-23, Android 16 x86_64 emulator with the fake model service. Not run on a real phone.

| Step | Result |
| --- | --- |
| 1-3 | 40 unit tests pass on Node 24.5.0 |
| 4 | A memory from the version before stayed; a review added a missed fact with its quote; undo removed it; light and dark mode looked right |

Not run: a review by a real model, and a review on a phone that stops the app in the background.

## Done criteria

- [x] Every Verify gives the expected result
- [x] Spec, ADR index and scenario table updated
- [x] `plans/README.md` state updated

## STOP conditions

- A memory of an earlier version would be lost.
- A review would need to run while the app is not in use.
