# Glossary

Terms shared with AgentHerd keep its meaning.

| Term | Meaning | Do not use |
| --- | --- | --- |
| **PokeBuddy** | This app | Poke, the client |
| **Owner** | The person who uses the phone | user (in specs) |
| **Herder** | The resident assistant of one device. Each device has its own | supervisor, bot |
| **Tool** | One thing the Herder can do, described by a declaration | skill, plugin |
| **Tool source** | Code that lists and runs a group of tools | provider |
| **Tool catalog** | All tools available now, from every source | registry |
| **Capability module** | Kotlin or Swift code that does the work of phone tools | driver |
| **Action pipeline** | The fixed steps every tool call goes through | middleware |
| **Safety gate** | The last check, in native code: Kotlin or Swift | guard list (AgentHerd's, on computers) |
| **Confirmation card** | The native question before an action | popup |
| **Unsure** | An action that started and whose end nobody saw | failed |
| **Tracker** | A small form the owner records with over time, described by data (组件 in the app) | widget (that is Android's, on the home screen) |
| **Entry** | One record in a tracker | |
| **Watch** | A rule that fills a tracker from messages (自动记录 in the app) | automation, listener |
| **Source** (of messages) | Text messages, or the notifications of other apps. Not a tool source | channel |
| **View** | A piece of the app in the chat, such as a tracker, that the owner can use there | card (that is the confirmation), widget |
| **Widget** | A tracker shown on Android's home screen (桌面小组件) | card |
| **Paired device** | Another device of the same owner, with its own key (V2) | node |
| **Herd** | The devices of one owner that are paired with each other (V2) | group, account |
| **Sync server** | Passes encrypted messages between the devices of a herd; the owner chooses it (V2) | cloud, backend |
| **Home of a task** | The computer that runs it. Only the home changes the task (V2) | |
| **Command** | What another device asks the home to do: start, prompt, stop, end, answer an approval (V2) | handover, remote call |
