# Phew · Game package spec (for humans and agents)

Phew is a stress-relief mini-game platform for phones. Anyone can have their coding agent build a small stress-relief game and publish it with the `phew` CLI.
This document is the complete spec: an agent that reads it can build a valid game and publish it on its own.

> Naming: the manifest file is `unwind.json` and the SDK global is `Unwind`. These are Phew's SDK names; use them as written.

## Quick start

**Default for agents** — Integrate the built-in Phew leaderboard whenever normal play produces a meaningful score, such as the duration of a single spin or completed folds in a session. Leave weekly and all-time rankings in the platform trophy panel. If the user opts out or scoring would disrupt a breathing or sleep experience, use `phew init my-game --no-leaderboard` and explain why.

```bash
phew login                                                     # sign in with Google, once; the token is stored in ~/.phew/config.json
phew init my-game --name "My Game" --category pop             # create a template
# …edit my-game/index.html…
phew validate my-game                                          # validate locally, with exactly the server's rules
phew publish my-game                                           # upload; raise version before publishing again, or add --bump
phew unlist my-game                                            # take it down for now: players can't find or open it; versions, saves, leaderboards and stats are kept
phew relist my-game                                            # put it back, exactly as it was
```

Every command supports `--json` (machine-readable output) and exits non-zero on failure. In non-interactive environments you can set `PHEW_SERVER` and `PHEW_TOKEN` instead of logging in.

### Signing in (Google account)

`phew login` opens a browser on this computer; pick a Google account and click "Allow". No code to type.
In environments without a display (SSH, CI) it switches to a device code: it prints a URL and a code, and you authorize in a browser on any device (your phone, for example). `--device` forces this mode.
Your account is your Google email: either method, a new computer or a lost token, `phew login` again always gets you back to the same account.

**For agents:** a human has to authorize. If the agent runs on the user's own computer, just run `phew login` and the browser pops up in front of the user.
If the agent runs on a remote machine, use the device code in two steps instead of blocking:

```bash
phew login --no-wait --json        # returns verificationUrl, userCode and sessionId; give the URL and code to your user
phew login --session <sessionId>   # run after the user says they've authorized, to collect the token
```

If a token may have leaked, run `phew logout --all` to revoke the tokens on every device.

## Package layout

A game is a folder of static front-end files:

```
my-game/
├── unwind.json      # required: manifest
├── index.html       # required: entry point (can be renamed in the manifest)
├── cover.png        # required: cover, portrait 2:3
└── ...              # optional: js / css / images / audio / fonts
```

### unwind.json

```json
{
  "slug": "my-game",
  "name": "My Game",
  "description": "One line on how to play and why it feels good (4-140 characters)",
  "category": "pop",
  "version": "1.0.0",
  "emoji": "🫧",
  "entry": "index.html",
  "cover": "cover.png",
  "orientation": "portrait",
  "tags": ["bubbles", "tactile"],
  "leaderboard": { "ascending": false }
}
```

| Field | Required | Notes |
| --- | --- | --- |
| slug | yes | Globally unique ID: lowercase letters, digits and hyphens, 3-40 characters. It's yours after the first publish |
| name | yes | Display name, 1-24 characters |
| description | yes | 4-140 characters |
| category | yes | `pop` Tactile · `smash` Vent · `flow` Flow · `breathe` Breathe · `fidget` Fidget · `clean` Clean · `tidy` Tidy · `paint` Paint · `music` Music · `puzzle` Puzzle · `grow` Grow · `wander` Wander · `sleep` Sleep · `other` Other, when nothing else fits (`phew categories` describes each) |
| version | yes | `x.y.z`; every publish needs a new version |
| cover | yes | Cover image, see "Cover" below |
| icon | yes | Icon, see "Icon" below |
| emoji | no | One emoji for the game, defaults to ✨ |
| entry | no | Entry html, defaults to `index.html` |
| orientation | no | `portrait` (default) / `landscape` / `any` |
| tags | no | Up to 5, each ≤10 characters |
| leaderboard | no | Recommended. The CLI starter declares the board and submits scores. Higher scores rank first by default. For timed games (faster is better) use `{ "ascending": true }` |

### Cover (required)

The cover appears on game cards in the app, on the loading screen in the feed, and on link cards and stories when a game is shared to X, Instagram or WeChat. It's the player's first impression.

