# ADR 0015: A tracker can change, and can calculate a field

- Status: Proposed
- Date: 2026-12-23
- Related: [03-tools](../spec/03-tools.md), [ADR 0007](0007-trackers-are-data-not-code.md)

## Context

The owner had a weight tracker and wanted to see the BMI in it. The Herder could only make a second tracker,
and there the owner would have to work out the BMI and type it.

## Decision

- `tracker.update` changes the name, the view and the fields of a tracker, after a card. Entries stay.
- A number field may have a formula: numbers, names of other number fields, `+ - * /` and brackets. Our own
  small parser reads it. It is never run as code.
- The result is not saved. It is calculated whenever entries are shown or read, so old entries have it too.
- Only calculated fields can be removed or replaced. The others hold what the owner recorded.

## Alternatives

- The Herder works out the number and records it: wrong as soon as the owner records in the form or a widget.
- A JavaScript expression: more freedom, but it is code from a model beside private data.
- A fixed list of calculations such as BMI: safe, but every new one needs a release.

## Consequences

- A constant such as the height is a number in the formula. When it changes, old entries change too.
- A formula sees one entry only. Totals of a day or averages need something else.
- Kotlin gets the result with the newest entry, so the widget has no second parser.
