# ADR 0004: Node inside the app, with a Capacitor UI

- Status: Accepted
- Date: 2026-12-22
- Related: [02-architecture](../spec/02-architecture.md), [plan 001](../../plans/001-a-test-apk-proves-the-runtime.md)

## Context

The Herder and Pi are TypeScript for Node. The phone needs a runtime, a UI and native access.

## Decision

Embed Node 24 as a library in the app process. Build the UI with React in Capacitor. Write system
access in Kotlin. Plan 001 passed on an x86_64 emulator. The first public release also needs a pass on a
real ARM phone.

## Alternatives

- Node as a separate executable in the APK: the fallback if the library fails.
- A Linux system in the app, as dsh-go has on Android: too heavy for a Herder without coding agents.
- Everything in Kotlin: no reuse of the Herder, and two versions to keep equal.

## Consequences

- The app carries a Node build for each processor type.
- The library is large: a debug APK with both processor types is 260 MB. Releases need one APK per type.
- The Node build is a prerelease made by a third party, pinned by checksum. If it is abandoned, we build
  our own.
- We load it with our own small C++ file instead of the `@capawesome/capacitor-nodejs` plugin: its
  messages go through the web view, and tool calls must reach Kotlin without passing the page.
- iOS needs Node without a JIT. [ADR 0020](0020-ios-runs-node-without-a-jit-installed-by-the-owner.md) decides it.
