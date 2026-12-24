export function make(tag, properties, ...content) {
  const el = Object.assign(document.createElement(tag), properties);
  el.append(...content);
  return el;
}

export function middleOf(el) {
  const { left, top, width, height } = el.getBoundingClientRect();
  return { x: left + width / 2, y: top + height / 2 };
}
