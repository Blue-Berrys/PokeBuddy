# Installing on an iPhone

No paid developer account and no App Store. iOS starts only signed apps, so you sign it with your own free Apple
account. Apple sets these limits for free accounts:

- The app opens for 7 days. Then sign it again in the same way; conversations, trackers and settings stay.
- At most 3 such apps on one device, and 10 new app ids in 7 days.

Do not delete the app to renew it. Deleting it deletes its data. The app needs iOS 16 or later; alarms need iOS 26.

## With a Mac and Xcode

```bash
pnpm install
cd apps/mobile
node scripts/fetch-node.mjs ios
node scripts/build.mjs && pnpm exec cap sync ios
open ios/App/App.xcodeproj
```

1. In Xcode, Settings, Accounts: add your Apple account.
2. Make `apps/mobile/ios/App/Signing.xcconfig`. Git ignores it. The id must be one nobody else uses, and must
   stay the same, or the phone gets a second app. The team id is in the build settings of the target once you
   chose your team under Signing & Capabilities.

   ```
   APP_BUNDLE_ID = com.example.yourname.pokebuddy
   DEVELOPMENT_TEAM = ABCDE12345
   ```

3. Connect the iPhone, choose it at the top of the window, and press Run.
4. On the iPhone, turn on Settings, Privacy & Security, Developer Mode. It restarts.
5. If iOS does not trust the app: Settings, General, VPN & Device Management, your account, Trust.

## With an IPA

`node scripts/release-ios.mjs` in `apps/mobile` makes `out/pokebuddy-<version>-ios-unsigned.ipa`. Building it needs
a Mac, but no Apple account.

- [Sideloadly](https://sideloadly.io/) on Windows or a Mac signs it and puts it on the iPhone.
- [SideStore](https://sidestore.io/) on the iPhone can sign it again without a computer after its first setup.

Both sign in to Apple with your account. They are not ours; a second Apple account for this is safer. Developer
Mode and trust are needed here too.

## What is different from Android

| | iPhone |
| --- | --- |
| Text messages and notifications fill trackers | Not possible: iOS gives them to no app |
| Reminders and reports at a time | Not built: iOS does not wake an app at an exact time to run a report |
| Pictures | Picked in the chat. Other apps cannot share to PokeBuddy: that needs an extension we have not built |
| Trackers on the home screen | Not built |
| Alarms | PokeBuddy's own, from iOS 26. The Clock app does not list them |
| A turn while the app is not on screen | About half a minute. Then it waits, and may have to be continued by hand |
| Updates | By hand, as above. The app does not look for them |
