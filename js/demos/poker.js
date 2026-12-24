// The poker table: a clip of it, until the visitor sits down and the game itself takes its place. It
// is Poker RL's own page, from poker/, and its bots run in the browser.
import { make } from '../dom.js';
import { back } from '../screens.js';

const figure = document.querySelector('.table');
const felt = figure.querySelector('.felt');
const deal = figure.querySelector('.deal');

deal.hidden = false;
deal.addEventListener('click', () => {
  const game = make('iframe', { src: 'poker/', title: 'Poker RL, a hand against the bots' });
  // the game has the keys now, and Esc is still the site's
  game.addEventListener('load', () => {
    game.contentWindow.addEventListener('keydown', event => {
      if (event.key === 'Escape') back();
    });
  });
  figure.classList.add('seated');
  felt.replaceChildren(game);
  figure.scrollIntoView();
  game.focus({ preventScroll: true });
});
