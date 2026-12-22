# ADR 0004: Node inside the app, with a Capacitor UI

- Status: Proposed
- Date: 2026-12-22
- Related: [02-architecture](../spec/02-architecture.md), [plan 001](../../plans/001-a-test-apk-proves-the-runtime.md)

## Context

The Herder and Pi are TypeScript for Node. The phone needs a runtime, a UI and native access.

## Decision

Embed Node 24 as a library in the app process. Build the UI with React in Capacitor. Write system
access in Kotlin. Accept this ADR only after plan 001 passes.

## Alternatives

- Node as a separate executable in the APK: the fallback if the library fails.
- A Linux system in the app, as dsh-go has on Android: too heavy for a Herder without coding agents.
- Everything in Kotlin: no reuse of the Herder, and two versions to keep equal.

## Consequences

- The app carries a Node build for each processor type.
- iOS would need Node without a JIT, or a Swift loop. This is decided when iOS starts.
