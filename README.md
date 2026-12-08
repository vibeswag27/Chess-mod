# Creature Chess

Chess with creatures asleep inside the pieces. A knight that captures wakes as a Crawler, a bishop
that dies comes back as a Wraith, and nine more wait in the other pieces.

**Play it:** https://vibeswag27.github.io/Chess-mod/

## Rule changes

- **8 December 2026.** The Crawler now sleeps in a knight and the Burster lives in a pawn (they traded
  places). The Broodmother leaves Burster pawns instead of sleeping Crawlers. The Necromancer turns
  every piece she captures: it rises on her side, as a plain piece, on the square she left. Games
  that were already going finish under the old rules; every new game and rematch uses the new ones.

## Put it on your phone

- **iPhone:** open the link in Safari, tap Share, then **Add to Home Screen**.
- **Android:** open the link in Chrome, tap the three dots, then **Add to Home screen**.

It then opens full screen like any app, plays the computer with no connection once it has been opened
one time, and updates itself when a new version is published here.

## Play a friend, each on your own phone

One of you taps **Play a friend**, then **Start a game**, and sends the invite (or reads out the
6-character game code). The other opens the invite link, or taps **Play a friend** and types the code.
Each of you chooses the creatures for your own army and taps **Ready**; the game starts when both are.

- The player who starts the game has the pale army and moves first. **Rematch** swaps sides.
- The game is kept on both phones. Close the app and come back whenever you like.
- Moves travel through free public message relays (several at once, so one being down does not matter).
  They need no account, but they are public: anyone who learns a game's code could watch or interfere,
  so keep codes between the two of you.
- Use the same way of opening the app for the whole game. On an iPhone the home-screen app and Safari
  do not share what they keep, so a game begun in one is only watched from the other.

## What is in this repository

- The files at the top level are the app exactly as GitHub Pages serves it. They are built by a script,
  so do not edit them by hand.
- `source/` is the project: the rules (`src/engine.js`), the piece art (`src/pieces.js`), the record of a
  two-phone game (`src/record.js`), the link between phones (`src/net.js`), the screen (`src/js/`),
  the tests (`test/`) and the design notes (`docs/`).

## Working on it

```
cd source
npm install
npm run build    # writes the app into the top level, and a single-file copy into source/dist
npm test
```

The tests need Node, Python 3 and Playwright with Chrome.
