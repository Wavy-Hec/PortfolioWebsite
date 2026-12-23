// The résumé screen, in the order of the PDF. Its Projects are on the page already, in the PDF's
// words; the other parts are copied from the screens that hold them, so an edit there is an edit
// here too.
(() => {
  'use strict';

  const page = document.querySelector('.resume-page');
  const index = document.querySelector('.resume-index');

  function make(tag, className, ...content) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    el.append(...content);
    return el;
  }

  const copied = el => [...el.cloneNode(true).childNodes];

  // a copy keeps an entry's words, dates and bullets, and leaves its art and its buttons behind
  function copyOf(entry, tag = 'div') {
    const text = entry.querySelector('.entry-text').cloneNode(true);
    text.querySelector('.entry-links')?.remove();
    return make(tag, 'entry', text);
  }

  function linkTo(href, words) {
    const link = make('a', 'ctl', words);
    link.href = href;
    return link;
  }

  function paperOf(entry) {
    const title = entry.querySelector('h3');
    const paper = entry.querySelector('.entry-links a');
    const link = linkTo(paper.getAttribute('href'), title.textContent);
    if (paper.rel) link.rel = paper.rel;
    const name = make('h4', '', link);
    const { code } = entry.dataset;
    if (code) {
      const also = linkTo(code, 'Code');
      also.rel = 'noopener';
      also.append(make('span', 'sr-only', ': ' + title.textContent));
      name.append(' ', make('span', 'also', also));
    }
    const head = make('div', 'entry-head', name);
    head.append(make('span', 'when', entry.querySelector('.venue').textContent));
    return make('li', 'entry', make('div', 'entry-text', head));
  }

  const all = selector => [...document.querySelectorAll(selector)];
  const projects = page.querySelector('.resume-part');
  const PARTS = [
    ['Education', 'div', all('.schools .entry').map(entry => copyOf(entry))],
    ['Experience', 'ol', all('.jobs .entry').map(entry => copyOf(entry, 'li'))],
    ['Projects'],
    ['Publications', 'ol', all('.lead, .papers .paper').map(paperOf)],
    ['Technical Skills', 'div', all('.skills').map(list => list.cloneNode(true))],
  ];

  const links = make('ul', '');
  for (const [name, tag, entries] of PARTS) {
    const id = 'resume-' + name.split(' ').pop().toLowerCase();
    links.append(make('li', '', linkTo('#' + id, name)));
    if (!entries) {
      page.append(projects);
      continue;
    }
    const heading = make('h3', 'part-h', name);
    heading.id = id;
    const part = make('section', 'resume-part', heading, make(tag, 'entries', ...entries));
    part.setAttribute('aria-labelledby', id);
    page.append(part);
  }
  // under the résumé's own section heads its entries are a level down
  for (const old of page.querySelectorAll('.entry h3')) {
    old.replaceWith(make('h4', '', ...copied(old)));
  }
  index.prepend(links);
})();
