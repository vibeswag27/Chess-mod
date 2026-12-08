# Calls made while building the home-screen app and two-phone play

2026-12-07. Everything here was decided during the build without asking, either because the design
left it open or because the plan turned out wrong on a detail. Any of it can be changed. Each line
ends with what it costs if the call was the wrong one.

## How a game with a friend works

- The player who starts the game has the pale army and moves first. Rematch swaps sides, and each
  player keeps their own creatures on their new side.
- Both armies' creatures are visible to both players. Each player can only change their own.
- Changing a pick takes back your Ready. Before the first move, a start can still be undone by a pick
  made in the same second on the other phone; from the first move on, the game stands and that late
  pick is lost. *Cost: one surprised player in a rare race.*
- A resignation stands even if the other side made a move in the same second. *Cost: that move is dropped.*
- Resign takes two taps within four seconds. *Cost: one more tap.*
- There is no leaving a game while it is going on: the way out is Resign. Leave game appears before the
  start and after the end. *Cost: dropping a game means resigning it.*
- Menu goes back to the start screen and never ends a game.
- A king's Lich rising is the only legal move when it happens, so whichever player's phone gets there
  first plays it; nobody has to open their app for it. *Cost: none, both phones would write the same move.*
- A game that reaches 600 moves (300 each) is called a draw. *Cost: a draw in an absurdly long game.*
- One game with a friend is kept per phone. Opening an invite to another game takes its place; the old
  game can be rejoined from its own link or code. *Cost: a second tap on the old link.*
- A third phone that opens a game watches. If two phones try to take the second seat at the same
  moment, one of them gets it and the other watches.
- A seat belongs to whatever joined the game: one browser, or the home-screen app. On an iPhone those
  keep separate things, so a game joined from the link in Safari is only watched from the home-screen
  app, and the reverse. Clearing the browser's data loses the seat too. The watching screen says what
  to do. *Cost: a stuck game for someone who switches part-way. A "take my seat back" button would fix
  it; it needs a change to how seats are recorded.*
- Send invite is shown until the second player arrives. The game code stays on screen throughout.

## How the app behaves

- It opens where it was left: in a game that was going on (with a friend or the computer), otherwise on
  the start screen. *Cost: one extra tap to reach the start screen.*
- Games against the computer are now kept on the phone too (the creatures and the moves).
- It updates itself whenever nothing is half done on the screen, even between moves of a game, because
  every game comes back exactly where it was. It never reloads with a move in flight, a piece in your
  hand, or a code being typed. *Cost: a one-second flash when an update arrives mid-game.*
- The line under the headline now always shows advice that fits the moment. Before, "Tap one of your
  pieces…" could be left under the result at the end of a game.
- Leaving the table (Menu, or closing the app) simply hangs up; the relays tell the friend at once.
- A small old fault is gone: tapping Take back within a quarter second of your own move could count
  that position twice toward the three-times draw.
- Two-phone play uses a ready-made library for talking to the message relays (345 KB, fetched the first
  time Play a friend is opened) instead of a small one written for this app, because the real relays
  cannot be reached from where the app was built and a widely used library was the safer bet.
  *Cost: a larger download once.*

## How it is built

- `source/src/js/` holds the screen in small files joined in name order. Files named `*.app.js` are
  left out of the Claude page. The hand that picks and plays a move (`15-play.js`) is shared by the
  computer game and the friend game; each fills in six small functions.
- The record of a two-phone game (`record.js`) stores each side's creatures as a pair, pale first.
  Functions that refuse a change hand the record back untouched; only `addMove` answers `null`.
  Anything received is rebuilt from its known parts and replayed through the rules before it is believed.
- Settling two copies of a game: a later game number wins; then a resignation; then the longer move
  list; then a fixed tie-break. During setup each side's newer picks are kept.
- The link (`net.js`): presence is tracked per relay; a newcomer is answered at once; a phone puts its
  record back on a relay that holds something else (once for each different thing it finds there, so two
  phones that disagree cannot shout for ever); the game calls `send` whenever its record changes, which
  is what carries a record between relays only one phone can reach; `wake()` checks open connections
  when the app comes back to the front and leaves connecting ones alone.
- The test relays are set with `creatureChess.relays(list)` and kept on the phone under `cc.relays`.
  Nothing in a web address can change which relays are used.
- Kept on the phone: `cc.pid`, `cc.room`, `cc.army`, `cc.cpu`, `cc.at`, and `cc.relays` in tests.
- The update check remembers that it has already reloaded by the `?v=` in the address rather than in
  storage, so it works on phones that keep nothing. The offline copy holds one version of each file.
- The link reports who is on a game's line as a list of players, not a yes or no, so a watching phone
  is not mistaken for the friend.
- The board file (`10-board.js`) also owns the promotion picker and the end-of-game banner, and is
  handed the function to call on a tap.
- Drawing the board from the dark side and keeping things on the phone were planned for the first step
  and written in the fourth, when a test could fail without them.
- The update check lives with the screen code (`80-shell.app.js`) because it has to know what is on
  the screen.
- The single-file Claude page was given the search description its host asks of every page.
- The icon is drawn by `test/icon.py` from the piece art.
- GitHub Pages switched itself on when the `gh-pages` branch was first pushed.
- Everything is on the `gh-pages` branch, which is the branch the site is served from; `main` still
  holds only its one-line README and nothing was merged into it. *Cost: someone who opens the
  repository on GitHub sees the near-empty `main` first.*
- The plan was carried out without being shown for review first, task by task in one sitting, and the
  final review was done before the app was published rather than after. *Cost: no say in how it was
  carried out; the plan and design are in `docs/superpowers/` to read afterwards.*
