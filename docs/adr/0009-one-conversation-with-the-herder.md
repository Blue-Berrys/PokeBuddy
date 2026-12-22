# ADR 0009: One conversation with the Herder

- Status: Accepted
- Date: 2026-12-23
- Related: [ADR 0003](0003-each-device-has-its-own-herder.md), [01-product](../spec/01-product.md)

## Context

The app had a list of conversations. The maintainer wants to talk with one Herder in one place.

## Decision

There is one conversation. The owner can clear it, but not start a second one. The model gets its newest
turns, up to 100,000 characters of stored JSON, and always the whole last turn. The page shows the newest 500 messages.

## Alternatives

- Many conversations: known from chat apps, but the owner has to manage them.
- A summary of older turns by the model: keeps more, but costs a request and can be wrong. It can come later.

## Consequences

- What the owner said long ago is known to the Herder only through memories and trackers.
- Test builds may hold older conversations. They are not shown; clearing deletes them too.
