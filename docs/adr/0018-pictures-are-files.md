# ADR 0018: Pictures are files, and the owner sends what is shared

- Status: Proposed
- Date: 2026-12-23
- Related: [02-architecture](../spec/02-architecture.md), [04-security](../spec/04-security.md),
  [ADR 0017](0017-messages-fill-trackers.md)

## Context

Many payments show no message, but a screenshot or a receipt has all of it. The owner wants to give such a
picture to the Herder, from the chat or from the share menu of another app. A picture is large and may show
much more than the owner has in mind. Not every model can see.

## Decision

- Kotlin makes its own small JPEG of each picture. The place and time a camera adds are not in it. The original is
  not kept, and the app has no permission for the gallery: the system's picker gives single pictures.
- The picture is a file in the app's private folder. A saved message holds its id.
- What another app shares waits in the message field. Only the owner sends it. A shared address of our own files is
  refused, so that no app can make us read them.
- Requests hold the newest 8 pictures of the conversation. Words take the place of older ones.
- Services do not say which models can see. When one refuses a picture, the app remembers it for that model, tells the
  owner to choose another, and sends words for pictures from then on. Choosing the model again is another try.

## Alternatives

- Pictures in SQLite: one place for all, but each step of a turn would read and write them again.
- Reading the text on the phone (OCR): private, but it needs a large library, and loses what belongs together.
- A list of models that can see: soon out of date, and it does not know the owner's own services.
- Sending a shared picture at once: one tap less, but another app could then talk to the model for the owner.

## Consequences

- The model service sees the whole picture, also what the owner did not notice in it.
- Some services ignore pictures without an error (`deepseek-v4-pro` on 2026-12-24), and the app cannot tell. The
  model is told to say so instead of guessing, but nothing makes it.
- Clearing the conversation deletes its pictures. Those that were never sent go after a day;
  those that wait for the end of an answer stay.
