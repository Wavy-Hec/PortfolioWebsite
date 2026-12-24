// Fullcourt's season simulator (nbamodel/sim.py, with the rules as plain as in tests/reference_sim.py):
// the games left, the play-in and the playoffs, with the NBA's tie-breaks. One call plays one season.

// an Elo rating point as a natural log of the odds
const SLOPE = Math.LN10 / 400;
// the higher seed, by its place in this list, hosts games 1, 2, 5 and 7 of a series
const HOST_GAMES = [1, 2, 5, 7];
// seeds 1 to 8, each next to its opponent in the first round
const BRACKET = [0, 7, 3, 4, 2, 5, 1, 6];

const pct = (won, lost) => (won + lost ? won / (won + lost) : 0.5);

export function createSeason(data, random = Math.random) {
  const count = data.abbr.length;
  const { conf, div, toPlay, hca, postseasonMult, simK } = data;
  const rating = new Float64Array(count);
  const wins = new Int32Array(count);
  const losses = new Int32Array(count);
  const confWins = new Int32Array(count);
  const confLosses = new Int32Array(count);
  const divWins = new Int32Array(count);
  const divLosses = new Int32Array(count);
  // h2h[a * count + b]: games a has won against b
  const h2h = new Int32Array(count * count);
  const h2hStart = Int32Array.from(data.headToHead.flat());
  // one random number for each team, which settles a tie that nothing else does
  const coin = new Float64Array(count);
  // whether the home team won each of the games left
  const homeWon = new Uint8Array(toPlay.length);
  const members = [0, 1].map(c => conf.flatMap((x, team) => (x === c ? [team] : [])));

  // gap: how many rating points better the home team is tonight
  function game(home, away, gap) {
    const p = 1 / (1 + Math.exp(-SLOPE * gap));
    const won = random() < p;
    const shift = simK * ((won ? 1 : 0) - p);
    rating[home] += shift;
    rating[away] -= shift;
    return won;
  }

  const overall = t => pct(wins[t], losses[t]);
  const inConf = t => pct(confWins[t], confLosses[t]);
  const inDiv = t => pct(divWins[t], divLosses[t]);

  // the teams in groups of equal value, the best group first
  function levels(teams, value) {
    const groups = new Map();
    for (const t of teams) {
      const v = Math.round(value(t) * 1e9);
      if (!groups.has(v)) groups.set(v, []);
      groups.get(v).push(t);
    }
    return [...groups].sort((a, b) => b[0] - a[0]).map(([, group]) => group);
  }

  function tieSteps(tied, winners) {
    const wonDivision = t => (winners.has(t) ? 1 : 0);
    if (tied.length === 2) {
      const [x, y] = tied;
      return [
        t => h2h[t * count + (t === x ? y : x)],
        wonDivision,
        t => (div[x] === div[y] ? inDiv(t) : 0),
        inConf,
        t => coin[t],
      ];
    }
    const oneDivision = new Set(tied.map(t => div[t])).size === 1;
    const amongThem = t => {
      let won = 0;
      let lost = 0;
      for (const other of tied) {
        won += h2h[t * count + other];
        lost += h2h[other * count + t];
      }
      return pct(won, lost);
    };
    return [wonDivision, amongThem, t => (oneDivision ? inDiv(t) : 0), inConf, t => coin[t]];
  }

  // a step that splits the tie starts the steps over for each part
  function breakTie(tied, winners) {
    if (tied.length === 1) return tied;
    for (const step of tieSteps(tied, winners)) {
      const groups = levels(tied, step);
      if (groups.length > 1) return groups.flatMap(group => breakTie(group, winners));
    }
    return tied;
  }

  // a conference's teams from first to last
  function standings(teams) {
    const winners = new Set();
    for (const d of new Set(teams.map(t => div[t]))) {
      const rivals = teams.filter(t => div[t] === d);
      winners.add(breakTie(levels(rivals, overall)[0], new Set())[0]);
    }
    return levels(teams, overall).flatMap(level => breakTie(level, winners));
  }

  const postGame = (host, visitor) =>
    game(host, visitor, (rating[host] - rating[visitor] + hca) * postseasonMult);

  function series(high, low) {
    let highWins = 0;
    let lowWins = 0;
    for (let g = 1; highWins < 4 && lowWins < 4; g++) {
      const highWon = HOST_GAMES.includes(g) ? postGame(high, low) : !postGame(low, high);
      if (highWon) highWins++;
      else lowWins++;
    }
    return highWins === 4 ? high : low;
  }

  function conference(c) {
    const table = standings(members[c]);
    const [seventh, loser] = postGame(table[6], table[7])
      ? [table[6], table[7]]
      : [table[7], table[6]];
    const ninth = postGame(table[8], table[9]) ? table[8] : table[9];
    const eighth = postGame(loser, ninth) ? loser : ninth;
    const seeds = [...table.slice(0, 6), seventh, eighth];
    // places in seeds: the lower number is the higher seed
    let alive = BRACKET;
    const rounds = [];
    while (alive.length > 1) {
      const next = [];
      for (let k = 0; k < alive.length; k += 2) {
        const high = Math.min(alive[k], alive[k + 1]);
        const low = Math.max(alive[k], alive[k + 1]);
        next.push(series(seeds[high], seeds[low]) === seeds[high] ? high : low);
      }
      alive = next;
      rounds.push(alive.map(place => seeds[place]));
    }
    return { seeds, rounds, champion: seeds[alive[0]] };
  }

  function regularSeason() {
    for (let g = 0; g < toPlay.length; g++) {
      // edge: rating points the injuries of the day give the home team
      const [home, away, neutral, edge] = toPlay[g];
      const won = game(home, away, rating[home] + edge - rating[away] + (neutral ? 0 : hca));
      homeWon[g] = won;
      const w = won ? home : away;
      const l = won ? away : home;
      wins[w]++;
      losses[l]++;
      if (conf[w] === conf[l]) {
        confWins[w]++;
        confLosses[l]++;
      }
      if (div[w] === div[l]) {
        divWins[w]++;
        divLosses[l]++;
      }
      h2h[w * count + l]++;
    }
  }

  // homeWon is one array for every call, overwritten by the next
  return function play() {
    rating.set(data.rating);
    wins.set(data.wins);
    losses.set(data.losses);
    confWins.set(data.confWins);
    confLosses.set(data.confLosses);
    divWins.set(data.divWins);
    divLosses.set(data.divLosses);
    h2h.set(h2hStart);
    for (let t = 0; t < count; t++) coin[t] = random();
    regularSeason();
    const finalWins = Array.from(wins);
    for (let t = 0; t < count; t++) rating[t] += data.postseasonEdge[t];
    const east = conference(0);
    const west = conference(1);
    const [e, w] = [east.champion, west.champion];
    // who hosts the Finals: the better record, then their games, then the coin
    const claim = (x, y) =>
      overall(x) - overall(y) || h2h[x * count + y] - h2h[y * count + x] || coin[x] - coin[y];
    const [host, guest] = claim(e, w) > 0 ? [e, w] : [w, e];
    return { homeWon, finalWins, east, west, champion: series(host, guest) };
  };
}
