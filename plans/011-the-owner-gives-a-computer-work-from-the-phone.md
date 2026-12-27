# Plan 011: The owner gives a computer work from the phone

- Version: V2
- Design: [working with AgentHerd](../docs/design/2026-12-22-working-with-agentherd.md), step 2
- Depends on: plan 010; AgentHerd's [PR 338](https://github.com/zszz3/AgentHerd/pull/338)

## Outcome

The owner says what a computer should do in a project. After a card the computer starts the task, and the chat shows how
it goes. On the page of a task the owner adds words, stops it or ends it.

## Steps

1. Done: keep the project folders of each computer and every command with its answer in SQLite.
2. Done: the tools `computer.find` and `computer.start`, which exist only while a computer allows the phone.
3. Done: the state of a command in the chat and on the page 电脑上的任务, with cancel and send again.
4. Done: words, stop and end on the page of a task.
5. Done: E2E-GIVE by hand on the emulator, with AgentHerd's desktop app and a real model. A real phone is pending.

## Not in this plan

Answering approvals (AgentHerd's step 4), notifications about tasks, and staying connected in the background (Q05).

## Checks

- `pnpm check` and `packages/runtime/test/devices.test.ts`, which uses a real local sync server.
- E2E-GIVE by hand.
