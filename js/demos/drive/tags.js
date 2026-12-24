// The hardware tags round the sketch. One that is pointed at, focused or pressed glows, and so does
// the part it names.

// where each stands, in meters from the middle of the trunk: to the left of the start of its leader
// line, or to the right
const PLACES = [
  { left: true, at: [-0.4, -0.19] },
  { left: false, at: [0.1, -0.19] },
  { left: true, at: [-0.42, 0.43] },
  { left: true, at: [0.31, 0.43] },
];
const buttons = document.querySelectorAll('.drive .tag');
export const tags = PLACES.map((place, k) => ({ ...place, el: buttons[k], glow: 0 }));

const goalOf = tag => (tag.pinned || tag.hovered || tag.focused ? 1 : 0);
export const glowsSettled = () => tags.every(tag => tag.glow === goalOf(tag));

export function easeGlows(dt) {
  for (const tag of tags) {
    const goal = goalOf(tag);
    tag.glow += (goal - tag.glow) * (1 - Math.exp(-9 * dt));
    if (Math.abs(goal - tag.glow) < 0.01) tag.glow = goal;
  }
}

export function listenToTags({ onFocus, onChange }) {
  const hovers = matchMedia('(hover: hover) and (pointer: fine)').matches;
  for (const tag of tags) {
    const { el } = tag;
    const set = (key, on) => {
      tag[key] = on;
      onChange();
    };
    if (hovers) {
      el.addEventListener('pointerenter', () => set('hovered', true));
      el.addEventListener('pointerleave', () => set('hovered', false));
    }
    el.addEventListener('focus', () => {
      onFocus();
      set('focused', el.matches(':focus-visible'));
    });
    el.addEventListener('blur', () => set('focused', false));
    el.addEventListener('click', () => {
      el.setAttribute('aria-pressed', !tag.pinned);
      set('pinned', !tag.pinned);
    });
  }
}
