# ADR 0018: iOS runs Node without a JIT, and the owner signs the app

- Status: Proposed
- Date: 2026-12-24
- Related: [0004](0004-node-in-the-app-with-capacitor.md), [0006](0006-android-first-as-an-apk.md), [installing on an iPhone](../ios-install.md)

## Context

The maintainer wants an iPhone app without the paid Apple Developer Program and without the App Store. iOS starts
no app without a signature, and lets no app make machine code at run time. ADR 0004 left open whether iOS gets
Node without a JIT or a Swift loop. dsh-go runs Node with `--jitless` in the app and signs with a free account.

## Decision

- Embed Node 24.24.0 from [digidem/nodejs-mobile](https://github.com/digidem/nodejs-mobile), pinned by checksum, with
  `--jitless`. `fetch` needs WebAssembly, which V8 does not have without its JIT; this build replaces it with a
  library in JavaScript. The iOS library of the release we use on Android does not, so no model could be reached.
- The page, the Herder, the pipeline and the storage are the same files. Swift does what Kotlin does on Android,
  behind the same messages.
- A declaration lists the platforms it exists on. `watch.*` and `schedule.*` are not on iOS.
- Publish an IPA without a signature. Whoever installs it signs it with their own free Apple account.
- Use no capability that a free account cannot sign: no push, no app group, no widget.

## Alternatives

- The Herder in Swift: a second version of everything to keep equal.
- A web app on the home screen: no Node, no keychain, no native card, no calendar.
- TestFlight or the App Store: needs the paid program and a review.
- Shared enterprise certificates: Apple revokes them, and strangers would sign an app that holds model keys.
- A jailbreak or TrollStore: only on old versions of iOS.

## Consequences

- The two platforms run different releases of Node 24, from two third parties.
- A free signature ends after 7 days. Then the app must be signed again; its data stays.
- One device holds at most 3 apps signed for free.
- JavaScript runs slower without the JIT.
- iOS stops the app soon after it leaves the screen. A long turn waits until the owner comes back.
- Every message between Node and native code now has two readers, and a change must reach both.
