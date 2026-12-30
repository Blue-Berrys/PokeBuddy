# Working with AgentHerd

- Status: Agreed with AgentHerd's maintainer on 2026-12-23. Pairing is built
  ([plan 008](../../plans/008-the-phone-joins-the-owners-devices.md)), and so is reading tasks
  ([plan 010](../../plans/010-the-phone-shows-the-tasks-on-the-computers.md)) and giving work
  ([plan 011](../../plans/011-the-owner-gives-a-computer-work-from-the-phone.md)), answering approvals
  ([plan 012](../../plans/012-the-owner-answers-approvals-on-the-phone.md)) and signing sensitive ones
  ([plan 013](../../plans/013-the-owner-signs-sensitive-approvals-on-the-phone.md)); the rest is not.
- Related: ADR [0003](../adr/0003-each-device-has-its-own-herder.md),
  [0012](../adr/0012-commands-go-to-the-home-of-a-task.md),
  [0013](../adr/0013-the-phone-pairs-with-agentherds-own-code.md); AgentHerd's
  [multi-device design](https://github.com/zszz3/AgentHerd/blob/main/docs/design/2026-12-18-one-herder-many-devices-design.md) and its ADRs
  [0130](https://github.com/zszz3/AgentHerd/blob/main/docs/adr/0130-each-device-has-its-own-herder.md),
  [0131](https://github.com/zszz3/AgentHerd/blob/main/docs/adr/0131-the-owner-chooses-the-sync-server.md) and
  [0132](https://github.com/zszz3/AgentHerd/blob/main/docs/adr/0132-devices-pair-by-link-and-compared-digits.md).

## Principle

PokeBuddy is the official phone app of AgentHerd, and one more device of the owner's herd. It speaks
AgentHerd's protocol and adds none of its own. AgentHerd's design is the source; this page says what
the phone does with it.

**A task has one home: the computer that runs it.** Other devices keep a copy to read and send
commands. The home's guard list, rules and approvals decide about work there. The phone's safety gate
decides about actions on the phone.

## From the phone to a computer

1. The owner says "fix the 401 in shop-api".
2. The phone's Herder picks the computer that has the project. With several, it asks.
3. It sends that computer a start command with the owner's own words, encrypted and signed.
4. The server passes it on, or keeps it while the computer is off. The owner is told it waits.
5. The computer starts the task under its own rules. Its own Herder is not asked.
6. Updates of the task come back: stage, latest report, open approvals.

The commands are start, prompt, stop, end and answer an approval. Each has an id and runs once. The
home refuses one that no longer applies.

## Steps

| Step | The owner can | Needs in AgentHerd |
| --- | --- | --- |
| 1. Pairing | Join the herd; see which devices are online | Done: `packages/devices`, `packages/sync-server` |
| 2. Tasks | Give work, follow it, answer approvals | Project ids (P1-b), shared tasks and commands (P1-c) |
| 3. Results | Be told on the phone when a task ends or asks | Which device rings (P1-d) |
| 4. Memory | Tell one Herder and have all know | Shared memory (P1-e) |

New features in AgentHerd need an approved feature issue there.

## Open

- How quickly an approval reaches a phone in the background without FCM (Q04, Q05).
- Whether a computer may ask the phone for a phone action. AgentHerd's commands do not cover it.
