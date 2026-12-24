// scipy's linear_sum_assignment, by the Hungarian method: pairs rows with columns, each used once, at
// the least total cost.
export function linearSumAssignment(rowCount, columnCount, cost) {
  // every row gets a column, so there have to be enough of them
  if (rowCount > columnCount) {
    return linearSumAssignment(columnCount, rowCount, (i, j) => cost(j, i)).map(([i, j]) => [j, i]);
  }

  // rows and columns count from 1; column 0 holds the row that is being placed
  const rowOf = Array(columnCount + 1).fill(0);
  // the potentials: cost - u - v is 0 for each pair made, and never negative
  const u = Array(rowCount + 1).fill(0);
  const v = Array(columnCount + 1).fill(0);

  for (let row = 1; row <= rowCount; row++) {
    // the cheapest way found to each column, and the column before it on that way
    const cheapest = Array(columnCount + 1).fill(Infinity);
    const previous = Array(columnCount + 1).fill(0);
    const visited = Array(columnCount + 1).fill(false);
    rowOf[0] = row;
    let column = 0;
    do {
      visited[column] = true;
      const i = rowOf[column];
      let delta = Infinity;
      let next = 0;
      for (let j = 1; j <= columnCount; j++) {
        if (visited[j]) continue;
        const reduced = cost(i - 1, j - 1) - u[i] - v[j];
        if (reduced < cheapest[j]) {
          cheapest[j] = reduced;
          previous[j] = column;
        }
        if (cheapest[j] < delta) {
          delta = cheapest[j];
          next = j;
        }
      }
      for (let j = 0; j <= columnCount; j++) {
        if (visited[j]) {
          u[rowOf[j]] += delta;
          v[j] -= delta;
        } else {
          cheapest[j] -= delta;
        }
      }
      column = next;
    } while (rowOf[column]);
    // this column is free: every row on the way to it moves one column along
    while (column) {
      rowOf[column] = rowOf[previous[column]];
      column = previous[column];
    }
  }

  const pairs = [];
  for (let j = 1; j <= columnCount; j++) {
    if (rowOf[j]) pairs.push([rowOf[j] - 1, j - 1]);
  }
  return pairs;
}
