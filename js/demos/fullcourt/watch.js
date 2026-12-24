// One season as it is watched: the games left in order, then each step of the playoffs.
import { clamp } from '../../math.js';
import data from './data.js';

const GAMES_S = 1.3;
const ROUND_S = 0.14;
// a look at the champion before the season is counted
const LOOK_S = 0.35;
// by how many of the steps below a team is still left in
const ENDS = [
  'missed the playoffs',
  'lost in the first round',
  'lost in the second round',
  'lost in the conference finals',
  'lost the Finals',
  'won the title',
];

// who is left: the eight of each conference, after each of its rounds, and the champion
const stepsOf = ({ east, west, champion }) => [
  [...east.seeds, ...west.seeds],
  ...east.rounds.map((teams, round) => [...teams, ...west.rounds[round]]),
  [champion],
];

export const endOf = (season, team) =>
  ENDS[stepsOf(season).filter(teams => teams.includes(team)).length];

// column: each team's place in the chart. Returns a function that plays on for dt seconds.
export function watchSeason(season, column) {
  // this season's, which the next call of play() overwrites
  const homeWon = season.homeWon.slice();
  const totals = [];
  data.wins.forEach((wins, team) => (totals[column[team]] = wins));
  const steps = stepsOf(season);
  let played = 0;
  let time = 0;

  return dt => {
    time += dt;
    const upTo = Math.round(clamp(time / GAMES_S) * data.toPlay.length);
    for (; played < upTo; played++) {
      const [home, away] = data.toPlay[played];
      totals[column[homeWon[played] ? home : away]]++;
    }
    const step = clamp(Math.floor((time - GAMES_S) / ROUND_S) + 1, 0, steps.length);
    const isOver = time >= GAMES_S + steps.length * ROUND_S + LOOK_S;
    // everybody until the playoffs, and when it is over all who were in them
    const left = isOver ? steps[0] : step ? steps[step - 1] : data.abbr.keys();
    return {
      totals,
      lit: new Set(Array.from(left, team => column[team])),
      champion: step === steps.length ? column[season.champion] : -1,
      inPlayoffs: step > 0 && !isOver,
      isOver,
    };
  };
}
