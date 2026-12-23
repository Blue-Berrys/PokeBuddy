# Plan 008: The phone joins the owner's devices and shows who is online

> **Executor instructions:** Follow this plan step by step. If a STOP condition happens, stop and
> report. When done, set the state of this plan in `plans/README.md`.

## Status

- Version: V2
- Size: L
- Risk: HIGH (keys, a new way in from the network)
- Depends on: AgentHerd plans 023 and 024 (done)
- Planned at: `2faa2ba`, AgentHerd `dda38c3`, 2026-12-23

## Why this matters

It is the first step of [working with AgentHerd](../docs/design/2026-12-22-working-with-agentherd.md):
commands and task updates need a paired, encrypted connection. The owner sees the phone in AgentHerd's
牧场 and the computers on the phone.

## Current state

- `packages/devices` of AgentHerd has the class `Devices`. It takes a `DeviceStorage`, a synchronous
  `DeviceSecrets`, `about`, `changed` and `audit`, and shows everything in `view()`.
- A message from Node to Kotlin is handled before `send` returns (`NodeRuntime.onNodeMessage`), so a key
  is saved when the call is over. Reading needs a reply, so the keys are read once at the start.

## Scope

**In scope:** joining by link, the digits, the list of devices, leaving, reconnecting, errors.

**Out of scope:** making a herd or a link on the phone, removing other devices, a QR scanner, tasks,
approvals, staying connected in the background.

## Steps

1. **Dependencies.** Pin both packages, add the overrides and the declaration file. The build bundles them.
   **Verify:** `pnpm check`, and the lockfile holds with `blockExoticSubdeps` on.
2. **Storage and vault.** Tables for the link, devices, outgoing and handled messages. The vault keeps the
   keys apart from model keys, so no service address can name them.
   **Verify:** unit tests: a restart keeps the pairing; keys are saved before the link; no key is in the database.
3. **Commands and events.** `devices`, `device.join`, `device.cancel`, `device.leave`; the event `devices`.
   **Verify:** a unit test pairs with a real local sync server.
4. **Page.** Settings has 设备: the field for the link, the digits, the devices with their state, leaving.
   A link opened on the phone fills the field and does nothing else.
5. **Emulator.** E2E-PAIR with AgentHerd's own server and code on the computer.

## Done criteria

- [x] E2E-PAIR passes on the emulator
- [x] Spec, ADR index and scenario table are updated
- [x] `plans/README.md` state updated

## STOP conditions

- The protocol of AgentHerd has to change.
- A key would have to be written outside the vault.