- Format: **PNG / JPG / WebP** (no SVG: social platforms only accept bitmaps)
- Size: **portrait 2:3**, at least 600×900, **800×1200** recommended; the ratio may be off by at most 5%
- File size: no separate cap (the 10MB per-file limit applies). The app shows small versions the platform generates on demand, and the original is only used for share cards, so there is no need to shrink the cover for load speed
- Content: the game's name plus a picture that shows how it plays at a glance; leave the top quarter for the title. Don't add platform elements like a "Play" badge; the platform adds those when sharing
- How: use an image generator, or write an 800×1200 poster page (or the game's title screen) and screenshot it headlessly, for example
  `chrome --headless=new --window-size=800,1200 --screenshot=cover.png file://$PWD/poster.html`

`phew validate` checks the cover's format, size and ratio; an invalid cover can't be published.

### Icon (required)

The icon appears wherever the app needs a small square image (for example the round shortcuts on Home). Its size and file-size rules match a Google Play app icon:

- Format: **PNG**, 24-bit or 32-bit (8-bit RGB or RGBA)
- Size: **exactly 512×512**
- File size: ≤ 1MB
- Content: fill the whole square, with no rounded corners or shadows; the app rounds the corners. Use one bold subject that still reads at 40px, and avoid text
- How: design the icon on its own (draw it with an image generator, or write a 512×512 page and screenshot it headlessly). Don't crop the cover: it's a portrait poster, and a square crop usually cuts off the subject and the title

`phew validate` checks the icon's format, size and file size; an invalid icon can't be published. From CLI 0.6.1 an icon is required. Games published earlier keep working; add an icon with the next update. Until then the app shows a square crop of the cover.

### Compression and first screen

Starting with CLI 0.5.0, `phew validate`, `phew publish --dry-run` and `phew publish` try lossless compression in memory before size checks. Covers, avatars and banners are included. Static PNGs and supported baseline JPEGs keep their dimensions, alpha and color information. The CLI preserves your files on disk and keeps the original bytes for progressive JPEGs, animations, WebP and anything it cannot safely shrink.

Above **500 KiB** the CLI lists the largest startup files and still allows publishing. It counts the entry HTML, scripts, styles and identifiable local assets once per path. Computed URLs can be missed and deferred literals may be counted. Check a cold load on a phone. Draw the first playable frame and call `Unwind.ready()` before loading later levels.

CLI 0.6.0 runs a local browser test before both `phew publish` and `phew publish --dry-run`. It loads the package three times in a 390 × 740 sandbox with caching disabled and models 10 Mbps with 70 ms latency. Timing ends two animation frames after the game sends `Unwind.ready()`. Call it only when the first frame can accept input. The test uses a local SDK and simulated saves, blocks external subresources and leaves your source folder unchanged.

When possible the CLI trials a second build that bundles small synchronous local scripts and preloads resources observed during startup. It keeps the new loading order only if it starts faster and passes the startup checks. It does not lower image quality or change game logic intentionally. Check interactions on a phone, especially if your program depends on script tags or timing.

The target is a median of **1 second**. Slow or unavailable measurements produce a warning by default. Use `--require-fast` to stop before upload unless the measured median is at most one second. Use `--speed-runs 5` to change the sample count (1–9). Run `phew publish . --dry-run --json` for `startup.speed` with per-run timings, resource names, transfer sizes and the optimization decision.

A desktop opens a temporary loopback test page in the default browser. In Codex or with `--browser=attach`, open the local URL printed on stderr in the connected browser within 90 seconds. Keep the tab active until the test ends. In headless environments, or with `--browser=none` or `PHEW_NO_OPEN=1`, the CLI reports a transfer estimate and marks browser timing unavailable. A local test cannot guarantee device or CDN performance.

`--json` includes `optimization`, `startup` and `warnings`. Compression happens only on your machine; the platform stores exactly what it receives.

### Limits

- Allowed file types: html js mjs css json svg png jpg jpeg gif webp mp3 ogg wav m4a woff woff2 ttf txt md wasm,
  plus glb gltf bin obj mtl ktx2 hdr for 3D and mp4 webm for video
- ≤ 10MB per file, ≤ 30MB in total, at most 200 files
- Don't inline images, audio or fonts into the html as base64; keep them as separate files. The smaller the entry page, the shorter the loading screen (`phew validate` warns above 2MB)
- Use **m4a (AAC) or mp3** for audio: iPhones can't decode Ogg Vorbis (`.ogg`), so it plays silent there.
  Convert with `ffmpeg -i in.ogg -c:a aac -b:a 96k out.m4a`. If you play audio through WebAudio yourself, call `audioContext.resume()` in `pointerup` / `click`
  (on touch screens the moment a finger goes down doesn't count as a user gesture); `Unwind.sound.*` and `Unwind.audioContext()` already handle this
- No hidden files (starting with `.`) and no `..` paths; the CLI skips files starting with `.` and `node_modules` automatically

## Runtime environment (important)

Games run in a **sandboxed iframe** (`sandbox="allow-scripts"`, opaque origin). That means:

- ✅ Allowed: JS, Canvas/WebGL/WebGL2, Web Audio (after the first touch), touch/pointer events, `fetch` of relative paths inside the package
- ✅ Allowed: saving player progress with the SDK's `Unwind.storage` and leaderboards with `Unwind.leaderboard` (see "Saves and leaderboards")
- ❌ Not allowed: `localStorage` / `sessionStorage` / `IndexedDB` / cookies (they throw; use `Unwind.storage` to store anything)
- ❌ Not allowed: popups, form submission, navigating the top page, accessing the platform page
- Reference assets by **relative path** (`./style.css`, not `/style.css`)
- Avoid external CDNs; bundle dependencies into the game folder so it works offline and on poor connections

### 3D games (three.js and friends)

WebGL works fine in the sandbox; three.js, Babylon.js and PlayCanvas all run.

- Bundle the engine into the game folder (for example `./lib/three.module.min.js`, about 700KB) and import it by relative path, not from a CDN
- Models: `.glb` (single file, recommended) or `.gltf + .bin`; textures: png / jpg / webp, or compressed `.ktx2`; environment maps can be `.hdr`
- Load by relative path: `new GLTFLoader().load('./models/duck.glb', …)`. Draco / KTX2 decoders (`.js` + `.wasm`) must be in the package too,
  pointed to with `setDecoderPath('./lib/draco/')` / `setTranscoderPath('./lib/basis/')`
- ≤ 10MB per file and ≤ 30MB per package: compress models first (`gltf-transform optimize in.glb out.glb --compress draco --texture-compress webp`)
- Phones are limited: `renderer.setPixelRatio(Math.min(devicePixelRatio, 2))`, keep polygon and light counts down, stop the render loop when the page is hidden

## Mobile experience

Stress-relief games are for people under pressure; how it feels matters more than how deep it is:

1. **Fully playable by touch**: handle mouse and touch together with `pointer` events; buttons at least 44×44px
2. **Fill the screen**: `<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">`,
   `html,body{height:100%;margin:0;overflow:hidden;touch-action:none;overscroll-behavior:none;user-select:none}`
3. **No failure penalties**: no Game Over, no countdowns, no losing points. Drop in and leave any time
4. **Instant feedback**: every touch gets visual + sound + haptic feedback
5. **No walls of text**: at most one line of hint on the first screen; gameplay should be intuitive
6. **Performance**: 60fps, avoid allocating lots of objects per frame; pause the loop when the page is hidden
7. The platform overlays a translucent back bar about 56px tall at the top; keep important elements clear of it (use `env(safe-area-inset-top)` + 56px)

## Platform SDK (optional, strongly recommended)

Include it in the entry html:

```html
<script src="/sdk.js"></script>
```

> This is the **only** place an absolute path is recommended: the platform serves `/sdk.js`. Without the platform (opening the file locally) the SDK falls back to no-ops.

```js
Unwind.ready();           // the first frame is drawn; the platform hides its loading screen right away (otherwise it waits until the page and everything it references has downloaded)
Unwind.haptic(10);        // haptic feedback, same argument as navigator.vibrate (milliseconds or an array)
Unwind.relieve(1);        // report "stress relieved" points; they count toward the player's relief stats
Unwind.sound.pop();       // built-in sounds: pop / tap / crack / whoosh / chime, synthesized with WebAudio, no asset files
Unwind.onConfig(({ muted, paused }) => {});  // platform settings changed: muted; paused is true when the game is not in the foreground
```

**Pausing is automatic.** When the game isn't in the foreground (the player switched pages, or the feed preloaded the game), the SDK holds `requestAnimationFrame` callbacks
and releases them when the game comes back; the game needs no code for this. Two things to watch: put `<script src="/sdk.js">` before your own scripts;
and the first frame after resuming sees a big time jump, so cap the per-frame delta in time-based animation (for example `dt = Math.min(dt, 0.033)`).
Logic driven by `setInterval` / `setTimeout` is not paused; check `Unwind.paused` yourself if you need to.

Suggested `relieve` values: a small interaction (popping a bubble) = 1, a big one (smashing a plate) = 3-5, finishing a breathing cycle = 5. The platform rate-limits it, so farming points is pointless.

## Saves and leaderboards

There's no `localStorage` in the sandbox. To remember player progress (unlocked levels, collected items, settings) use `Unwind.storage`; for leaderboards use `Unwind.leaderboard`. Both return Promises.

```js
const save = (await Unwind.storage.get()) || { level: 1, coins: 0 };  // null if nothing was saved yet
save.coins += 10;
Unwind.storage.set(save);           // replaces the whole save; any JSON-serializable value, ≤ 64KB serialized
Unwind.storage.clear();             // delete the save

await Unwind.leaderboard.submit(1234);   // → { best, rank, improved, week: { best, rank, improved } }; the best score is kept all-time and for this week
const { entries, me } = await Unwind.leaderboard.top(10);                    // all-time
const thisWeek = await Unwind.leaderboard.top(10, { period: 'week' });       // this week; resets every Sunday 00:00 UTC, includes resetsAt
// entries: [{ rank, name, avatar, guest, score, me }], me: { rank, score } or null
```

Where it's stored:

- Saves live **on the platform's servers**, one per player × game, for every player; nothing is stored on the player's device
- Signed-in players' saves follow their account: new phone or reinstalled app, same account, same progress
- Players who aren't signed in are **guests**: the platform gives the device (on the web, the browser) a long-lived guest identity, and saves and leaderboards are stored on the server the same way;
  guests show up as "Guest XXXX" on leaderboards. When a guest signs in, their saves and scores merge into the account (the guest's save is used if the account has none for this game; otherwise the account's wins)
- `set` is cheap, so call it whenever progress changes: the platform coalesces rapid `set` calls into one write, and saves immediately when the game is switched away, paused or sent to the background
- Only this game can read and write its saves; other games can't see them. When the author deletes a game, every player's saves and leaderboard entries for it are deleted too. To take a game down for now, use `phew unlist` instead: saves and leaderboards are kept, and after `phew relist` players carry on where they left off
- Your save format may change later: keep a version number in it (like `{ v: 2, ... }`) and migrate old versions when you read them
- Leaderboards rank higher scores first by default; for timed games put `"leaderboard": { "ascending": true }` in `unwind.json`
- In the app, a trophy button under the game opens the leaderboard (This Week / All Time). It appears once the game has received a score, or when `unwind.json` declares `leaderboard`
- When you open the html locally to debug (no platform), saves are kept in memory and the leaderboard only has you

### Verify scoring before publishing

1. Declare `"leaderboard": { "ascending": false }` in `unwind.json`. Use `true` only when lower wins. Replace the stamp counter with a meaningful result. Preserve the units and sort order of existing games.
2. Call `Unwind.leaderboard.submit(score)` on a completed action. Batch frequent updates and handle network failures without interrupting play. Loading, idling and resetting must never earn points. `Unwind.relieve(n)` only tracks relief.
3. Test an action with a mock SDK or development game. Verify the submitted value, sort direction and personal best. Report the metric and test results. Keep test scores off public boards.
4. `phew validate` and `phew publish --dry-run` look for submission calls in the source. Review the actual execution path if warned. For intentionally scoreless games remove both declaration and submission, then add `--no-leaderboard` to either command. The flag leaves the package and prior scores intact.

## Minimal template

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <title>My Game</title>
  <style>
    html, body { height: 100%; margin: 0; overflow: hidden; touch-action: none; user-select: none;
                 -webkit-user-select: none; overscroll-behavior: none; background: #1d2333; }
    canvas { display: block; width: 100%; height: 100%; }
  </style>
</head>
<body>
  <canvas id="c"></canvas>
  <script src="/sdk.js"></script>
  <script>
    const c = document.getElementById('c'), ctx = c.getContext('2d');
    const fit = () => { const d = devicePixelRatio || 1; c.width = innerWidth * d; c.height = innerHeight * d; ctx.setTransform(d, 0, 0, d, 0, 0); };
    addEventListener('resize', fit); fit();
    let stamps = 0, pending = 0;
    function submitStamps() {
      clearTimeout(pending);
      pending = 0;
      Unwind.leaderboard.submit(stamps).catch(err => console.warn('Score unavailable', err));
    }
    function recordStamp() {
      stamps++;
      if (stamps === 1) submitStamps();
      else if (!pending) pending = setTimeout(submitStamps, 2000);
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && pending) submitStamps();
    });
    c.addEventListener('pointerdown', (e) => {
      ctx.fillStyle = `hsl(${Math.random() * 360} 80% 70%)`;
      ctx.beginPath(); ctx.arc(e.clientX, e.clientY, 30, 0, Math.PI * 2); ctx.fill();
      Unwind.haptic(8); Unwind.sound.pop(); Unwind.relieve(1);
      recordStamp();
    });
    Unwind.ready();
  </script>
</body>
</html>
```

## HTTP API (what the CLI uses; you rarely need it directly)

| Method | Path | Notes |
| --- | --- | --- |
| POST | /api/auth/google/exchange | Browser flow: `{code, codeVerifier, redirectUri, name?}` → `{developer, token, created, bound}` |
| POST | /api/auth/google/start | Start Google sign-in → `{sessionId, verificationUrl, userCode, interval, expiresIn}` |
| POST | /api/auth/google/poll | `{sessionId, name?}` → 202 pending / 200 `{developer, token, created, bound}` |
| POST | /api/auth/logout | Revoke the current token (log out; needs a token) |
| POST | /api/auth/logout-all | Revoke all of the developer's tokens (needs a token) |
| GET | /api/me | The current developer and their games (needs `Authorization: Bearer <token>`) |
| PATCH | /api/me | Edit your profile: `{name?, bio?, avatar?, banner?}`; avatar / banner take `preset:<id>` or `null` (needs a token; CLI: `phew profile set`) |
| POST | /api/me/image | Upload an avatar / banner: `{kind: 'avatar'\|'banner', data: base64}`, JPEG / PNG up to 2MB (needs a token) |
| GET | /api/me/analytics?days=7\|30 | Plays, likes and comments per day (UTC) for each of your games (needs a token; CLI: `phew stats`) |
| GET | /api/me/notifications | Notifications: comments others left on your games, `{seenAt, unread, items}` (needs a token; CLI: `phew notifications` / `phew comments`, read-only) |
| POST | /api/me/notifications/seen | Mark notifications as read; only the app calls this, when you open the notifications page |
| GET | /api/games?category=&sort=hot\|new\|feed | Game list (feed = hot games with a game from the last 14 days mixed in every few) |
| GET | /api/games/:slug | Game details |
| POST | /api/games | `{manifest, files: {relativePath: base64}}` publish (needs a token) |
| POST | /api/games/:slug/unlist | Unlist one of your games: nobody else can find or open it; all versions, player saves, leaderboards, stats and comments are kept (needs a token; CLI: `phew unlist`) |
| POST | /api/games/:slug/relist | Put it back (needs a token; CLI: `phew relist`). Publishing a new version while unlisted does not relist it |
| DELETE | /api/games/:slug | Delete one of your games with all its saves and leaderboards; cannot be undone (needs a token) |
| GET / PUT / DELETE | /api/games/:slug/state | The current player's save for this game; PUT `{state}`, ≤64KB. The player is identified by a sign-in token or a guest id (`Bearer guest-<uuid>`). In games, use `Unwind.storage` |
| GET | /api/games/:slug/leaderboard?limit=10&period=all\|week | Top n `{entries, me, total, ascending, period, resetsAt?}`; `week` is this week's board |
| POST | /api/games/:slug/leaderboard | `{score}` submit a score (sign-in token or guest id); only the best is kept. In games, use `Unwind.leaderboard` |
| POST | /api/guest/merge | `{guestId}` after signing in, merge a guest's saves and scores into the account (needs a token) |
| GET | /llms-en.txt | This document (`/llms.txt` is the Chinese version) |

Server error messages for sign-in and the API are currently in Chinese; package validation messages are in English.
