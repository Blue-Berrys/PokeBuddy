# ADR 0017: Messages fill trackers by rules on the phone

- Status: Proposed
- Date: 2026-12-23
- Related: [03-tools](../spec/03-tools.md), [04-security](../spec/04-security.md),
  [ADR 0007](0007-trackers-are-data-not-code.md), [ADR 0015](0015-a-tracker-can-change-and-calculate.md)

## Context

The owner wants trackers that fill themselves: spending from the messages of a bank, parcels from their pick-up
codes. The phone knows these things from text messages and notifications. Both hold very private words, and
anybody can send them.

No source sees every payment. Phone makers read the screen for this with system rights, and Xiaomi, vivo and
others still had to end it for WeChat in 2025. An app cannot do better.

## Decision

- Two **sources**, text messages and notifications. Each is off until the owner turns it on in the safety gate.
  Kotlin drops messages with a verification code, and notifications of apps that no watch names.
- A **watch** ties a source to a tracker with patterns such as `消费*{金额}元`: fixed words, gaps and fields. Our own
  matcher reads them. The Herder writes a watch; the app runs it, without the model.
- The model sees the form of a message only when the owner agrees to that very text. Every digit in it is 0.
- The words of a message are not saved. An entry keeps its sender, and a hash tells whether a message came before.
- Two senders that report the same amount within three minutes mean one event.

## Alternatives

- The model reads each message: understands more, but every private message leaves the phone and costs money.
- Regular expressions: a bad one can keep the app busy for minutes on a message that a stranger wrote.
- Reading the screen (accessibility): sees more payments, but also everything else, and breaks with each new
  version of an app. It stays out of V1.
- Import of bills from WeChat and Alipay: complete, but by hand. Possible later, next to this.

## Consequences

- Payments without a message are missing. The Herder tells the owner so.
- A new source is one value of `source` and its Kotlin code; watches and trackers stay as they are.
- A false message can make a false entry. The owner sees the sender and can delete it. It can do nothing else.
- Android restricts these permissions for apps from outside a store, and phone makers may stop the app or hide
  messages from it. The page shows when the last message arrived. **Not tried on a real phone.**
