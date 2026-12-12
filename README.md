# Hector Lugo III: portfolio

Live: [wavy-hec.github.io/PortfolioWebsite](https://wavy-hec.github.io/PortfolioWebsite/)

The site of Hector Lugo III, M.S. Computer Science student at UTRGV (expected December 2026), who works on reinforcement
learning and vision systems for robots. Plain HTML, CSS and JavaScript: no build step, no framework, no runtime
dependencies.

## Files

| Path                                                    | What it is                                                                                                               |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `index.html`                                            | The page: the menu and a screen each for Work, every project, Experience, Research and About                             |
| `css/console.css`                                       | The console's look: the field between its two bands, the type, and each screen's layout from a phone to a wide desktop   |
| `css/demos.css`                                         | Beside the look: FlowCount's plate, the poker clip, the summit, the hidden game's alert, the figures without scripting   |
| `css/stills.css`                                        | The art's stills in their boxes, where the art cannot run and without scripting                                          |
| `js/console.js`                                         | The screens and their addresses in the hash, and the keys, pointer and touch that move through them                      |
| `js/console-scenes.js`                                  | What the art shows on each screen: the Go2 in the menu, a save for each project, an opened save                          |
| `js/console-art.js`                                     | The art's stage: one canvas behind the screens, its clock, the band's Pause, and the stills where the art cannot run     |
| `js/lattice.js`                                         | The art itself: meshes under one light, drawn as squares of light on whole device pixels (WebGL2)                        |
| `js/solids.js`                                          | Loads the art's objects from `media/solids.bin`                                                                          |
| `js/startup.js`                                         | The startup: five seconds of the art on a first visit to the home address, which the script in the page's head lets play |
| `js/sumi.js`                                            | The page's frame loop, the scripts that load as their demo nears, and the dial that opens the hidden game                |
| `js/sumi-clips.js`                                      | The drone reel and the poker clip                                                                                        |
| `js/sumi-track.js`                                      | FlowCount's tracker, running live in its save                                                                            |
| `js/sumi-xray.js`                                       | The Go2 sketch you can drive                                                                                             |
| `js/sumi-results.js`                                    | The ICMLA paper's results                                                                                                |
| `js/sumi-search.js`                                     | The search toy: one room, three memories                                                                                 |
| `js/sumi-ridge.js`                                      | The summit at the foot of About, and the same range without it on the 404                                                |
| `js/game.js`                                            | A hidden game, fetched only when someone finds it                                                                        |
| `img/`                                                  | The About photograph, the résumé page, the hidden game's codec portrait, the link-preview card, the old project plates   |
| `img/stills/`                                           | The art's stills, which `tools/make-stills.js` draws                                                                     |
| `media/`                                                | The drone reel's four clips and the poker clip, each with its poster, and the art's objects with the Go2 model's license |
| `papers/`                                               | The ICMLA 2026 paper, the accepted version with IEEE's notice                                                            |
| `resume.html`                                           | The résumé as an image with its links laid over it                                                                       |
| `Hector_Lugo_III_Resume.pdf`                            | The résumé, linked from `resume.html`                                                                                    |
| `404.html`                                              | Served by GitHub Pages at any missing path                                                                               |
| `favicon.svg`, `favicon-32.png`, `apple-touch-icon.png` | The seal, as the tab and home-screen icon                                                                                |
| `sitemap.xml`                                           | The one page, for search engines                                                                                         |
| `_config.yml`                                           | Keeps `tools/` and this README out of the published site                                                                 |
| `.editorconfig`, `.prettierrc.json`, `.prettierignore`  | How the files are formatted: Prettier for the CSS and JS, the HTML by hand                                               |
| `tools/`                                                | Scripts that make the images, the clips and the art's objects                                                            |

## Run it locally

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. The art needs the server: a page opened straight from disk is not allowed to fetch its
objects.

## Tools

Each one says at the top how to run it.

- `make-solids.js` with `solids-shapes.js`: the art's objects, `media/solids.bin`. Each project's object and the seal are
  drawn as distance fields; the Go2 comes from MuJoCo Menagerie's model in `go2-home.json.gz`.
- `make-night.py`: Raiden for the hidden game's codec portrait, `img/raiden-night.png`, cut from Yoji Shinkawa's ink.
- `make-plate.py`: the G1, RL in Isaac Lab and planet.txt project plates.
- `make-stills.js`: the stills in `img/stills/`, drawn by the art itself at rest, at a desktop's width and a phone's,
  for browsers that cannot run it and for the page without scripting. Run it again after a change to the art or to the
  boxes it draws in, and give the stills' sizes to their `width` and `height` in `index.html`.
- `make-media.sh`: the clips in `media/`, from the drone and poker repositories.
- `make-about-photo.py`: the About photograph, in grayscale, from the original.
- `build-resume-view.py`: `resume.html`'s two images and its links, from the PDF.
- `og-card.html`: made the link-preview card from the earlier page's fold. It does not run on the console page.

## Deploy

GitHub Pages builds `main` with Jekyll, which copies the pages unchanged and leaves out `tools/` and this README
(`_config.yml`). After changing a file, add or bump the `?v=` where it is loaded: in `index.html` for the three
stylesheets, `js/console.js`, `js/sumi.js`, `js/console-scenes.js`, `js/console-art.js`, `js/startup.js` (the same
number in its preload and its script), the images and the paper; in `js/console-art.js` for `js/lattice.js` and
`js/solids.js`; in `js/console-art.js` and `js/solids.js`, the same number in both, for `media/solids.bin`; in the
head script of `index.html`, which preloads those three for the startup, the same numbers again; in `resume.html`
for its two images; in `js/sumi.js` for the scripts in `LAZY_SCRIPTS` and for `js/game.js`; in `js/game.js` for the
codec portrait; in `404.html` for `js/sumi-ridge.js`, which it shares with the front page.
