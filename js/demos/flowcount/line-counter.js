// FlowCount's line counter (flowcount/analytics/line_counter.py), ported.

// a track that is lost for no longer than this keeps its last center, so that a crossing it made
// meanwhile still counts
const PRUNE_GRACE_FRAMES = 5;

// positive where c lies to one side of the line from a to b, negative to the other
const orient = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const separates = (a, b, p, q) => orient(a, b, p) > 0 !== orient(a, b, q) > 0;
const segmentsIntersect = (p1, p2, p3, p4) =>
  separates(p3, p4, p1, p2) && separates(p1, p2, p3, p4);

// counts the tracks whose centers cross the line from p1 to p2, "in" to its positive side or "out"
export class LineCrossingCounter {
  counts = { in: 0, out: 0 };
  // by track id, the last center and the frame it was seen in
  last = new Map();

  constructor(p1, p2) {
    this.p1 = p1;
    this.p2 = p2;
  }

  // gives the tracks that crossed the wrong way, out
  update(tracks, frame) {
    const wrongWay = [];
    for (const track of tracks) {
      const [x1, y1, x2, y2] = track.bbox;
      const center = [(x1 + x2) / 2, (y1 + y2) / 2];
      const previous = this.last.get(track.id);
      this.last.set(track.id, { center, frame });
      if (!previous || !segmentsIntersect(previous.center, center, this.p1, this.p2)) continue;
      const direction = orient(this.p1, this.p2, center) >= 0 ? 'in' : 'out';
      this.counts[direction]++;
      if (direction === 'out') wrongWay.push(track);
    }
    for (const [id, seen] of this.last) {
      if (frame - seen.frame > PRUNE_GRACE_FRAMES) this.last.delete(id);
    }
    return wrongWay;
  }
}
