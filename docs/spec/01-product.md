# 01. Product

Applied ADRs: [0002](../adr/0002-a-separate-repository.md),
[0003](../adr/0003-each-device-has-its-own-herder.md),
[0006](../adr/0006-android-first-as-an-apk.md),
[0009](../adr/0009-one-conversation-with-the-herder.md),
[0012](../adr/0012-commands-go-to-the-home-of-a-task.md),
[0020](../adr/0020-ios-runs-node-without-a-jit-installed-by-the-owner.md).

PokeBuddy is the official phone app of AgentHerd.

PokeBuddy is for developers who install the app themselves and bring their own model key.
It is useful with only a phone. With AgentHerd on a computer it also reaches the owner's code.

## Features by version

| Version | What the owner can do |
| --- | --- |
| V1, alone | Set one or more model services and talk with the Herder about anything in one conversation; let it search and read the web; read, edit and delete memories; record things over time with trackers the Herder makes, also from the home screen, or filled from text messages and notifications; send pictures, such as a receipt, and share pictures and text from other apps; be reminded later, and get reports at a time; let the Herder use the phone through tools; confirm sensitive actions; continue after an interruption |
| V2, with AgentHerd | Join the owner's devices; give a computer work; follow progress and results; answer its approvals; share memory. See the [design](../design/2026-12-22-working-with-agentherd.md) |
| V3 | Remote MCP servers, skills, screen actions |

Android comes first. The iPhone has V1 without what iOS does not allow or we have not built: text messages and
notifications as sources, reminders and reports, sharing from other apps, widgets, and updates from the app. See [installing on an iPhone](../ios-install.md).

## How the Herder talks

It talks about what it can do and what comes next, and does not bring up limits the owner did not ask about. Asked for
something it has no tool for, it says so in a few words and offers the closest thing it can do. The prompt names filling
trackers from messages, and reminders and reports, only where the tools for them are available.

## Pages in V1

| Page | Content |
| --- | --- |
| Chat | Messages, tool steps and their results, with a way to open or undo some; up to 4 pictures with a message, picked, pasted (Android) or shared from another app; what is sent during an answer waits for its end; the model in use, and a sheet to switch to another model of any saved service |
| Trackers | Record, chart, correct and delete entries; ask for a new tracker; stop the Herder from reading; put a tracker on the home screen |
| Tools | Each tool: on or off, system permission, ask me or do it |
| Model services | Save several: a provider or a custom address with the OpenAI or the Anthropic API, its API key, and the models to choose from in the chat, typed or from the list of the service; switch a custom one to the other API and keep its key and models; remove one with its key |
| Automatic records | Turn text messages and notifications on or off; pause and delete the rules that fill trackers |
| Schedules | Pause and delete reminders and reports |
| Background running | Whether the system limits the battery, and the ways to its settings; on vivo and iQOO also to the autostart and the high power use |
| Settings | Links to the model services, tools, memories, schedules, automatic records and background running; clear the conversation, about |

Confirmation cards are native and appear above any page. V2 adds Devices and Tasks.

## Not in V1

- Pairing, sync, and any server of ours.
- Coding agents or a Linux system on the phone.
- A plugin market, and downloading code to run it.
- Reading the screen or tapping in other apps.
