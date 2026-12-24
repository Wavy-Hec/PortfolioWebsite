// Pictures of the art, for where it cannot run (html.stills, css/stills.css).
import { currentRoute, on, POOLED, selected } from '../screens.js';

const listPool = document.querySelector('[data-route="work"] .stage');
const chosenStill = new Image();

function showChosen() {
  const slug = selected();
  if (currentRoute() !== 'work' || !POOLED.matches || !slug) return;
  const { srcset } = document.querySelector(`[data-route="work/${slug}"] .project-art source`);
  if (chosenStill.getAttribute('srcset') === srcset) return;
  listPool.classList.remove('bare');
  chosenStill.srcset = srcset;
}

// browsers do not look ahead for lazy pictures through the fade at the scroller's edges
function loadScreen() {
  const screen = document.querySelector(`section.screen[data-route="${currentRoute()}"]`);
  for (const still of screen.querySelectorAll('.still')) {
    if (still.getClientRects().length) still.loading = 'eager';
  }
  showChosen();
}

export function showStills() {
  document.documentElement.classList.add('stills');
  chosenStill.className = 'still';
  chosenStill.alt = '';
  chosenStill.decoding = 'async';
  listPool.append(chosenStill);
  loadScreen();
  on('enter', /^/, loadScreen);
  on('select', 'work', showChosen);
  POOLED.addEventListener('change', loadScreen);
}

// a picture that does not load leaves no empty box
document.addEventListener(
  'error',
  ({ target }) => {
    if (target.matches('.still')) {
      target.closest('.pool, .stage, .project-art')?.classList.add('bare');
    }
  },
  true,
);
