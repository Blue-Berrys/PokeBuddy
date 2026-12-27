# Plan 010: The phone shows the tasks on the owner's computers

- Version: V2
- Design: [working with AgentHerd](../docs/design/2026-12-22-working-with-agentherd.md), step 2
- Depends on: plan 008; AgentHerd's [PR 332](https://github.com/zszz3/AgentHerd/pull/332)

## Outcome

The owner allows the phone on a computer. The phone then shows that computer's tasks: stage, latest report and
what waits for the owner. The phone only reads.

## Steps

1. Done: pin `@agentherd/devices` to a commit with task messages. The phone says it knows `tasks/1`.
2. Done: keep the newest state of each task in SQLite. Remove tasks the computer no longer lists, all of them when
   the owner turns the switch off, and those of devices that are not paired any more.
3. Done: the pages 电脑上的任务 and one task, and the number that waits in Settings.
4. Done: AgentHerd's PR 332 is merged, and the pinned commit is on its `main`.

## Not in this plan

Giving work, answering approvals, notifications about tasks, and staying connected in the background (Q05).

## Checks

- `pnpm check` and `packages/runtime/test/devices.test.ts`, which uses a real local sync server.
- E2E-TASKS by hand on the emulator, with AgentHerd's host and a mock agent.
