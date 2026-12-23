# ADR 0016: Trackers are drawn from templates

- Status: Proposed
- Date: 2026-12-23
- Related: [03-tools](../spec/03-tools.md), [ADR 0007](0007-trackers-are-data-not-code.md),
  [ADR 0014](0014-the-herder-shows-pieces-of-the-app.md)

## Context

All trackers looked the same: the newest number and a chart. For water that is wrong, because the owner wants
the total of the day. And one layout for everything does not look good for anything.

## Decision

- The view of a tracker names a template: `line`, `goal`, `streak` or `list`. The Herder picks it and gives what it
  needs, such as the goal. The app draws it.
- The look is quiet: plain surfaces, one large number, and color only for the name and the data. There are no
  gradients and no shadows. A tracker has one of six colors.
- The digits are set in Inter, which the app brings along, so that they look the same on every phone.

## Alternatives

- The Herder writes the layout: free in form, but slow, different every time, and code beside private data.
- Building blocks that the Herder puts together: more freedom, but it can put them together badly. Possible later.

## Consequences

- A new template is one value of `view`, its checks and one function in `cards.tsx`.
- Totals and streaks are worked out from the entries, so a corrected entry corrects them.
- The widgets on the home screen still show the newest entry only.
