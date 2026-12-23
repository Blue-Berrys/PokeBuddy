# 04. Security

Applied ADR: [0005](../adr/0005-features-are-tools-behind-one-pipeline.md).

## What is not trusted

| Input | Risk | Answer |
| --- | --- | --- |
| Model output | Wrong or manipulated tool calls | Pipeline and safety gate |
| Text from tools, pages and files | Instructions hidden in data | It is data; it never counts as the owner's yes |
| The web view | A script pretends the owner agreed | Cards are native; the web view cannot answer them |
| Another device (V2) | A stolen or false device | Signed records from paired devices only |

## Safety gate

It runs in Kotlin right before an action. It can refuse or ask, and never turns a no into a yes.

- Payment and bank apps are refused.
- Passwords and verification codes are left to the owner.
- Sending, ordering and deleting for good always need a card (`confirm: always`).
- An unknown tool or an error in the gate means refuse.
- Only a native card can turn a tool's confirmation off.

## Secrets

- A model key belongs to one service address and is only used for it. Public addresses need HTTPS;
  plain HTTP is allowed for private network addresses only. Asking a service for its models follows no redirect.
- The key is typed into a native dialog, so it never passes through the web view.
- Pictures in answers are not loaded: their address could carry the owner's words away.
- Model keys are entered in the app, encrypted with Android Keystore, and handed to the runtime in
  memory only. They are not in backups, logs, prompts or the database.
- Web tools send no cookies and reach public addresses only, checked on the address in use and after every
  redirect. Only links from a search or from the owner are read, so a page cannot make the Herder open a link
  that carries the owner's words.
- Conversations go to the model service the owner chose. Only the words of a web search go elsewhere: to Bing
  and 360, or to DuckDuckGo. A memory review sends a part of the conversation to the model service once more,
  without messages that look like they hold a secret.
- Text that looks like a password, key or code is not kept as a memory. The check knows common forms, not all.
- A widget shows the newest entry to anyone who sees the home screen. The page says so next to the button.
- Logs hold tool names and results codes, not message text or tool input.
- The signing key of the APK is never in the repository. The build reads it from a file outside, named by
  `POKEBUDDY_SIGNING`. In GitHub it is a secret of the `release` environment, which pull requests do not use.

## Updates

- The app looks for a release only when the owner asks, and only in this project's GitHub releases.
- A file whose size or SHA-256 differs from GitHub's is deleted.
- Kotlin refuses another package and a version that is not newer. The system asks the owner, and refuses
  an APK signed with another key.
