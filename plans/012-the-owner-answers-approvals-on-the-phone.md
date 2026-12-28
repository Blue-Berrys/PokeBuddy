# Plan 012: The owner answers a computer's approvals on the phone

- Version: V2
- Design: [working with AgentHerd](../docs/design/2026-12-22-working-with-agentherd.md), step 2
- Depends on: plan 011; AgentHerd's [PR 342](https://github.com/zszz3/AgentHerd/pull/342)

## Outcome

A task on a computer stops at an approval. The owner reads it on the page of the task and allows or refuses it there. One
that must be allowed in the chat or on the computer can only be refused.

## Steps

1. Done: the command `task.approve`, which names the approval and the text the owner saw.
2. Done: the buttons on the page of a task, and why an answer did not count.
3. Done on the emulator, with AgentHerd's desktop app and a real model: a refused delete did not run, an allowed one ran
   once. The approval that belongs in the chat is covered by tests only.
4. Open: the same on a real phone.

## Not in this plan

Notifications about approvals, staying connected in the background (Q05), and sensitive approvals (AgentHerd's issue 321).

## Checks

- `pnpm check` and `packages/runtime/test/devices.test.ts`, which uses a real local sync server.
- E2E-APPROVE by hand.
