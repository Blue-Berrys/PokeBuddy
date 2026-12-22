# ADR 0008: Widgets draw from a copy, and only Node writes

- Status: Accepted
- Date: 2026-12-23
- Related: [ADR 0007](0007-trackers-are-data-not-code.md), [plan 006](../../plans/006-a-tracker-on-the-home-screen.md)

## Context

A widget must be drawn at any time, also right after a restart of the phone. The records are in SQLite,
which Node owns, and Node needs a moment to start.

## Decision

Node sends Kotlin all trackers with their newest entry after every change and at every start. Kotlin keeps
this copy in its private preferences and draws from it. A new entry goes to Node, which checks and saves
it. The window closes only after Node has answered. A second try has the same id, so it cannot record twice.

## Alternatives

- Kotlin reads and writes SQLite itself: faster, but the checks and the tables would exist twice.
- The widget asks Node each time: one copy less, but an empty widget while Node starts.

## Consequences

- The newest entry of each tracker is stored twice, both times in the app's private folder.
- A widget can be out of date only until the app starts the next time.
