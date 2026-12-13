# phew-cli

Publish stress-relief mini-games to **Phew** from your terminal.

Phew is a mobile app of tiny games you play to blow off steam: pop bubbles, smash plates, rake sand, breathe.
Every game is a folder of static HTML/JS that anyone can make, usually with a coding agent (Claude Code, Codex, Cursor…), and publish with this CLI.

The CLI is a single file with no dependencies. It is built for agents: non-interactive, `--json` output on every command, clear errors and non-zero exit codes.

## Install

Requires Node.js 20 or newer.

```bash
npm install -g github:chogicinc/phew-cli
phew --help
```

Or grab the single file without installing anything:

```bash
curl -fsSL https://d2s7kx548t27n3.cloudfront.net/cli/phew.mjs -o phew.mjs
node phew.mjs --help
```

## Quick start

```bash
phew login                                         # sign in with Google (opens your browser, first time only)
phew init my-game --name "My Game" --category pop  # scaffold unwind.json, index.html and AGENTS.md
# build the game in my-game/ and add a 800×1200 cover.png
phew validate my-game                              # same rules the server uses, plus warnings for common mistakes
phew publish my-game                               # upload; prints a link to play it
```

To ship an update, raise `version` in `unwind.json` or run `phew publish my-game --bump`.

## Let your agent build the game

Paste something like this into your coding agent:

> Read https://d2s7kx548t27n3.cloudfront.net/llms-en.txt to learn the Phew game spec. Then build a stress-relief mini-game for phones
> (with a portrait 2:3 cover image) and publish it with the `phew` CLI.

The spec covers everything a game needs: the package layout, the sandbox it runs in, the mobile UX rules, and the
SDK for haptics, sounds, saves and leaderboards. It is also in this repo as [GAME_SPEC.md](GAME_SPEC.md), and `phew spec` prints it.

`phew init` writes an `AGENTS.md` into the game folder with a summary of the rules, so the agent picks them up automatically.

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
| `phew init [dir]` | Scaffold a game. Options: `--name`, `--category`, `--slug`, `--emoji`, `--force` |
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
| `PHEW_SERVER` / `--server` | Platform URL, defaults to https://d2s7kx548t27n3.cloudfront.net |
| `PHEW_CONFIG_DIR` | Store the config somewhere else |
| `PHEW_NO_OPEN=1` | Don't open a browser during login |

## Naming

The game manifest is `unwind.json` and the in-game SDK global is `Unwind` (`Unwind.haptic()`, `Unwind.storage`…). These are Phew's SDK names; use them as written.

## License

MIT. See [LICENSE](LICENSE).
