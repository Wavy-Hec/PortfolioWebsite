// The résumé screen, in the order of the PDF. Its words are the other screens' own, copied here,
// so an edit there is an edit here too.
(() => {
  'use strict';

  const page = document.querySelector('.resume-page');
  const index = document.querySelector('.resume-index');
  // the projects on the PDF, in its order
  const PROJECTS = ['drone', 'vlm', 'poker'];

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

  function projectOf(slug) {
    const save = document.querySelector(`section[data-route="work/${slug}"]`);
    const row = name =>
      [...save.querySelectorAll('.save-meta > div')].find(
        ({ firstElementChild }) => firstElementChild.textContent === name,
      );
    const title = make('h4', '', linkTo('#work/' + slug, copied(save.querySelector('.screen-h'))[0]));
    const head = make('div', 'entry-head', title);
    head.append(make('span', 'when', row('Year').lastElementChild.textContent));
    const tools = make('p', 'org', row('Built with').lastElementChild.textContent);
    const text = make('div', 'entry-text', head, tools);
    text.append(save.querySelector('.points').cloneNode(true));
    return make('li', 'entry', text);
  }

  function paperOf(entry) {
    const title = entry.querySelector('h3');
    const paper = entry.querySelector('.entry-links a');
    const link = linkTo(paper.getAttribute('href'), title.textContent);
    if (paper.rel) link.rel = paper.rel;
    const head = make('div', 'entry-head', make('h4', '', link));
    head.append(make('span', 'when', entry.querySelector('.venue').textContent));
    return make('li', 'entry', make('div', 'entry-text', head));
  }

  const all = selector => [...document.querySelectorAll(selector)];
  const PARTS = [
    ['Education', 'div', all('.schools .entry').map(entry => copyOf(entry))],
    ['Experience', 'ol', all('.jobs .entry').map(entry => copyOf(entry, 'li'))],
    ['Projects', 'ol', PROJECTS.map(projectOf)],
    ['Publications', 'ol', all('.lead, .papers .paper').map(paperOf)],
    ['Technical Skills', 'div', all('.skills').map(list => list.cloneNode(true))],
  ];

  const links = make('ul', '');
  for (const [name, tag, entries] of PARTS) {
    const id = 'resume-' + name.split(' ').pop().toLowerCase();
    const heading = make('h3', 'part-h', name);
    heading.id = id;
    const part = make('section', 'resume-part', heading, make(tag, 'entries', ...entries));
    part.setAttribute('aria-labelledby', id);
    page.append(part);
    links.append(make('li', '', linkTo('#' + id, name)));
  }
  // under the résumé's own section heads its entries are a level down
  for (const old of page.querySelectorAll('.entry h3')) {
    old.replaceWith(make('h4', '', ...copied(old)));
  }
  index.prepend(links);
})();
