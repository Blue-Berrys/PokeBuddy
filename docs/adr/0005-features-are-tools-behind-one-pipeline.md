# ADR 0005: Features are tools behind one pipeline

- Status: Accepted
- Date: 2026-12-22
- Related: [03-tools](../spec/03-tools.md), [04-security](../spec/04-security.md)

## Context

The list of features will grow, and later includes other devices and MCP servers. If each feature has
its own path, each one repeats permissions, confirmation and recovery, and one of them gets it wrong.

## Decision

- A feature is a tool with a versioned declaration. Sources put tools in one catalog.
- Every call goes through one pipeline: check, permission, confirm, record, run, record.
- Native code has the last word: a safety gate and native cards.
- An action with an unknown result is not repeated without the owner.

## Alternatives

- Features written into the Herder: faster for the first three, then every addition changes the core.
- A plugin system with third-party code now: an SDK, review and a sandbox before there are users.

## Consequences

- A new phone tool is one declaration and one Kotlin module.
- The first tool costs more, because the pipeline comes with it.
