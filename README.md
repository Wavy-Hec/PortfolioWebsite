# Hector Lugo III: portfolio

Live: [wavy-hec.github.io/PortfolioWebsite](https://wavy-hec.github.io/PortfolioWebsite/)

The site of Hector Lugo III, M.S. in Computer Science from UTRGV (December 2026), who works on reinforcement learning
and vision systems for robots. Plain HTML, CSS and JavaScript modules: no framework, no build step, nothing to install.

## What is where

`index.html` holds every screen: the menu, Projects and a page for each, Experience, Research, About and the résumé. It
reads as one page without scripts.

| Path            | What it holds                                                                                      |
| --------------- | -------------------------------------------------------------------------------------------------- |
| `css/`          | `console.css` for the frame, the menu and the project pages, then the read pages, demos and stills |
| `js/main.js`    | What the page runs, in order                                                                       |
| `js/screens.js` | One screen at a time, each with an address, and the keys, pointer and touch that move between them |
| `js/art/`       | The moving pictures: a WebGL2 renderer that draws 3D models as squares of light                    |
| `js/demos/`     | The figures on the project pages, each loaded when it nears the screen                             |
| `js/game/`      | A hidden game, loaded only when someone finds it                                                   |
| `media/`        | Clips, and the 3D models with their licenses                                                       |
| `img/stills/`   | The art as pictures, for browsers without WebGL2 and for the page without scripts                  |
| `papers/`       | The ICMLA 2026 paper, the accepted version with IEEE's notice                                      |
| `tools/`        | What makes the models, the stills and the clips; none of it is needed to serve the site            |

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

- `make-solids.js` builds the 3D models in `media/solids.bin`. The objects are drawn in `solids-shapes.js` and the robots
  made in `solids-robots.js`; each of the other `solids-*.js` files does one step of the work. The robots come from their
  makers' models, which `robot-sources.py` cuts into moving parts, and `robot-moves.py` takes the G1's kick, dance, flip
  and walk from CMU's motion capture database.
- `make-stills.js` draws `img/stills/` with the site's own renderer. Run it after changing the art.
- `make-media.sh` cuts the clips from the project repositories.
- `og-card.html` is the link-preview card, `img/og-card.png`.
- `make-about-photo.py` and `make-portrait.py` make the About photograph and the hidden game's portrait.
