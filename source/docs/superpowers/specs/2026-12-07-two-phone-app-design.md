# Creature Chess: home-screen app with two-phone play

Date: 2026-12-07. Status: approved by the owner on 2026-12-07.

## Intent and why

The owner wants to play Creature Chess against a friend, each on their own phone, with the game
installed on the home screen like an app. He already has this setup for Monkey Jones
(a public GitHub repository served by GitHub Pages, added to the home screen from Safari,
updating itself when new files are pushed) and asked for the same thing here. He chose
"two-phone play in the app" over keeping it on the Claude page, so that the friend needs
nothing but the link. Playing the computer stays.

## Goals

- A home-screen web app served from a new public GitHub repository, set up like Monkey Jones:
  self-contained files, offline play against the computer, self-update on open.
- Two-phone play: one player creates a game and sends a short code or link, the other joins.
  Each picks creatures for their own army, both tap Ready, then moves appear on the other
  phone as they are made.
- A two-phone game survives closing the app: when the players come back it resumes.
- The same rules engine and the same rule tests as today. No rule changes in this project.

## Non-goals (for now)

- Matching with strangers, accounts, profiles, chat, ratings.
- "Your move" notifications while the app is closed.
- Take-backs in two-phone games. Hidden creatures. More than two players (extra devices
  that open a code may watch but not move).
- Two-phone play on the Claude page (the page cannot reach outside relays). The Claude page
  stays as the play-the-computer version and keeps getting rule updates.

## Anti-goals

- Anything the friend has to sign up for.
- A server or paid service the owner has to keep running.
- Breaking the existing play-the-computer game or its saved rules.

## Constraints

- GitHub Pages serves static files only, and on the free plan only from a public repository,
  so anyone with the link can open the app.
- This session can push only to repositories the Claude GitHub App has been given. Today that
  is Monkey-Jones only. The owner creates the new repository and grants access (same steps as before).
- This workspace cannot reach outside hosts other than package registries and GitHub, so the
  live relays cannot be exercised from here. Two-phone play is tested here against a local
  relay; the first test against the real relays happens on the owner's phones.
- iOS suspends a home-screen app in the background, so every return to the app must reconnect
  and catch up.

## Approaches considered for linking the two phones

1. **Direct phone-to-phone link (WebRTC) with a free meeting-point service.** No accounts, but
   both players must be online at the same moment, and a direct link between two phones on
   cellular often needs a relay server that is no longer offered free without an account.
2. **Free public message relays (MQTT over secure WebSocket), several independent ones at once.**
   No accounts, works on cellular because each phone only makes an ordinary outgoing connection,
   and the latest position can be left on the relay for the other phone to pick up. The services
   are public test services: nobody guarantees them, and messages on them are not private.
3. **A hosted database (Firebase or Supabase).** The most dependable and keeps games for good,
   but the owner would have to create an account and a project, and keys go into the app.

**Chosen: 2.** The owner picked "two-phone play in the app, for now", and 2 is the only one that needs
nothing from him or the friend. The link code sits behind one small interface (`Net`) so that 3
can replace it later without touching the game. This is Claude's call, flagged to the owner.

## How it works

### Screens

- **Start:** "Play the computer" (today's setup screen) and "Play a friend".
- **Play a friend:** "Start a game" gives a 6-character code and a "Send invite" button
  (share sheet where available, otherwise copy). "Join a game" takes a code. Opening an invite
  link (`…/#g-CODE`) joins directly.
- **Setup (two-phone):** the board from your own side. You tap only your own pieces to place
  creatures; the other army updates live as your friend picks. Each player taps Ready; changing
  a pick un-readies you. When both are ready the game starts.
- **Game:** as today, plus: the board is drawn from your own side, a line showing whether your
  friend is on the page, a small connection light, Resign, and after the game Rematch (sides swap).
  No take-back.

### Calls made by Claude (the owner can overrule any of them)

- The player who starts the game plays the pale army and moves first; Rematch swaps sides.
- Both armies' creatures are visible to both players.
- All eleven creatures are available. Your army starts as the one you used last time on that
  phone; the first time, it starts with every creature on, as play-the-computer does.
- After a game ends, either player may start the rematch.
- A third device that opens the code watches.
- The home-screen name and icon say "Creature Chess" (working title).

### The game record

One small record is the whole truth of a two-phone game:

```
{ v: 1, code, n: game number in this room, pale: playerId, dark: playerId,
  hosts: { pale: {square: creature}, dark: {square: creature} }, ready: [bool, bool],
  sv: [n, n],   // how many times each side has changed its setup; the higher count is newer
  moves: [[f, t, k, m, p], …], end: null | { why: "resign", by: 0|1 } }
```

The position is always rebuilt by replaying `moves` from the start position with `hosts`,
using the rules engine. A record is accepted only if every move in it is legal at its turn.
Between two valid records for the same game, the one that is further along wins
(setup: the newer pick for each side; play: the longer move list that starts with the other).
A higher game number (rematch) replaces a finished game. Seats: the creator takes pale; the
first other player seen takes dark; if two claims for dark ever disagree, the smaller player id
keeps the seat and the other watches.

Each phone keeps its record in local storage and republishes it whenever it changes and
whenever it reconnects. The record is sent whole each time, never as a "what changed" message,
so a missed message cannot leave the phones disagreeing.

### The link (`Net`)

- `Net.join(code, onRecord, onPresence, onStatus)`, `Net.send(record)`, `Net.leave()`.
- Implementation now: MQTT 3.1.1 over secure WebSocket to several public relays at the same
  time (first choices: broker.emqx.io:8084, test.mosquitto.org:8081, broker.hivemq.com:8884,
  mqtt.eclipseprojects.io:443). Topic `creaturechess/1/<code>/rec` holds the record, published
  retained so a phone that arrives later receives it at once. Topic `…/here/<playerId>` carries
  presence (a heartbeat, and a farewell message the relay sends if the phone drops).
- Everything received is treated as untrusted: parsed defensively, validated by replay,
  ignored if invalid. Codes are 6 characters from 31 unambiguous symbols.
- Known limit: messages are not signed. Someone who learned a game's code could send legal
  moves for either side. Accepted for games between friends; a hosted database (approach 3)
  is the fix if it ever matters.
- Works with any one relay up. With none up, the screen says so and keeps trying; the game
  record stays on the phone.

### App shell (same recipe as Monkey Jones)

- `gh-pages` branch: the served files at the root (`index.html`, `manifest.webmanifest`, `sw.js`,
  `version.json`, icons 180/192/512, fonts, the MQTT client file, `.nojekyll`) and the project
  under `source/` (`src/`, build scripts, `test/`, `docs/`).
- Service worker: network first, saved copy when offline. `version.json` build stamp checked on
  open; a newer build reloads the app.
- Fonts shipped with the app (no outside requests except the relays).
- Standalone display, dark theme color, safe-area padding.
- Play-the-computer games are also saved on the phone so closing the app does not lose them.

## What is left to the builder

- Exact wording and layout of the new screens, within the existing look.
- The icon (drawn from the existing piece art).
- Whether to ship a library for the relay protocol or a small client written for this app;
  either way it must be tested against a real local relay.
- Reconnect timing and heartbeat intervals.

## How it will be checked

- Existing rule tests stay green.
- Record logic (accept, reject, merge) tested as pure functions.
- Two simulated phones against a local relay: create, join, pick, ready, play to checkmate,
  drop one phone mid-game and bring it back, rematch.
- The served files checked the way a host serves them: no outside requests on load, offline
  reload, self-update.
- On the owner's phones: the first connection through the real relays.
