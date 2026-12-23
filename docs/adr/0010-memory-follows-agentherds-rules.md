# ADR 0010: Memory follows AgentHerd's rules, in a small form

- Status: Accepted
- Date: 2026-12-23
- Related: [ADR 0003](0003-each-device-has-its-own-herder.md), [ADR 0009](0009-one-conversation-with-the-herder.md),
  [03-tools](../spec/03-tools.md), [04-security](../spec/04-security.md)

## Context

A memory was one line of text that the model wrote during a turn. What it missed was lost, the same
fact could be kept twice, and nothing showed where it came from. Search split words at spaces, so it
hardly worked for Chinese. V3 will share memories with AgentHerd, which has kinds, evidence and revisions.

## Decision

- A memory has a kind with AgentHerd's name: `profile`, `owner`, `decision` or `person`. Memories from
  before this become `owner`.
- Every memory the Herder writes quotes the owner. Code checks that the quote is in what the owner
  typed, and that it is not a question or an "if". A `decision` also needs words that settle it.
- Code refuses text that looks like a key, a password or a verification code.
- The same words are kept once. The owner can take back the last 20 changes. Only what the owner deletes
  or agrees to forget is gone for good, with its earlier states.
- After a turn, once enough of the conversation is unread, one extra request reviews it and proposes
  changes. They pass the same checks. A review never writes a `decision`. The owner can turn reviews off.
- Search compares pairs of characters for Chinese and whole words for other text.

## Alternatives

- AgentHerd's whole memory: its projects, lessons and nightly clean-up serve coding tasks, and its
  vector model makes the app larger. Vendor systems may also stop work in the background.
- Only repair search: cheaper, but the stored form would have to change after the first release.

## Consequences

- Reviews cost tokens at the owner's model service.
- A review that fails changes nothing and is tried after a later turn.
- Messages the owner clears before a review are not reviewed.
- Vector search and clean-up can come when memories often pass the 4000 characters of the prompt.
