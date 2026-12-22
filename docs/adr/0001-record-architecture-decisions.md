# ADR 0001: Record architecture decisions

- Status: Accepted
- Date: 2026-12-22
- Related: [docs/README.md](../README.md)

## Context

Coding agents write much of this code. They need the reasons, not only the result.

## Decision

Use AgentHerd's format: one file `NNNN-slug.md` per decision, with Status, Date, Related, Context,
Decision, Alternatives and Consequences. Status is `Proposed`, `Accepted`, `Superseded by NNNN` or
`Rejected`. Only the maintainer accepts. An accepted ADR changes only in its status and links.
`README.md` lists every ADR.

## Alternatives

- Plans only: they say how, not why.

## Consequences

- `scripts/check-docs.mjs` checks the index and the format.
