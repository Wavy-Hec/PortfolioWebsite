// The résumé screen, in the order of the PDF. Its Projects are in index.html, in the PDF's words.
// The other parts are copied from the screens that hold them, so an edit there is an edit here too.
import { make } from './dom.js';

const all = selector => [...document.querySelectorAll(selector)];

const copiesOf = (selector, tag) =>
  all(selector).map(entry => {
    const text = entry.querySelector('.entry-text').cloneNode(true);
    text.querySelector('.entry-links')?.remove();
    // under the résumé's own headings, those of its entries are a level down
    const heading = text.querySelector('h3');
    heading.replaceWith(make('h4', {}, ...heading.childNodes));
    return make(tag, { className: 'entry' }, text);
  });

const linkTo = (href, ...content) =>
  make('a', { className: 'control', href, rel: 'noopener' }, ...content);

function paperOf(entry) {
  const title = entry.querySelector('h3').textContent;
  const venue = entry.querySelector('.venue').textContent;
  const paper = entry.querySelector('.entry-links a').getAttribute('href');
  const heading = make('h4', {}, linkTo(paper, title));
  const { code } = entry.dataset;
  if (code) {
    const link = linkTo(code, 'Code', make('span', { className: 'sr-only' }, ': ' + title));
    heading.append(' ', make('span', { className: 'also' }, link));
  }
  const when = make('span', { className: 'when' }, venue);
  const head = make('div', { className: 'entry-head' }, heading, when);
  return make('li', { className: 'entry' }, make('div', { className: 'entry-text' }, head));
}

function partOf(name, tag, entries) {
  const id = 'resume-' + name.split(' ').pop().toLowerCase();
  const heading = make('h3', { className: 'part-title', id }, name);
  const list = make(tag, { className: 'entries' }, ...entries);
  const part = make('section', { className: 'resume-part' }, heading, list);
  part.setAttribute('aria-labelledby', id);
  return part;
}

const projects = document.querySelector('.resume-part');
projects.before(
  partOf('Education', 'div', copiesOf('.schools .entry', 'div')),
  partOf('Experience', 'ol', copiesOf('.jobs .entry', 'li')),
);
projects.after(
  partOf('Publications', 'ol', all('.lead, .papers .paper').map(paperOf)),
  partOf('Technical Skills', 'div', [document.querySelector('.skills').cloneNode(true)]),
);

const index = all('.resume-part .part-title').map(({ id, textContent }) =>
  make('li', {}, make('a', { className: 'control', href: '#' + id }, textContent)),
);
document.querySelector('.resume-index').prepend(make('ul', {}, ...index));
