# ADR 0011: The Herder looks things up on the web

- Status: Accepted
- Date: 2026-12-23
- Related: [ADR 0005](0005-features-are-tools-behind-one-pipeline.md), [03-tools](../spec/03-tools.md),
  [04-security](../spec/04-security.md)

## Context

Asked about the latest in finance, the Herder said that this was not its job. Its prompt described only
an assistant for the phone, and it had no tool that reaches the web. The owner expects help with any question.

AgentHerd's Herder has `web_search` and `web_read` (its ADR 0071). They need no key and no server.

## Decision

- The prompt says that the Herder helps with any question, and looks up what may have changed.
- `web.search` reads the result pages of Bing and 360 together and mixes them. On 2026-12-23, from the
  maintainer's network, Bing was good for news and weather, and 360 for single facts. DuckDuckGo is asked
  when both find nothing; it could not be reached from that network.
- `web.read` gives the text of one page. It runs no scripts and sends no cookies.
- Both run without asking by default. The owner can change that on the Tools page.
- `web.read` takes only links that a search found since the app started, or that the owner typed. Text in a
  page could otherwise talk the model into a link that carries the owner's words away.
- Only public addresses are reached. The check is on the address the connection uses, also after a redirect.

## Alternatives

- A search service with a key: better results, but one more account before the first question. It can
  become another engine later.
- The search built into some model services: only a few have it, each in its own way.
- Baidu hides the real links, and Sogou asked for a code to prove a human.
- Any link the model names: simpler, but opens the way out described above.

## Consequences

- Search pages change. When no engine can be read, the tool fails and the Herder says so.
- Pages that need scripts or a login give no text.
- The words of a search go to the search engines.
