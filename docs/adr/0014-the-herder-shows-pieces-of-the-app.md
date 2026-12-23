# ADR 0014: The Herder shows pieces of the app, and the app draws them

- Status: Proposed
- Date: 2026-12-23
- Related: [03-tools](../spec/03-tools.md), [ADR 0005](0005-features-are-tools-behind-one-pipeline.md),
  [ADR 0007](0007-trackers-are-data-not-code.md)

## Context

The Herder made a tracker, and the chat only said "done". The owner asked where it was, and got directions
to another page. An assistant should be able to put something to use into the chat, not only words.

## Decision

- A tool result may carry `shows`: a kind and an id. The page draws that kind with its own components.
- The Herder has a tool for it, `ui.show`. Tools whose result is worth seeing set `shows` themselves.
- What is shown is live: it reads the present data, and the owner can use it in place.
- The model never sends HTML, styles or code.

## Alternatives

- The model writes a web page in a frame: free in form, but it is code from a model beside private data, looks
  different every time and costs many tokens.
- A link to the page of the tracker: the owner still leaves the chat.
- Only automatic views, without a tool: "show me my weight" would still get words.

## Consequences

- A new kind is one value in the declaration, one check in `UiSource` and one component. The Herder and the
  pipeline do not change.
- The Herder can only show what the app has components for.
- `shows` is saved with the message. The page ignores a kind it does not know and a thing that was deleted.
