# phew-cli

Publish stress-relief mini-games to **Phew** from your terminal.

Phew is a mobile app of tiny games you play to blow off steam: pop bubbles, smash plates, rake sand, breathe.
Every game is a folder of static HTML/JS that anyone can make, usually with a coding agent (Claude Code, Codex, Cursor…), and publish with this CLI.

The CLI is a single file with no dependencies. It supports `--json` output on every command, clear errors and non-zero exit codes.

## Install

Requires Node.js 20 or newer.

```bash
npm install -g github:chogicinc/phew-cli
phew --help
```

Or grab the single file without installing anything:

```bash
curl -fsSL https://phew.fun/cli/phew.mjs -o phew.mjs
node phew.mjs --help
```

## Quick start

```bash
phew login                                         # sign in with Google (opens your browser, first time only)
phew init my-game --name "My Game" --category pop  # scaffold unwind.json, index.html and AGENTS.md
# build the game in my-game/ and add an 800×1200 cover.png and a 512×512 icon.png
phew validate my-game                              # same rules the server uses, plus warnings for common mistakes
phew publish my-game                               # upload; prints a link to play it
```

To ship an update, raise `version` in `unwind.json` or run `phew publish my-game --bump`.

## Upload size and startup

Validate and publish automatically try lossless compression on static PNG and baseline JPEG assets, including the cover. Only smaller results are uploaded. Source images stay unchanged. The platform stores what you upload as is.

The CLI runs a local browser test before both `phew publish` and `phew publish --dry-run`. It loads the package three times in a 390 × 740 sandbox with caching disabled and models 10 Mbps with 70 ms latency. Timing ends two animation frames after the game sends `Unwind.ready()`. Call it only when the first frame can accept input. The test uses a local SDK and simulated saves, blocks external subresources and leaves your source folder unchanged.

When possible the CLI trials a second build that bundles small synchronous local scripts and preloads resources observed during startup. It keeps the new loading order only if it starts faster and passes the startup checks. It does not lower image quality or change game logic intentionally. Check interactions on a phone, especially if your program depends on script tags or timing.

The target is a median of **1 second**. Slow or unavailable measurements produce a warning by default. Use `--require-fast` to stop before upload unless the measured median is at most one second. Use `--speed-runs 5` to change the sample count (1–9). Run `phew publish . --dry-run --json` for `startup.speed` with per-run timings, resource names, transfer sizes and the optimization decision.

A desktop opens a temporary loopback test page in the default browser. In Codex or with `--browser=attach`, open the local URL printed on stderr in the connected browser within 90 seconds. Keep the tab active until the test ends. In headless environments, or with `--browser=none` or `PHEW_NO_OPEN=1`, the CLI reports a transfer estimate and marks browser timing unavailable. A local test cannot guarantee device or CDN performance.

## Let your agent build the game

Paste something like this into your coding agent:

> Read https://phew.fun/llms-en.txt to learn the Phew game spec. Then build a stress-relief mini-game for phones
> with a portrait 2:3 cover and a 512×512 icon. Choose a natural gameplay score and use the built-in leaderboard.
> Test score submission before publishing with the `phew` CLI. If scoring would disrupt the experience, explain why and skip it.

The spec covers everything a game needs: the package layout, the sandbox it runs in, the mobile UX rules, and the
SDK for haptics, sounds, saves and leaderboards. It is also in this repo as [GAME_SPEC.md](GAME_SPEC.md), and `phew spec` prints it.

`phew init` writes an `AGENTS.md` into the game folder with a summary of the rules, so the agent picks them up automatically.

### Built-in leaderboard

`phew init` includes a leaderboard declaration and a working score submission example. Adapt the sample metric to your game.
Call `Unwind.leaderboard.submit(score)` when the player completes a meaningful action. Phew keeps weekly and all-time bests.
`Unwind.relieve(n)` tracks relief separately. Test the score with a mock SDK or a development game.
For scoreless experiences, use `--no-leaderboard` with `init`, `validate` and `publish`. The latter two only suppress the missing-board reminder.

### Signing in from an agent

A human has to approve the Google sign-in. If the agent runs on your computer, `phew login` opens the browser in front of you.
If the agent runs somewhere else (SSH, a cloud sandbox, CI), use the two-step device code flow:

```bash
phew login --no-wait --json        # → verificationUrl, userCode, sessionId: open the URL on any device and enter the code
phew login --session <sessionId>   # after you've approved it, collect the token
```

## Commands

| Command | What it does |
| --- | --- |
| `phew login` | Sign in with Google. `--device` uses a device code, `--no-wait` / `--session <id>` split it in two steps, `--token <t>` uses an existing token |
| `phew whoami` | Show your account and published games |
| `phew profile` | Show your profile: name, bio, avatar, banner |
| `phew profile set` | Change your profile: `--name`, `--bio` (empty clears it), `--avatar` and `--banner` (a preset name, a JPEG/PNG file up to 2MB, or `none`) |
| `phew profile presets` | List the built-in avatars and banners |
| `phew stats [slug]` | Plays per day, likes, comments and top games for your games. `--days 7|30` (days are in UTC) |
| `phew comments [slug]` | Comments players left on your games, newest first. `--limit <n>` |
| `phew notifications` | Your notifications (comments on your games), unread ones marked with ●. `--unread`, `--limit <n>`. Read-only: open the Phew app to mark them as read |
| `phew logout [--all]` | Log out; `--all` revokes your tokens on every device |
| `phew init [dir]` | Scaffold a game. Options: `--name`, `--category`, `--slug`, `--emoji`, `--no-leaderboard`, `--force` |
| `phew validate [dir]` | Validate a game folder locally |
| `phew publish [dir]` | Publish. `--bump` raises the patch version if needed, `--dry-run` checks without uploading |
| `phew list` | Browse games. `--mine`, `--category <c>`, `--sort hot\|new` |
| `phew info <slug>` | Show one game |
| `phew delete <slug> --yes` | Delete one of your games (cannot be undone) |
| `phew spec` | Print the full game spec (`--lang zh` for Chinese) |
| `phew categories` | List the categories (`pop`, `smash`, `flow`, `breathe`, `fidget`, `clean`, `tidy`, `paint`, `music`, `puzzle`, `grow`, `wander`, `sleep`, `other`) |

Add `--json` to any command for machine-readable output. Errors print `{"ok": false, "error": "...", "details": [...]}` and exit with code 1.

## Configuration

| | |
| --- | --- |
| `~/.phew/config.json` | Where `phew login` saves your token (mode 600) |
| `PHEW_TOKEN` | Use this token instead of the saved one (handy in CI) |
| `PHEW_SERVER` / `--server` | Platform URL, defaults to https://phew.fun |
| `PHEW_CONFIG_DIR` | Store the config somewhere else |
| `PHEW_NO_OPEN=1` | Skip browser launch for login and use transfer estimates for publishing |

## Naming

The game manifest is `unwind.json` and the in-game SDK global is `Unwind` (`Unwind.haptic()`, `Unwind.storage`…). These are Phew's SDK names; use them as written.

## License

MIT. See [LICENSE](LICENSE).
