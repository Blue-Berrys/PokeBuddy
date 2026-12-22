# Open questions

Close a question with the answer, the evidence and the date.

| ID | Question | Blocks | Status |
| --- | --- | --- | --- |
| Q01 | Does an embedded Node 24 start in an Android app on x86_64 and arm64, and which build do we use? | Plan 001 | Answered for the emulator, 2026-12-22: Node 24.5.0 from `capawesome-team/nodejs-mobile` `v24.5.0-capawesome.1` (a prerelease) starts as a library on Android 16 x86_64. The APK also holds the arm64 library; **not run on arm64**. Both are aligned for 16 KB pages; not run on such a device |
| Q02 | Does its `node:sqlite` have FTS5 and work with WAL in the app's folder? | Plan 001 | Answered for the emulator, 2026-12-22: yes. A WAL database kept its rows over an app restart, and an FTS5 query found them |
| Q03 | Which AgentHerd packages load on the phone? The entry of `packages/core` also exports code that starts processes. Otherwise: a small Herder on the upstream Pi packages | Plan 001 | Partly answered 2026-12-22: `packages/herder-loop` at AgentHerd `ccab0e6` bundles with `pi-ai` 1.5.0 into one 1 MB file and runs turns on the emulator. `packages/core` and `packages/herder` were not tried; what the V1 Herder takes from them is decided in its plan |
| Q04 | Does a turn go on for 30 minutes in the background with a foreground service? Emulator first, then a real phone | Plan 001 | Partly answered 2026-12-22: on the emulator, unplugged, screen off and in forced deep Doze, one streamed turn ran for 32 minutes with nothing lost. An earlier run under the same conditions lost its connection after 1.8 minutes (`terminated`); the process lived on, and the cause is not known. **Not run on a real phone** |
| Q09 | How does a turn go on after its connection to the model service breaks? It happened once in plan 001 | V1 | Answered 2026-12-22 (plan 002): the runtime drops the unfinished answer and asks again from the saved messages, at most 3 times in a row; then the owner can continue. Finished tools do not run again. Unit tests, and the emulator with a fake service that cuts the connection |
| Q05 | Does the foreground service stay on when idle, or only during a turn? | V1 | Open |
| Q06 | The final `applicationId`. It cannot change after the first public APK | First release | Answered 2026-12-22: `io.github.blueberrys.pokebuddy`, proposed to the maintainer, who said to go on. Debug builds add `.dev` |
| Q07 | Pairing, encryption, the sync server and who runs it | V2 | Open |
| Q08 | Will AgentHerd's maintainer accept one Herder per device (its ADR 0130, proposed)? | V2 | Open |
