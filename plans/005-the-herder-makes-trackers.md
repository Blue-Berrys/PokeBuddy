# Plan 005: The Herder makes a tracker, and the owner records with it

> **Executor instructions:** Follow the steps in order and run every **Verify**. If a STOP condition
> happens, stop and report. When done, set the state in `plans/README.md`.

## Status

- Version: V1
- Size: L
- Risk: MEDIUM (records such as body weight are private)
- Depends on: plan 004
- Planned at: `29d9b59`, 2026-12-22

## Why this matters

The owner says "I want to record my weight" and gets a small tool for it, without another app. The
Herder can read the records and answer questions about them.

## Current state

The Herder remembers sentences. It has no place for numbers over time, and "new" makes only a
conversation.

## Scope

**In scope:** trackers and entries in SQLite; three tools; the pages to record, see, correct and delete;
a switch for each tracker that stops the Herder from reading its entries.

**Out of scope:** widgets on the home screen (the next plan, on the same data), changing the fields of a
tracker, export, reminders.

## Steps

### Step 1: Data and tools

`tracker.create` asks with a native card. `tracker.add` and `tracker.read` run without one by default.

**Verify:** `pnpm test` → values are checked against the fields; a tracker with reading off gives nothing;
entries survive a restart.

### Step 2: The pages

**Verify:** on the emulator: create by a sentence, record by hand, a chart, correct, delete.

### Step 3: A real model

**Verify:** a real model makes a weight tracker from one sentence, adds an entry and answers a question
from the entries.

## Results

2026-12-23, Android 16 x86_64 emulator. Not run on a real phone.

| Step | Result |
| --- | --- |
| 1 | 29 unit tests pass on Node 24.5.0 |
| 2 | With the fake service: a refused card made nothing; an allowed one made the tracker. An entry by hand, the chart, a correction and both kinds of deletion worked. With reading off, the Herder was refused |
| 3 | `claude-haiku-4-5`, through the maintainer's gateway: made a weight tracker from one sentence, added two entries and gave the right difference |

The real model found a bug: a read up to 00:05 left out an entry of 00:05:33. The end now means its whole
minute, with a test.

Fields of the types check and date were checked in unit tests only.

## Done criteria

- [x] Every Verify above ran, with its result in "Results"
- [x] Spec, ADR index and scenario table updated
- [x] `plans/README.md` state updated

## STOP conditions

- A tracker needs code from the model to work.
- The Herder can read entries while reading is off.
