// Play the season: the games left on December 24 are played here, as Fullcourt's morning job plays
// them. One button plays a season, which is watched, and the other plays all 20,000.
import { announce } from '../announce.js';
import { atOnce } from '../art/pause.js';
import { make, onResize } from '../dom.js';
import { motionSetting, offFrame, onFrame } from '../frames.js';
import { clamp } from '../math.js';
import { createChart } from './fullcourt/chart.js';
import data from './fullcourt/data.js';
import { createSeason } from './fullcourt/season.js';
import { endOf, watchSeason } from './fullcourt/watch.js';

const MOST = 20000;
// seasons a second when they start to pour in, and how soon that doubles
const FIRST_RATE = 4;
const DOUBLE_S = 0.3;
// the simulator's share of a frame, and of a turn when nothing moves
const SIM_MS = 6;
const TURN_MS = 12;

const teams = data.abbr.length;
// the columns run from the forecast's favorite down
const order = data.forecast.map((_, t) => t).sort((a, b) => data.forecast[b] - data.forecast[a]);
const column = order.reduce((columns, team, i) => ((columns[team] = i), columns), []);
const forecast = order.map(team => data.forecast[team]);

const root = document.querySelector('.fc');
const chartBox = root.querySelector('.fc-chart');
const count = root.querySelector('.fc-count');
const line = root.querySelector('.fc-line');
const playOne = root.querySelector('.fc-one');
const playAll = root.querySelector('.fc-all');
const labels = order.map(team => make('span', { textContent: data.abbr[team] }));
root.querySelector('.fc-teams').append(...labels);

const chart = createChart(chartBox.querySelector('canvas'), teams);
const play = createSeason(data);

const titles = new Int32Array(teams);
let seasons = 0;
// the column the sentence is about, once there is a champion or a team is picked
let selected = -1;
// the season on the chart, which stands there until seasons pour in
let shown = null;
let isWatching = false;
let pouring = null;
// with motion off, the next turn of all 20,000
let turnTimer = 0;

const isPouring = () => Boolean(pouring || turnTimer);
const nameOf = team => data.names[team].replace(/^t/, 'T');
const number = n => n.toLocaleString('en-US');
const percent = share =>
  share > 0 && share < 0.0005 ? 'under 0.1%' : (100 * share).toFixed(1) + '%';

function seasonLine({ season }, team) {
  const { champion, finalWins, east, west } = season;
  const won = `${nameOf(team)} won ${finalWins[team]} games`;
  if (team !== champion) return `${won} and ${endOf(season, team)}.`;
  const other = champion === east.champion ? west.champion : east.champion;
  return `${won}, then beat ${data.names[other]} in the Finals.`;
}

function sentence() {
  // the favorite's, until a team is picked
  const i = Math.max(selected, 0);
  const team = order[i];
  if (shown) return seasonLine(shown, team);
  const chance = percent(forecast[i]);
  if (seasons) {
    const won = `${number(titles[i])} of ${number(seasons)} titles, ${percent(titles[i] / seasons)}`;
    return `${nameOf(team)}: ${won}. The forecast said ${chance}.`;
  }
  return selected < 0
    ? `${nameOf(team)} is the favorite, at ${chance}. Pick a column to see another team.`
    : `${nameOf(team)}: champion in ${chance} of the forecast’s 20,000 seasons.`;
}

function write(view, text = sentence()) {
  const isFull = seasons === MOST;
  root.dataset.view = view;
  count.textContent = seasons ? `${number(seasons)} season${seasons > 1 ? 's' : ''}` : '';
  line.textContent = text;
  playOne.hidden = isFull;
  playAll.textContent = isFull ? 'Start over' : isPouring() ? 'Stop' : 'Play all 20,000';
  chartBox.setAttribute('aria-valuenow', Math.max(selected, 0) + 1);
  chartBox.setAttribute('aria-valuetext', text);
  root.querySelector('.fc-teams .on')?.classList.remove('on');
  labels[selected]?.classList.add('on');
}

