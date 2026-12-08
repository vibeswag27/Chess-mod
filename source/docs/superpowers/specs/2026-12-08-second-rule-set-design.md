# The second rule set: design

Date: 2026-12-08.

Status: the owner asked for all three changes in his own words, and was shown the summary of this design
before the build started, with the offer to change any of it before it went live. One point was not
his explicit pick: he was offered two readings of the Necromancer change and never chose. His own
words ("raise every piece it captures similar to the brood mother") describe the first, so the builder
took it and told him so.

## Why

- The owner finds the Crawler "way too over powered" where it is: it sleeps in a pawn, pawns capture
  all the time, and the Broodmother lays a new one with every capture. His fix: "if the positions were
  switched it would be better", and the Broodmother's eggs become exploding pawns as well.
- He finds the Necromancer too weak next to the Broodmother: she raises one piece, once.

## What changes (new games only)

1. **The Crawler sleeps in a knight.** It wakes the first time that knight captures. Awake, it is the
   same Crawler as today.
2. **The Burster lives in a pawn.** Whatever captures that pawn dies with it, a king cannot capture it,
   and a Spitter's spit still kills it safely. This holds for en passant too.
3. **The Broodmother leaves a Burster pawn** on the square she left with each capture, instead of a
   sleeping Crawler. As today, nothing is left on the far back row.
4. **The Necromancer turns what she captures.** She wakes the first time her queen captures. From that
   capture on, every piece she captures rises on her side, as a plain piece, on the square she just
   left. Her old one-time power (raising one of her own side's dead) is gone.
5. **Starting armies:** the Crawler and the Burster trade places. The Burster starts in the e-pawn and
   the Crawler in the g-knight. When choosing creatures, a pawn offers Burster or Parasite and a knight
   offers Weaver or Crawler; still one of each creature per side.

Calls made for the owner (he can overrule any of them):

- A Burster pawn that reaches the far row, by walking or by capturing, promotes like any pawn and the
  Burster is gone. It lives in the pawn, not in what the pawn becomes.
- Pawns may still promote to a Crawler. He asked for that earlier, and it is rare enough not to bring
  the problem back.
- A Parasite that captures a Burster pawn takes it over, as it does with a Burster knight today.
- What the Necromancer raises is always a plain piece. A creature comes back as the ordinary piece it
  grew from (a Crawler as a knight, a Wraith or Banshee as a bishop, a Spitter or Gargoyle as a rook,
  a Weaver as a knight, a Broodmother or Necromancer as a queen), and a piece with a creature still
  asleep in it comes back without it. Otherwise she would be a way to collect Crawlers.
- A pawn she captures does not rise if she left from the far back row, where a pawn cannot stand: the
  same rule as the Broodmother's pawns.
- If what she captures gets away or takes her with it, nothing rises: a Burster kills her, a sleeping
  Wraith slips to its own square, and stone only cracks.
- The Necromancer becomes very strong, strongest when she takes big pieces. That is what was asked
  for. If she turns out too strong, toning her down is another change of the same kind.

## What does not change

The Crawler's own moves, every other creature, and how two-phone play works.

## Goals, non-goals, anti-goals

- Goal: Crawlers become scarce (one per side from the start, none from the Broodmother) and the
  Necromancer is worth choosing over the Broodmother.
- Non-goal: changing what an awake Crawler can do.
- Anti-goal: a game that is already going must not change under the players, break, or vanish because
  the app updated. That includes games against the computer.

## Constraints

- A game is stored as its creatures and its moves and is rebuilt by replaying them. If the rules
  simply changed, every game in progress would replay differently or not at all.
- Two phones can be on different versions for a while. The app updates itself when it is opened or
  brought back to the front.
- A phone still on the version that shipped first drops what it does not know from a record and
  would read a new-rules game as an old-rules one. It must not be able to read one at all.

## Approaches

1. **Every game carries the number of the rules it was started under** (chosen). The rules engine
   knows both sets. A game keeps its rules to the end; new games and rematches use the new ones.
   Costs a little more code, and the old rules stay in the engine.
2. Change the rules for everything. Least code, but it breaks every game in progress. Rejected: it is
   exactly the anti-goal.
3. Change the rules and close games in progress with a notice. Simple, but it ends the owner's
   current games for him. Rejected for the same reason.

The owner talks about how the game plays, not how it is built, so the choice of approach is the
builder's and is recorded here as such.

## How the chosen approach works

- The position carries a rules number (1 as first shipped, 2 with this change); a position without
  one is 1. The differences are small: which piece each creature may sleep in, what the Broodmother
  leaves, what the Necromancer does, and how much the computer values those pieces.
- A two-phone record under rules 1 is written exactly as before, so phones still on the old version
  read old games unchanged. A record under later rules is written in a second form (`v: 2`, with its
  rules number), which the old version refuses outright rather than misreads.
- A rematch is a new game: it takes the newest rules, and each player's Crawler and Burster picks
  trade names so the same squares stay special.
- If two copies of a game that has not started disagree on the rules number, the lower one wins, so a
  phone that has not updated yet is not locked out of a rematch it started.
- A phone handed a record from a later version than its own says so and checks for an update at once.
- Games against the computer kept on the phone carry their rules number the same way; one kept by
  the first version is rules 1 and goes on under them until it ends.
- Armies kept from before the change have their Crawler and Burster picks trade names.
- The creature guide describes the new rules. While an old-rules game is on the table it carries a
  note saying so, and tapping a piece always describes it under the rules of the game on the table.

## Left to the builder

- Exact wording of the new and changed lines.
- How much the computer values a knight with a Crawler asleep in it, a Burster pawn, the Broodmother
  and the Necromancer under the new rules.

## Checks

- Rule tests for the new rules, with every existing rule test still passing for the old ones.
- Random games under both rule sets.
- A two-phone game and a computer game kept by the first version come back after the update with the
  old arrangement and play on; the game after them uses the new rules.
- The two-phone test, updated for the new starting armies.
