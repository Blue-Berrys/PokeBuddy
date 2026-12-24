# ADR 0006: Android first, as an APK

- Status: Accepted
- Date: 2026-12-22
- Related: [05-delivery](../spec/05-delivery.md)

## Context

The first users are developers. Stores add review and rules; iOS limits background work and needs a Mac.

## Decision

Android first. Signed APKs on GitHub Releases. No app store.

## Alternatives

- Google Play and Chinese stores: more reach, more review.
- Both platforms at once: twice the native work before the design is proven.

## Consequences

- The signing key must be kept for good; without it nobody can update.
- The final `applicationId` is fixed before the first public APK (Q06).
- iOS came later, without a store: [ADR 0018](0018-ios-runs-node-without-a-jit-installed-by-the-owner.md).
