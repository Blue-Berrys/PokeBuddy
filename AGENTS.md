# AGENTS.md

Instructions for coding agents and humans who change this repo. This file is the source;
`CLAUDE.md` points here. The layout and habits follow AgentHerd.

## 1. Non-negotiable

1. **Fail toward the human.** An error, a timeout or an unclear answer never counts as a yes.
2. **The safety gate runs in native code, last,** and the model cannot skip or change it (ADR 0005).
3. **No action with an unknown result is repeated** without asking the owner.
4. **No secrets** in logs, the database, prompts, cards or fixtures. Model keys stay in the key vault.
5. **Do not copy code from dsh-go** (AGPL-3.0), PI-Desktop or OpenBot. Ideas only, noted in
   `docs/references.md`.
6. **Tool declarations and shared records are contracts.** A change updates the spec and the tests
   in the same change. Within a version, only add optional fields.
7. **Git:** branch, push, pull request. No commit straight to `main` after the first one. No
   `reset --hard`, force push or `--no-verify`.

## 2. Defaults

Read `docs/spec/00-baseline.md`, the spec pages and ADRs of the area, its design and plan, then
`docs/spec/glossary.md` before you name anything.

|You change|You also update, in the same commit|
|---|---|
|Behavior|Its spec page|
|A boundary or a hard-to-reverse choice|A new ADR and the ADR index|
|Something the owner sees|A scenario in `docs/spec/05-delivery.md` and its test|
|An open question|`docs/spec/open-questions.md`, with evidence|
|A plan's progress|`plans/README.md`|
|`README.md`|`README.zh-CN.md`|

- TypeScript strict, ES modules, no `any`. Kotlin for native code on Android, Swift on iOS.
- A new phone tool is one declaration and one native module for each platform it lists. If it needs a change in the Herder,
  the pipeline or the chat UI, the design is wrong: stop and say so.
- English in code, docs and commits; `README.zh-CN.md` and the GitHub templates are the exceptions.
  Reply to the maintainer in their language.
- Conventional Commits, with a body that says why.
- Run the narrow checks for your change. Never claim a check you did not run. An emulator run is
  not a real-device run; say which one it was.

## 3. Repo map

|Path|Content|
|---|---|
|`docs/spec/`|What the product does|
|`docs/design/`|How a feature fits together|
|`docs/adr/`|Why it is built this way|
|`plans/`|Steps to build it, and their state|
|`scripts/`|Repo checks|
|`apps/mobile/`|Capacitor app: `web/` the page, `android/` Kotlin and C++, `ios/` Swift, `scripts/` the build|
|`packages/tools/`|Tool declarations (`phone/*.json`), catalog and action pipeline|
|`packages/runtime/`|The Herder on Node, storage, the connection to native code|

## 4. Build and check

Node 24.5.0, JDK 21, Android SDK 37 with NDK 28.2.13676358 and CMake 3.22.1. Test with exactly this Node: it
is the one in the app, and later ones hide errors.

```bash
pnpm install
pnpm check                      # docs and types
pnpm test                       # unit tests
cd apps/mobile
node scripts/fetch-node.mjs     # once: the embedded Node, checked by SHA-256
node scripts/build.mjs && pnpm exec cap sync android
cd android && ./gradlew :app:assembleDebug
```

iOS needs a Mac with Xcode 26 or later, in `apps/mobile`:

```bash
node scripts/release-ios.mjs    # an IPA without a signature
node scripts/e2e-ios.mjs        # scenarios in a simulator of its own; run build.mjs and "cap sync ios" first
```

`node apps/mobile/scripts/fake-model.mjs` is the fake model service; the emulator reaches it at `10.0.2.2`.
