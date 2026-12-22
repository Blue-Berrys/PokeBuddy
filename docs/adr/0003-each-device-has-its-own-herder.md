# ADR 0003: Each device has its own Herder

- Status: Accepted
- Date: 2026-12-22
- Related: [working with AgentHerd](../design/2026-12-22-working-with-agentherd.md)

## Context

One Herder for all devices needs a lock and full state sync before the phone can do anything.

## Decision

The phone has its own Herder, conversation, memory and model key. It acts only on the phone, in one
Pi loop. Work for a computer is handed to that computer's Herder.

## Alternatives

- One Herder with replicated state: one conversation everywhere, but nothing works before sync does.
- The phone as a remote control: useless when the computer is off.

## Consequences

- The phone works alone from the first version.
- The Herders do not know each other's conversations.
- AgentHerd records the same decision as its ADR 0130, still proposed there.
