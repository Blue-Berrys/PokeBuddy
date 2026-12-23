# ADR 0013: The phone pairs with AgentHerd's own code

- Status: Accepted
- Date: 2026-12-23
- Related: [0002](0002-a-separate-repository.md), [0004](0004-node-in-the-app-with-capacitor.md),
  AgentHerd's [ADR 0132](https://github.com/zszz3/AgentHerd/blob/main/docs/adr/0132-devices-pair-by-link-and-compared-digits.md)

## Context

Pairing, encryption and the connection to the sync server exist in AgentHerd as `packages/devices`.
A second implementation of the same cryptography would have to be reviewed again and could differ.

On 2026-12-23 that package ran unchanged on the emulator, in the app's Node 24.5.0: it joined a herd
over TLS with a pinned certificate, both sides showed the same digits, it came back after the server
restarted, and it signed in again with its saved keys.

## Decision

- The runtime uses `@agentherd/devices`, pinned to a commit like the Herder loop.
- Its private keys and the herd keys are one entry in the key vault, encrypted with Android Keystore.
  They are saved before the database says that the phone is paired.
- The rest (server address, known devices, messages on their way) is in SQLite.
- The phone joins with a link from a paired computer. The owner pastes it or opens it on the phone.
  An opened link only fills the field; the owner still presses the button and compares the digits.
- Adding and removing other devices stays on the computers. It needs the server's password.

## Alternatives

- Kotlin code for pairing: closer to Keystore, but a second implementation.
- The phone makes the herd: possible later. Today the owner sets up the server at a computer anyway.
- A QR scanner in the app: needs the camera permission. The phone's own camera app can open the link.

## Consequences

- The packages import types from `@agentherd/core`, which the phone does not install. A declaration
  file in the runtime repeats them, and a new pin has to be compared with it.
- pnpm refuses Git packages that depend on Git packages. The runtime names both packages itself, and
  overrides remove them from `@agentherd/devices`. The rule stays on.
- While a key is in use it is in the memory of the app, as model keys are.
- Nothing keeps the connection open in the background yet (Q05).
