# 04. Security

Applied ADRs: [0005](../adr/0005-features-are-tools-behind-one-pipeline.md),
[0013](../adr/0013-the-phone-pairs-with-agentherds-own-code.md),
[0017](../adr/0017-messages-fill-trackers.md),
[0018](../adr/0018-pictures-are-files.md),
[0020](../adr/0020-ios-runs-node-without-a-jit-installed-by-the-owner.md).

## What is not trusted

| Input | Risk | Answer |
| --- | --- | --- |
| Model output | Wrong or manipulated tool calls | Pipeline and safety gate |
| Text from tools, pages and files | Instructions hidden in data | It is data; it never counts as the owner's yes |
| Text messages and notifications | Anybody can send them; they are very private | They can only add entries to a tracker the owner chose; see below |
| The web view | A script pretends the owner agreed | Cards are native; the web view cannot answer them |
| Another device (V2) | A stolen or false device | Signed records from paired devices only |

## Safety gate

It runs in Kotlin, or in Swift on an iPhone, right before an action. It can refuse or ask, and never turns a no into a yes.

- Payment and bank apps are refused. Reading the notifications they show, after the owner agreed, does not act in them.
- Passwords and verification codes are left to the owner.
- Sending, ordering and deleting for good always need a card (`confirm: always`).
- An unknown tool or an error in the gate means refuse.
- Only a native card can turn a tool's confirmation off.
- A report runs while nobody watches, so it gets only tools that read. A tool that would need a card is refused.
- A card ignores taps in its first half second, and while another app draws over it. It opens where the owner may be typing.

## Messages

- Text messages and notifications are off by default. Turning one on needs a native card and then the system's own
  permission. Kotlin checks both each time.
- Kotlin drops a message with a verification code before Node sees it. The check knows common forms, not all.
- Node gets notifications only of apps that a watch names. Text messages go to Node all, but only in memory.
- The words of messages are in no log and no database. Kept are what a watch read, the sender, the time and a hash.
- They never go to the model by themselves. `watch.examples` shows the owner the exact text first, without digits and
  links. Names in it stay, which is why the owner sees it. What a watch recorded is read like any entry.

## Pictures and what is shared

- Shared pictures and text only go into the message field. The owner reads them and sends them.
- The app reads pictures from the clipboard only when the owner pastes into the message field.
- Pictures lose their hidden data, such as the place. What can be seen in them goes to the model service as it is.
- Text in a picture is data. It never counts as the owner's yes.
- The app has no permission for the gallery or the camera, and refuses a shared or copied address of its own files.

## Background running

- The app only opens the system's question or a page of the settings. The owner changes the setting there.
- Pages of a maker are opened by a fixed list of names in Kotlin. The page and the model cannot name another.

## Secrets

- A model key belongs to one service address and is only used for it. Public addresses need HTTPS;
  plain HTTP is allowed for private network addresses only. Asking a service for its models follows no redirect.
- A removed service takes its key along, unless another saved service at the same address uses it.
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

## Other devices (V2)

- The phone joins only after the owner compared six digits on both devices and confirmed on the computer.
- A link opened from another app only fills the field on the page. The owner presses the button.
- Everything between devices is signed and encrypted by AgentHerd's code. The sync server sees device
  ids, sizes and times. Its certificate must match the one in the link.
- The keys are in the key vault and are saved before the phone counts as paired. When they cannot be
  read, the page says so, and the owner leaves and joins again.
- Leaving deletes the keys. A server that says the phone was removed cannot delete them.
- Tasks from a computer are redacted there and are data to read: the page shows no images from them, and they
  are not given to the Herder. Leaving deletes them.
- Giving a computer work always needs the native card (`confirm: always`), with the owner's exact words on it. A script in
  the page could add words to a task that exists, stop or end it, or answer an ordinary approval of the computer. What only
  the chat or the computer may allow stays there, and the computer's rules still hold.
- A sensitive approval (a write to 企业微信 or 钉钉) needs the owner's signature
  ([AgentHerd's ADR 0138](https://github.com/zszz3/AgentHerd/blob/main/docs/adr/0138-sensitive-approvals-are-signed-on-the-phones-screen.md)).
  Kotlin shows the whole text and signs the text that is on the screen. The key is in Android Keystore, one for each
  computer, and needs a fingerprint or the screen lock for each signature; before Android 11 only a fingerprint works.
  The computer saves the key after the owner compared six digits on a native card. Node and the page only carry the
  messages: they can open the card, but not press it or change what is signed. A signature is sent at once or dropped.
- A stolen, unlocked phone can have code run on a computer that allows it, until the owner removes the phone or turns
  its switch off there.
- The page has to pass the link on, so a script in it could see a link that works once, for 10 minutes. It cannot confirm
  on the computer.

## On an iPhone

- Model keys and device keys are in the keychain, for this device only and in no backup. A first start deletes what an
  earlier installation left there. The database is in no backup either.
- iOS lets no app draw over another, so a card only ignores taps in its first half second.
- The IPA has no signature. Its checksum is the only proof of where it comes from. Tools that sign it use the owner's
  Apple account; we make none and ask for no password.

## Updates

- The app looks for a release only when the owner asks, and only in this project's GitHub releases.
- A file whose size or SHA-256 differs from GitHub's is deleted.
- Kotlin refuses another package and a version that is not newer. The system asks the owner, and refuses
  an APK signed with another key.
