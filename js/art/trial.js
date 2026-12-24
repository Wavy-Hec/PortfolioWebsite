// Times the first frames of a drawing. If the middle gap between them is over the budget, an event on
// window says that the machine is too slow: 'framesslow' is about all the art, and ends it.
export const median = gaps => gaps.sort((a, b) => a - b)[gaps.length >> 1];

export function createTrial(enough, budgetMs, event = 'framesslow') {
  const gaps = [];
  let last = 0;
  const trial = {
    running: true,
    time(now) {
      if (!trial.running) return;
      if (last) gaps.push(now - last);
      last = now;
      if (!enough(gaps)) return;
      trial.running = false;
      if (median(gaps) > budgetMs) dispatchEvent(new Event(event));
    },
    // the next gap does not count, because the frames stop for some other reason
    skip() {
      last = 0;
    },
  };
  return trial;
}
