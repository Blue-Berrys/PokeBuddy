# ADR 0002: HerdPocket has its own repository

- Status: Accepted
- Date: 2026-12-22
- Related: [01-product](../spec/01-product.md)

## Context

The app could live in AgentHerd as `apps/mobile` or on its own.

## Decision

A separate public repository, so that people can find, download and follow the app on its own.
MIT, like AgentHerd.

## Alternatives

- `apps/mobile` in AgentHerd: shared code and contracts change in one commit, but the app is harder
  to find and is tied to the desktop's releases.

## Consequences

- Shared code is pinned to an AgentHerd commit or release; there is no atomic change across both.
- The shared contract needs a version and tests that both sides run (V2).
