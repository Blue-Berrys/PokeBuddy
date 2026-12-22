# Plan 006: A tracker is on the home screen, and one tap records

> **Executor instructions:** Follow the steps in order and run every **Verify**. If a STOP condition
> happens, stop and report. When done, set the state in `plans/README.md`.

## Status

- Version: V1
- Size: M
- Risk: MEDIUM (private records become visible on the home screen)
- Depends on: plan 005
- Planned at: `b97472a`, 2026-12-23

## Why this matters

Recording a weight should not need opening the app and finding a page.

## Current state

Trackers can be seen and filled only on the pages of the app.

## Scope

**In scope:** one kind of Android widget with the newest entry and a button to record; the small window
for it; adding it from the page of a tracker.

**Out of scope:** charts in the widget, cards of phone makers, reminders, the lock screen.

## Steps

### Step 1: The copy and the entry

**Verify:** `pnpm test` → an entry sent twice is saved once; every change reaches the widgets.

### Step 2: The widget and its window

**Verify:** on the emulator: add, record, record while the app is not running, open the page, delete the
tracker, choose another, restart the phone, dark mode.

## Results

2026-12-23, Android 16 x86_64 emulator with the Pixel launcher. Not run on a real phone.

| Step | Result |
| --- | --- |
| 1 | 30 unit tests pass on Node 24.5.0 |
| 2 | All passed, with fields of all four types |

Not run: a launcher that cannot add widgets from an app, adding from the launcher's own list, an entry
that Node refuses or answers late, and the release build on a device.

## Done criteria

- [x] Every Verify gives the expected result
- [x] Spec, ADR index and scenario table updated
- [x] `plans/README.md` state updated

## STOP conditions

- A widget needs a permission.
- Kotlin would have to write to SQLite.
