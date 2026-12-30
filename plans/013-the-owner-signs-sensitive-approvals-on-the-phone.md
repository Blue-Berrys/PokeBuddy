# Plan 013: The owner signs a computer's sensitive approvals on the phone

- Version: V2
- Design: AgentHerd's [issue 321](https://github.com/zszz3/AgentHerd/issues/321) and its design in
  [PR 323](https://github.com/zszz3/AgentHerd/pull/323), step 3
- Depends on: plan 012; the computer's side in AgentHerd's branch `Blue-Berrys/feat-signed-approvals`

## Outcome

A task on a computer wants to write to 企业微信 or 钉钉. The owner reads the whole content on a native card, allows it with
a fingerprint or the screen lock, and the computer does it once.

## Steps

1. Done: `ApprovalText.kt` builds the signed text and the digits. Its test uses the examples of AgentHerd.
2. Done: `Approvals.kt` makes a key for each computer, shows the digits, shows the card and signs.
3. Done: `approvals.ts` carries the messages, and the page of a task has 核对并允许.
4. Done on the emulator with the screen lock, AgentHerd's desktop app and a real model. 企业微信 was a stand-in that
   writes down what it is told.
5. Open: a review of the security by someone other than the author. Until then the computer has the switch in
   development builds only, so no released app can use this.
6. Open: real phones, with a fingerprint, a cancelled check, a new fingerprint added, and Android 8 to 10.

## Not in this plan

iPhone, 米家, scripts of the mailbox, and notifications about approvals.

## Checks

- `pnpm check`, `pnpm test`, and `./gradlew :app:testDebugUnitTest`, which CI runs too.
- E2E-SIGN by hand.
