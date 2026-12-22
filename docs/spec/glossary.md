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
| **Capability module** | Kotlin code that does the work of phone tools | driver |
| **Action pipeline** | The fixed steps every tool call goes through | middleware |
| **Safety gate** | The last check, in Kotlin | guard list (AgentHerd's, on computers) |
| **Confirmation card** | The native question before an action | popup |
| **Unsure** | An action that started and whose end nobody saw | failed |
| **Tracker** | A small form the owner records with over time, described by data (组件 in the app) | widget (that is Android's, on the home screen) |
| **Entry** | One record in a tracker | |
| **Widget** | A tracker shown on Android's home screen (桌面小组件) | card |
| **Paired device** | Another device of the same owner, with its own key (V2) | node |
| **Shared record** | A typed, append-only entry paired devices exchange (V2) | |
| **Handover** | A request one device's Herder sends to another's (V2) | remote call |
