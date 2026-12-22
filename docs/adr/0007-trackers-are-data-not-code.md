# ADR 0007: Trackers are data, not code

- Status: Accepted
- Date: 2026-12-23
- Related: [03-tools](../spec/03-tools.md), [plan 005](../../plans/005-the-herder-makes-trackers.md)

## Context

The owner wants to say "I want to record my weight" and get a small tool for it, without another app.
The Herder should be able to read what was recorded.

## Decision

The Herder describes a tracker: a name, up to 8 fields of four types, and a chart or a list. The app
draws it with its own pages. The model never writes code for it.

## Alternatives

- The model writes a small web page: more freedom, but it is code from a model beside private data.
- Records as memories: no chart, no correction of one value, and all of them in every prompt.

## Consequences

- A tracker can only do what the app's fields and views can do. New kinds need a release.
- A widget on the home screen can later show the same data.
