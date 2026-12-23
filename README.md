# Hector Lugo III: portfolio

Live: [wavy-hec.github.io/PortfolioWebsite](https://wavy-hec.github.io/PortfolioWebsite/)

The site of Hector Lugo III, M.S. in Computer Science from UTRGV (December 2026), who works on reinforcement
learning and vision systems for robots. Plain HTML, CSS and JavaScript: no build step, no framework, no runtime
dependencies.

## Files

| Path                                                    | What it is                                                                                                                         |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `index.html`                                            | The page: the menu and a screen each for Projects, every project, Experience, Research, About and the résumé                       |
| `css/console.css`                                       | The console's look: the field between its two bands, the type and colors, the menu, the shelves and a project's page               |
| `css/pages.css`                                         | The screens that are read: Experience, Research, the résumé, and About with the mountains at its foot                              |
| `css/demos.css`                                         | The figures: FlowCount's plate, the footage, the paper's results, the sketches and the disc browser                                |
| `css/stills.css`                                        | The art's stills in their boxes: always beside an entry, elsewhere where the art cannot run and without scripting                  |
| `js/console.js`                                         | The screens and their addresses in the hash, and the keys, pointer and touch that move through them                                |
| `js/console-scenes.js`                                  | What the art shows on each screen, and in which color                                                                              |
| `js/console-art.js`                                     | The art's stage: one canvas behind the screens, its clock, the band's Pause, and the stills where the art cannot run               |
| `js/console-entries.js`                                 | The moving pictures beside Experience's entries and Research's papers                                                              |
| `js/lattice.js`                                         | The art itself: meshes under one light, drawn as squares of light on whole device pixels (WebGL2)                                  |
| `js/solids.js`                                          | Loads the art's objects, and the parts they move by, from `media/solids.bin`                                                       |
| `js/motion.js`                                          | How each object moves: the robot dog trots, the G1 plays recorded moves, the crossing's lamps flash                                |
| `js/startup.js`                                         | The startup: five seconds of the art on a first visit to the home address, which the script in the page's head lets play           |
| `js/resume.js`                                          | The résumé screen: the PDF's sections in its order, most of them copied from the screens that hold their words                     |
| `js/sumi.js`                                            | The page's frame loop, the scripts that load as their demo nears, and the dial that opens the hidden game                          |
| `js/sumi-clips.js`                                      | The drone reel, and the clips of one project each: the Go2's camera, the poker table and the planet                                |
| `js/sumi-track.js`                                      | FlowCount's tracker, running live on its project's page                                                                            |
| `js/sumi-xray.js`                                       | The Go2 you can drive, its skeleton drawn over it                                                                                  |
| `js/sumi-results.js`                                    | The ICMLA paper's results                                                                                                          |
| `js/sumi-search.js`                                     | The search toy: one room, three memories                                                                                           |
| `js/discs.js`                                           | The small disc browser on the desktop project's page                                                                               |
| `js/moves.js`                                           | The buttons under the G1, one for each of its moves                                                                                |
| `js/game.js`                                            | A hidden game, fetched only when someone finds it                                                                                  |
| `img/`                                                  | The About photograph, the hidden game's codec portrait, the link-preview card, the old project plates                              |
| `img/stills/`                                           | The art's stills, which `tools/make-stills.js` draws                                                                               |
| `media/`                                                | The drone reel's four clips and the three single ones, each with its poster, and the art's objects with the robot models' licenses |
| `papers/`                                               | The ICMLA 2026 paper, the accepted version with IEEE's notice                                                                      |
| `Hector_Lugo_Resume_Robotics.pdf`                       | The résumé to download, linked from the résumé screen                                                                              |
| `resume.html`                                           | Sends old links to the résumé screen                                                                                               |
| `Hector_Lugo_III_Resume.pdf/`                           | Sends links to the PDF's old name to the PDF                                                                                       |
| `404.html`                                              | Served by GitHub Pages at any missing path                                                                                         |
| `favicon.svg`, `favicon-32.png`, `apple-touch-icon.png` | The seal, as the tab and home-screen icon                                                                                          |
| `sitemap.xml`                                           | The one page, for search engines                                                                                                   |
| `_config.yml`                                           | Keeps `tools/` and this README out of the published site                                                                           |
| `.editorconfig`, `.prettierrc.json`, `.prettierignore`  | How the files are formatted: Prettier for the CSS and JS, the HTML by hand                                                         |
| `tools/`                                                | Scripts that make the images, the clips and the art's objects                                                                      |

## Run it locally

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. The art needs the server: a page opened straight from disk is not allowed to fetch its
objects.

## Tools

Each one says at the top how to run it.

- `make-solids.js` with `solids-shapes.js`: the art's objects, `media/solids.bin`. Each project's object and the seal are
  drawn as distance fields, in parts where `js/motion.js` moves them; the robots are made from their own 3D models.
- `robot-sources.py`: cuts those models into moving parts for `make-solids.js`: the Go2 and the G1 from MuJoCo Menagerie
  into `go2-home.json.gz` and `g1-home.json.gz`, and Pollen Robotics' Microduck into `microduck-home.json.gz`.
- `robot-moves.py`: the G1's kick, dance, flip and walk for `make-solids.js`, from CMU's motion capture database into
  `g1-moves.json.gz`.
- `make-night.py`: Raiden for the hidden game's codec portrait, `img/raiden-night.png`, cut from Yoji Shinkawa's ink.
- `make-plate.py`: the G1, RL in Isaac Lab and planet.txt project plates.
- `make-stills.js`: the stills in `img/stills/`, drawn by the art itself at rest, at a desktop's width and a phone's: the
  pictures beside Experience's entries and Research's papers, the labels in the disc browser, and the rest for browsers
  that cannot run the art and for the page without scripting. Run it again after a change to the art or to the boxes it
  draws in, and give the stills' sizes to their `width` and `height` in `index.html`.
- `make-media.sh`: the clips in `media/`, from the drone, poker, planet and VLM repositories.
- `make-about-photo.py`: the About photograph, in grayscale, from the original.
- `og-card.html`: the link-preview card, the menu's Go2 beside the headline. It becomes `img/og-card.png`.

## Deploy

GitHub Pages builds `main` with Jekyll, which copies the pages unchanged and leaves out `tools/` and this README
(`_config.yml`). After changing a file, bump the `?v=` where it is loaded, so that no browser keeps the old one:

- in `index.html` for the four stylesheets, `js/console.js`, `js/resume.js`, `js/sumi.js`, `js/console-scenes.js`,
  `js/console-art.js`, `js/startup.js` (the same number in its preload and its script), the images and the paper
- in `js/console-art.js` for `js/lattice.js` and `js/solids.js`, and in it and `js/solids.js`, the same number in both,
  for `media/solids.bin`; the head script of `index.html` preloads those three for the startup with the same numbers
- in `js/sumi.js` for the scripts in `LAZY_SCRIPTS` and for `js/game.js`
- in `js/game.js` for the codec portrait
