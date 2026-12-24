const RESIZE_MS = 150;

export function make(tag, properties, ...content) {
  const el = Object.assign(document.createElement(tag), properties);
  el.append(...content);
  return el;
}

export function middleOf(el) {
  const { left, top, width, height } = el.getBoundingClientRect();
  return { x: left + width / 2, y: top + height / 2 };
}

// Has a figure laid out again when its size changes, which a web font can do as well as the window: at
// once when it comes out of hiding, where it has no size, and otherwise when the change is over
export function onResize(el, layOut) {
  const sizeNow = () => el.clientWidth && `${el.clientWidth} x ${el.clientHeight}`;
  let size = sizeNow();
  let timer = 0;
  const answer = () => {
    layOut();
    size = sizeNow();
  };
  new ResizeObserver(() => {
    clearTimeout(timer);
    if (!sizeNow()) size = 0;
    else if (!size) answer();
    else if (sizeNow() !== size) timer = setTimeout(answer, RESIZE_MS);
  }).observe(el);
}
