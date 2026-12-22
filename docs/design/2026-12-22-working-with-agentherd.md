# Working with AgentHerd

- Status: Draft, for V2. Nothing is built.
- Related: ADR [0003](../adr/0003-each-device-has-its-own-herder.md); AgentHerd's
  [multi-device design](https://github.com/zszz3/AgentHerd/blob/main/docs/design/2026-12-18-one-herder-many-devices-design.md)
  and its ADR 0130 (proposed, not on its `main` yet).

## Principle

**The Herders hand requests to each other. Neither calls the other device's tools.** The computer's
guard list, rules and approvals decide about work on the computer. The phone's safety gate decides
about actions on the phone.

## From the phone to a computer

1. The owner says "fix the 401 in shop-api".
2. The phone's Herder picks the computer that has the project. With several, it asks.
3. It sends a handover with the owner's own words, encrypted and signed.
4. The server passes it on, or keeps it while the computer is off. The owner is told it waits.
5. The computer's Herder starts the task under its own rules.
6. Progress, approvals and the result come back as shared records.

The other direction works the same: a computer asks the phone to set an alarm.

## Shared records

| Record | Content | Written by |
| --- | --- | --- |
| `device` | Name, protocol version, tool names | That device |
| `project` | Projects on a computer | That computer |
| `handover` | Request, from, to | The asking device |
| `task` | Handover it answers, stage, result | The working device |
| `approval` | The question | The working device |
| `answer` | The owner's answer, signed | The answering device |

Each has a globally unique id, the source device, a time and a protocol version. Records are only
added. A record that arrives twice counts once. A device writes only its own records.

An answer names the exact approval. The computer checks the signature, that the device is still
paired and that the approval is still open; the first valid answer counts.

## Changes in AgentHerd

- `packages/protocol`: the record types and test samples that both repositories run.
- An entrance for handovers, treated as a message from the owner's paired device.
- Signature checks for answers, and which approvals a phone may answer.
- A page to pair and remove devices.

AgentHerd's rules ask for an approved feature issue before this work starts.

## Open

- Pairing, key exchange, key change after a device is removed, and the server (Q07).
- How quickly an approval reaches a phone in the background without FCM (Q04, Q05).
- Shared memory is not part of V2.
