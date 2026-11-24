# Hector Lugo III: portfolio

Live: [wavy-hec.github.io/PortfolioWebsite](https://wavy-hec.github.io/PortfolioWebsite/)

The site of Hector Lugo III, M.S. Computer Science student at UTRGV (expected December 2026), who works on reinforcement
learning and vision systems for robots. Plain HTML, CSS and JavaScript: no build step, no framework, no runtime
dependencies.

## Files

| Path                                                    | What it is                                                                                                                       |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `index.html`                                            | The page: the fold, Work, Experience, Research, About and the footer                                                             |
| `css/sumi.css`                                          | The one stylesheet                                                                                                               |
| `js/sumi.js`                                            | The page's frame loop, the scripts that load as their section nears, the footer's secret                                         |
| `js/sumi-fold.js`                                       | The fold's moon, and the height of the fold when the page stacks                                                                 |
| `js/sumi-fighter.js`                                    | The fold's fighter: the lattice of squares he is drawn in, his light, and the stage (the kicks, the board, the bow, pause)       |
| `js/fighter-hector.js`                                  | Hector himself: his body and materials, his stance and bow, and his three kicks as frame tables                                  |
| `js/sumi-clips.js`                                      | The drone reel and the poker clip                                                                                                |
| `js/sumi-track.js`                                      | FlowCount's tracker, running live on its plate                                                                                   |
| `js/sumi-xray.js`                                       | The Go2 sketch you can drive                                                                                                     |
| `js/sumi-results.js`                                    | The ICMLA paper's results                                                                                                        |
| `js/sumi-search.js`                                     | The search toy: one room, three memories                                                                                         |
| `js/sumi-ridge.js`                                      | The mountains before the footer, and the same range without its summit on the 404                                                |
| `js/game.js`                                            | A hidden game, fetched only when someone finds it                                                                                |
| `img/`                                                  | Raiden for the hidden game's codec portrait, the project plates, the About photograph, the résumé page and the link-preview card |
| `media/`                                                | The drone reel's four clips and the poker clip, each with its poster                                                             |
| `papers/`                                               | The ICMLA 2026 paper, the accepted version with IEEE's notice                                                                    |
| `resume.html`                                           | The résumé as an image with its links laid over it                                                                               |
| `Hector_Lugo_III_Resume.pdf`                            | The résumé, linked from `resume.html`                                                                                            |
| `404.html`                                              | Served by GitHub Pages at any missing path                                                                                       |
| `favicon.svg`, `favicon-32.png`, `apple-touch-icon.png` | The seal, as the tab and home-screen icon                                                                                        |
| `sitemap.xml`                                           | The one page, for search engines                                                                                                 |
| `_config.yml`                                           | Keeps `tools/` and this README out of the published site                                                                         |
| `.editorconfig`, `.prettierrc.json`, `.prettierignore`  | How the files are formatted: Prettier for the CSS and JS, the HTML by hand                                                       |
| `tools/`                                                | Scripts that make the images, the clips and the fold's still for visitors without script                                         |

## Run it locally

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. The page also works opened straight from disk.

## Tools

Each one says at the top how to run it.

- `make-night.py`: Raiden for the hidden game's codec portrait, `img/raiden-night.png`, cut from Yoji Shinkawa's ink.
- `make-type-still.html`: the fold's still for visitors without script, Hector's jumping back kick set in type by the
  fighter's own scripts, 60 rows tall for wide screens and 32 for phones.
- `make-plate.py`: the G1, RL in Isaac Lab and planet.txt project plates.
- `make-media.sh`: the clips in `media/`, from the drone and poker repositories.
- `make-about-photo.py`: the About photograph, in grayscale, from the original.
- `build-resume-view.py`: `resume.html`'s two images and its links, from the PDF.
- `og-card.html`: the link-preview card, a still of the fold: his jumping back kick at full extension.

## Deploy

GitHub Pages builds `main` with Jekyll, which copies the pages unchanged and leaves out `tools/` and this README
(`_config.yml`). After changing a file, add or bump the `?v=` where it is loaded: in `index.html` for the stylesheet,
`js/sumi.js`, `js/sumi-fold.js`, `js/sumi-fighter.js`, `js/fighter-hector.js`, the images and the paper; in
`resume.html` for its two images; in `js/sumi.js` for the scripts in `LAZY_SCRIPTS` and for `js/game.js`; in
`js/game.js` for the codec portrait; in `404.html` for `js/sumi-ridge.js`, which it shares with the front page.