- This list, rather than the hand-over message, carries the full set of calls, because the message is
  read on a phone. *Cost: one link to open.*
- The owner's name was taken out of the design notes before they went into a public repository.

## Known and left alone

- On a weak signal the app can be slow to open: the offline copy is only used once the network has
  failed outright (same recipe as Monkey Jones).
- If your friend resigns at the very moment you are choosing a promotion or are half-way through a
  Crawler's two jumps, that stays on screen until tapped. The result is still right.
- While creatures are being chosen, the description of the piece you tapped is cleared whenever your
  friend changes a pick.
- When one player leaves a finished game for good, the other only sees "Your friend is away".
- The start screen says "Continue against the computer" for a computer game that has already ended.
- On the smallest phones the Ready and Resign buttons need a short scroll.
- `net.js` keeps two small look-up tables keyed by text from outside in ordinary objects. No effect
  was found; they should be prototype-free.
- End-of-game detection and move matching are written twice (computer game and record).
- The plan document names `30-friend.js`; the code has `30-friend.app.js` and `40-home.app.js`.

## What was not checked

- **The real relays.** Where this was built, only a relay on the same machine could be reached. The
  first game between two real phones is the first time the public relays are used.
- **A second reviewer.** The final review was done by the author. Its second pass found a serious fault
  (a phone woken while still connecting kept opening new connections without end); that is fixed and
  tested, but it shows the kind of thing a single pair of eyes can miss.
- **A real iPhone.** The screens were checked in a phone-sized Chrome. The home-screen name fitting
  under the icon, the share sheet and the notch spacing were not seen on a device.

## The second rule set (8 December 2026)

The owner asked for three changes: the Crawler and the Burster trade places, the Broodmother's eggs
become exploding pawns, and the Necromancer raises every piece she captures. The design is in
`docs/superpowers/specs/2026-12-08-second-rule-set-design.md`. Calls made along the way:

- **Built without a typed "go".** He asked for each change in his own words and a question about the
  Necromancer had gone unanswered twice, so the summary was sent to him and the build started, with
  the offer to change anything before it went live.
- **Which Necromancer.** Of the two readings offered, he never picked. His words ("raise every piece it
  captures") describe the first: what she captures rises on her side. Her old one-time power is gone.
- **What she raises is plain.** A creature comes back as the ordinary piece it grew from, and a piece
  with a creature asleep in it comes back without it. Otherwise she would be a way to collect Crawlers,
  which is the problem the swap set out to fix.
- **When nothing rises.** A Burster kills her; a sleeping Wraith slips away to its own square; stone
  only cracks; and a pawn does not rise if she left from the far back row, where a pawn cannot stand.
- **A Burster pawn that reaches the far row promotes,** by walking or capturing, and the Burster is gone.
- **Pawns may still promote to a Crawler.** He asked for that earlier and it is rare.
- **Games already going keep the old rules to their end.** Every game carries the number of the rule
  set it began under. Nothing kept on a phone by the first version carries one, so all of it is rules 1.
- **A rematch, "Play again" and "New game" move on to the new rules,** with Crawler and Burster picks
  renamed so the same squares stay special. Taking a move back stays in the game and its rules.
- **A new-rules game is written in a second form of the record** that the first version of the app
  refuses outright. In the first form it would have dropped the rules number and read the game as an
  old-rules one. So a phone still on the first version cannot join a new-rules game until it updates,
  which it does when the app is opened or brought back to the front.
- **If two phones on different versions both tap Rematch,** the game is played under the old rules,
  so the phone that has not updated is not locked out.
- **The creature guide describes the new rules.** While an old-rules game is on the table it carries a
  note saying so, and tapping a piece always describes it as that game plays it.
- **A phone that has not updated can still start a game, and it will be an old-rules one.** A phone
  with the update joins it under the old rules with its usual army renamed back, and while creatures
  are being chosen it says the game uses the old rules and why, so there is time to start over.
- **How the computer values the changed pieces** under the new rules was set by judgment, not tuned:
  a Burster adds 50 to a pawn (110 to a knight under the old rules), the Broodmother is 980 (1040),
  the Necromancer 1050 asleep or awake (1040 and 900).
- **One earlier test expectation was rewritten:** the record test that said a rematch keeps the first
  form. Every other earlier test passes untouched, with the old rules asked for by number.

Left alone:

- A phone on the first version that never heard how a game ended (it was offline for the resignation
  or the last move, and its friend has already started the next game under the new rules) goes on
  showing that game as unfinished until it updates.
- The message for a friend on a newer version of the app cannot be seen in real use until there is a
  version after this one. It was tested with a made-up record. A made-up record that names some other
  game's code would set it off too.
- A phone on the first version that is looking for a new-rules game is told nothing; that version
  cannot be changed any more. It finds the game once it has updated.
- For a few minutes after a new version is published the host can hand out the old and the new one in
  turn. A phone given the first version again after running this one would lose the Burster and
  Crawler picks from a kept computer setup and would forget a kept new-rules friend game until the
  relays or the friend's phone give it back.
- Under the new rules the list of the dead is still kept, though nothing reads it, and the computer
  orders its captures by the old values.

Not checked:

- **Two real phones on different versions.** The first version's own code was run beside the new code
  in the tests, including 300 random storms of late and lost copies, but not on two devices.
- **Balance.** The Necromancer is now the strongest piece in the game by a distance. That is what was
  asked for; nobody has played enough games to say whether it is too much.
- **A second reviewer.** As before, the final review was the author's own.
