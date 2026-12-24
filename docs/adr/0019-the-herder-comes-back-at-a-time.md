# ADR 0019: Reminders and reports are kept by Node and woken by Android

- Status: Proposed
- Date: 2026-12-24

## Context

The owner could set an alarm for today, but not be reminded on Friday, and the Herder spoke only when
spoken to. Other phone agents have reminders and planned tasks, and their users ask for them.

## Decision

- One tool, `schedule.create`, plans a **reminder** (fixed words) or a **report** (a task for the Herder),
  once, daily, on weekdays, weekly or monthly. It needs a card, which shows the task of a report in full.
- Node keeps the schedules and decides what is due. Kotlin holds one exact alarm for the nearest time and
  wakes the app, also after a restart of the phone. A time that has passed counts as due at the next start.
- What is due is saved as done before it is shown. If the app is killed in between, one is lost; none comes twice.
- A report is a turn in the one conversation, marked with its title. It gets **only its own task** as context
  and **only tools that read**, because nobody watches it. The owner can ask back afterwards.
- The task of a report is not the owner's words, so it proves no memory. Links in it may be read, because
  the owner agreed to them on the card.
- A report that comes back is skipped when it is more than three hours late. A single one still runs.

## Consequences

- `USE_EXACT_ALARM` is granted without a question on Android 13 and later. App stores allow it only for clocks and calendars;
  we publish an APK (ADR 0006). On Android 12 the owner may refuse exact alarms; then a reminder may be late,
  and a report may run without its service.
- A report costs a model request each time without the owner being there. The card and the page say so.
- A report that starts after an interrupted turn takes away its "continue" button.
- An app that was stopped by force gets no alarm until it is opened again. Some vendor systems do this when
  the owner swipes the app away.

## Alternatives

- **WorkManager:** late by minutes or more, and it cannot start the service a report needs.
- **A report outside the conversation:** the owner could not ask back.
- **Tools that write, when the owner allowed them:** a page the report reads could then make it act while
  nobody looks.