// draws the season on the chart dt seconds later, and says whether it is over
function showSeason(dt) {
  const { totals, lit, champion, inPlayoffs, isOver } = shown.advance(dt);
  chart.wins(totals, lit, isWatching ? champion : selected);
  if (!isWatching) write('wins');
  else if (inPlayoffs) write('playoffs', 'The play-in and the playoffs.');
  else write('wins', `Playing the ${data.toPlay.length} games left.`);
  return isOver;
}

function show() {
  if (shown) {
    showSeason(0);
  } else if (seasons) {
    chart.titles(
      titles,
      forecast.map(share => share * seasons),
      selected,
    );
    write('titles');
  } else {
    chart.forecast(forecast, selected);
    write('rest');
  }
}

function add(season) {
  titles[column[season.champion]]++;
  seasons++;
}

// everything comes to rest where it is, a watched season at its end
function halt() {
  offFrame(frame);
  clearTimeout(turnTimer);
  turnTimer = 0;
  pouring = null;
  if (isWatching) {
    isWatching = false;
    add(shown.season);
    selected = column[shown.season.champion];
    shown.advance(Infinity);
  }
  show();
}

function finish() {
  halt();
  announce(sentence());
}

function pour(dt) {
  pouring.time += dt;
  pouring.due += FIRST_RATE * 2 ** (pouring.time / DOUBLE_S) * dt;
  const until = performance.now() + SIM_MS;
  while (pouring.due >= 1 && seasons < MOST && performance.now() < until) {
    add(play());
    pouring.due--;
  }
  // what did not fit in this frame is not owed to the next
  pouring.due = Math.min(pouring.due, 1);
  show();
}

function frame(dt) {
  if (pouring) pour(dt);
  if (pouring ? seasons === MOST : showSeason(dt)) finish();
}

function watch() {
  halt();
  const season = play();
  shown = { season, advance: watchSeason(season, column) };
  isWatching = true;
  if (atOnce()) finish();
  else onFrame(frame, { rate: 'display' });
}

// with motion off all are played in turns, and drawn at once
function playUnseen() {
  const until = performance.now() + TURN_MS;
  while (seasons < MOST && performance.now() < until) add(play());
  if (seasons === MOST) finish();
  else turnTimer = setTimeout(playUnseen);
}

function pourIn() {
  halt();
  shown = null;
  if (atOnce()) {
    show();
    playUnseen();
    write('titles', 'Playing 20,000 seasons.');
  } else {
    pouring = { time: 0, due: 0 };
    onFrame(frame, { rate: 'display' });
  }
}

function startOver() {
  titles.fill(0);
  seasons = 0;
  selected = -1;
  shown = null;
  show();
}

function select(index) {
  if (isWatching) halt();
  selected = clamp(index, 0, teams - 1);
  show();
}

playOne.addEventListener('click', watch);
playAll.addEventListener('click', () => {
  if (seasons === MOST) startOver();
  else if (isPouring()) finish();
  else pourIn();
});

const pickAt = event =>
  select(chart.columnAt(event.clientX - chartBox.getBoundingClientRect().left));
chartBox.addEventListener('pointerdown', pickAt);
chartBox.addEventListener('pointermove', event => {
  if (event.buttons) pickAt(event);
});
root.addEventListener('keydown', event => {
  const goal = {
    ArrowLeft: selected - 1,
    ArrowRight: selected + 1,
    Home: 0,
    End: teams - 1,
  }[event.key];
  if (goal === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  select(goal);
});

function layOut() {
  if (!chartBox.clientWidth) return;
  chart.layOut(labels);
  show();
}

root.querySelector('.fc-table').classList.add('sr-only');
root.classList.add('ready');
layOut();
onResize(chartBox, layOut);
new IntersectionObserver(entries => {
  if (!entries.at(-1).isIntersecting) halt();
}).observe(root);
document.addEventListener('stillchange', () => atOnce() && halt());
motionSetting.addEventListener('change', halt);
