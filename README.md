# Creature Chess

Chess with creatures asleep inside the pieces. A pawn that captures hatches into a Crawler, a bishop
that dies comes back as a Wraith, and nine more wait in the other pieces.

**Play it:** https://vibeswag27.github.io/Chess-mod/

## Put it on your phone

- **iPhone:** open the link in Safari, tap Share, then **Add to Home Screen**.
- **Android:** open the link in Chrome, tap the three dots, then **Add to Home screen**.

It then opens full screen like any app, plays with no connection once it has been opened one time,
and updates itself when a new version is published here.

## What is in this repository

- The files at the top level are the app exactly as GitHub Pages serves it. They are built by a script,
  so do not edit them by hand.
- `source/` is the project: the rules (`src/engine.js`), the piece art (`src/pieces.js`), the screen
  (`src/js/`), the tests (`test/`) and the design notes (`docs/`).

## Working on it

```
cd source
npm install
npm run build    # writes the app into the top level, and a single-file copy into source/dist
npm test
```

The tests need Node, Python 3 and Playwright with Chrome.
