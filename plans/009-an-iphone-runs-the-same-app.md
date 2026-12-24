# Plan 009: An iPhone runs the same app, signed by its owner

- Version: V1 on iOS
- Design: [ADR 0020](../docs/adr/0020-ios-runs-node-without-a-jit-installed-by-the-owner.md)

## Outcome

The owner installs PokeBuddy on an iPhone with a free Apple account, sets a model service, chats, confirms actions
on native cards and records in trackers.

## Steps

1. Done: Node without a JIT in the app, with the same binding as on Android.
2. Done: the safety gate, the key vault, the cards and the phone tools in Swift.
3. Done: the page hides what an iPhone does not have.
4. Done: an IPA without a signature, and scenarios in the simulator.
5. Open, on a real iPhone: sign and install; chat with a real model; E2E-ALARM; leave the app during a turn; sign
   again after 7 days and find the data still there.

## Checks

- `node scripts/e2e-ios.mjs` and `node scripts/release-ios.mjs` in `apps/mobile`.
- `pnpm check` and `pnpm test`.
