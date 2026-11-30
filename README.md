# Lexigram Legions

A word game, duh. Spell words from the letters you draft, and each word becomes a fighter whose strength comes from its letters. Then your squad battles on its own.

## Play

Open `standalone/index.html` in a browser. It's one self-contained file, so you can also host it anywhere.

To play it from GitHub Pages, turn Pages on for the `main` branch (root folder) in the repo's settings. The game is then at `/standalone/` under your Pages address.

## How a run works

- Three acts on a branching map, each ending in a boss.
- At each fight you draw a rack of letters, forge words into a squad, and watch them battle.
- Gilded tiles, runes and relics change how words fight. Out of hearts means the run is over.

## Duels

Choose **Duel a friend** on the title screen. One player starts a duel and gets a 5-letter code; the other joins with that code. The two browsers link directly (PeerJS), with no server of your own needed.

- **Quick duel:** each round both players get the same rack, then draft 3 more tiles from offers you both see. Picks and squads stay sealed until both lock in. Best of five rounds.
- **Race to the boss:** both play act 1 on the same seed. After the boss, or once out of hearts, each draws from their own bag, drafts 3 tiles from shared offers, and forges a final squad (relics count, the Muse is off), and the two squads fight once. While you wait for your rival, you can tap ink drops in a small side game that doesn't affect the duel.

Duels need the PeerJS library, which the page loads from unpkg or jsDelivr.

## Build

The game is written in plain JavaScript with no build tools. Edit the files in `src/`, then run:

```
sh build.sh
```

This writes `standalone/index.html` and `word-forge-2.html`. The second one is the version made for claude.ai pages and isn't committed.

## Tests

The tests use Node with no packages:

```
sh build.sh
node tests/rules.js
node tests/duel.js
node tests/race.js
node tests/bot.js
node tests/ui.js
node tests/peerui.js
node tests/peerrace.js
```

`tests/duelui.js` and `tests/raceui.js` test the claude.ai version's duels. `tests/snap.js` with `tests/raster.py` makes screenshots and needs Python with numpy and Pillow.

## Word list

Words come from the ENABLE word list, which is in the public domain.
