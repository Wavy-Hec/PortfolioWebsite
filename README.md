# Hector Lugo III: portfolio

Live: [wavy-hec.github.io/PortfolioWebsite](https://wavy-hec.github.io/PortfolioWebsite/)

The site of Hector Lugo III, M.S. in Computer Science from UTRGV (December 2026), who works on reinforcement learning
and vision systems for robots. Plain HTML, CSS and JavaScript modules: no framework, no build step, nothing to install.

## What is where

`index.html` holds every screen: the menu, Projects and a page for each, Experience, Research, About and the résumé. It
reads as one page without scripts. `js/main.js` starts everything, so it is the place to begin reading.

| Path          | What it holds                                                                                                |
| ------------- | ------------------------------------------------------------------------------------------------------------ |
| `css/`        | `console.css` for the frame, the menu and the project pages, then the other pages, figures and stills        |
| `js/`         | Moving around the site: one screen at a time, each with an address, by keys, mouse or touch                  |
| `js/art/`     | The moving pictures: a WebGL2 renderer that draws 3D models as squares of light                              |
| `js/demos/`   | The figures on the project pages, each loaded when it nears the screen                                       |
| `js/walk/`    | The walk: the projects stand along an avenue, and the arrow keys lead the robot dog past them                |
| `js/game/`    | A hidden game, loaded only when someone finds it                                                             |
| `media/`      | Clips, and the 3D models with their licenses                                                                 |
| `img/stills/` | The art as pictures, for browsers without WebGL2 and for the page without scripts                            |
| `poker/`      | The table of [poker-rl](https://github.com/Wavy-Hec/poker-rl), copied here so that the Poker page can run it |
| `papers/`     | The ICMLA 2026 paper, the accepted version with IEEE's notice                                                |
| `tools/`      | What makes the models, the stills and the clips; none of it is needed to serve the site                      |

Some of the figures are small versions of real work, and their logic is kept apart from the drawing:

- `js/demos/flowcount/` has FlowCount's tracker, ported from Python: a Kalman filter, Hungarian assignment and the line
  counter.
- `js/demos/search/robots.js` is how three robots look for a chair, with no memory, a fixed one, and one they revise.
- `js/demos/drive/gait.js` is the Go2's trot and the inverse kinematics of its legs.
- `js/demos/fullcourt/season.js` plays the rest of an NBA season from Elo ratings, playoffs included.
- `js/demos/fighters/rule.js` is the rule that turns the direction of the nearest rival into one of seven words.

## Run it

Modules need a server, even a local one:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Change it

GitHub Pages publishes `main`. After changing a script, a stylesheet, a model or an image, run

```bash
node tools/stamp.js
```

It gives each file in `index.html` a version made from its contents, so that browsers fetch what changed and keep the
rest. `npx prettier --write css js tools README.md` formats the code.

## Tools

Each says at the top how to run it.

- `make-solids.js` builds the 3D models in `media/solids.bin`, and those that a first visit shows in
  `media/solids-first.bin`. The objects are drawn in `solids-shapes.js` and the robots made in `solids-robots.js`; each
  of the other `solids-*.js` files does one step of the work. The robots come from their makers' models, which
  `robot-sources.py` cuts into moving parts, and `robot-moves.py` takes the G1's kick, dance, flip and walk from CMU's
  motion capture database.
- `make-stills.js` draws `img/stills/` with the site's own renderer. Run it after changing the art.
- `make-media.sh` cuts the clips from the project repositories, and `copy-poker.sh` copies the poker table.
- `og-card.html` is the link-preview card, `img/og-card.png`.
- `make-about-photo.py` and `make-portrait.py` make the About photograph and the hidden game's portrait.
