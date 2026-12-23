# ADR 0012: Work for a computer is a command to the task's home

- Status: Accepted
- Date: 2026-12-23
- Related: [0003](0003-each-device-has-its-own-herder.md),
  [working with AgentHerd](../design/2026-12-22-working-with-agentherd.md), AgentHerd's
  [ADR 0130](https://github.com/zszz3/AgentHerd/blob/main/docs/adr/0130-each-device-has-its-own-herder.md)

## Context

Our draft had one Herder hand a request to another Herder. AgentHerd decided on something else for its
computers: a task has one home, and other devices send it commands. Two ways to do the same thing would
mean two protocols, two sets of checks and two kinds of task state.

## Decision

- The phone uses AgentHerd's commands: start, prompt, stop, end, answer an approval.
- The phone's Herder decides what to send. The computer's Herder is not in between.
- PokeBuddy is the official phone app of AgentHerd. AgentHerd builds no second one.

Both maintainers agreed on 2026-12-23.

## Alternatives

- Handovers between Herders: the computer's Herder could add what it knows, but each request costs a
  second model turn, may be retold wrongly, and needs its own protocol.

## Consequences

- Giving work from the phone waits for AgentHerd's shared tasks (P1-b, P1-c).
- The computer still checks everything: a command gives no right that its rules do not give.
