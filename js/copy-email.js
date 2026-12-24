import { announce } from './announce.js';

const ANSWER_MS = 2000;

const button = document.querySelector('.band-copy');
const address = document.querySelector('.email-address').textContent;
let timer = 0;

function answer(state, sentence) {
  button.classList.remove('copied', 'refused');
  button.classList.add(state);
  announce(sentence);
  clearTimeout(timer);
  timer = setTimeout(() => {
    button.classList.remove(state);
    announce('');
  }, ANSWER_MS);
}

button.hidden = !navigator.clipboard;
button.addEventListener('click', () =>
  navigator.clipboard.writeText(address).then(
    () => answer('copied', 'The address is copied.'),
    () => answer('refused', 'The address could not be copied.'),
  ),
);
