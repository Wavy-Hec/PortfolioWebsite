const KEY = 'mgs-best'; // { op1, op2, op3, total } in seconds

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {}; // the browser blocks storage
  }
}

export const bestTime = name => load()[name];

export function saveIfBest(name, seconds) {
  const times = load();
  if (times[name] <= seconds) return false;
  times[name] = Math.round(seconds * 100) / 100;
  try {
    localStorage.setItem(KEY, JSON.stringify(times));
  } catch {}
  return true;
}
