// FlowCount's tracker (flowcount/tracker.py), ported: SORT, with a second matching that gives the
// detector's unsure boxes to the tracks that found no sure one.
import { linearSumAssignment } from './hungarian.js';
import { KalmanBoxTracker } from './kalman.js';

// config.yaml's settings, except an OUTPUT_COAST long enough to cover the overpass
const MAX_AGE = 30;
const MIN_HITS = 3;
const IOU_THRESHOLD = 0.3;
export const TRACK_HIGH_THRESH = 0.5;
const TRACK_LOW_THRESH = 0.1;
const OUTPUT_COAST = 20;

function iou(a, b) {
  const w = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]));
  const h = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const intersection = w * h;
  const union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - intersection;
  return intersection / union;
}

// pairs each detection with the track it overlaps, and says what is left of both
function match(detections, tracks) {
  const boxes = tracks.map(track => track.bbox);
  // across classes the overlap stays 0, so a truck never takes a car's id
  const ious = detections.map(({ bbox, classLabel }) =>
    boxes.map((box, t) => (classLabel === tracks[t].classLabel ? iou(bbox, box) : 0)),
  );
  const pairs = linearSumAssignment(detections.length, tracks.length, (d, t) => -ious[d][t])
    .filter(([d, t]) => ious[d][t] >= IOU_THRESHOLD)
    .map(([d, t]) => [detections[d], tracks[t]]);
  const matched = new Set(pairs.flat());
  return {
    pairs,
    unmatchedDetections: detections.filter(detection => !matched.has(detection)),
    unmatchedTracks: tracks.filter(track => !matched.has(track)),
  };
}

export class Tracker {
  tracks = [];
  frameCount = 0;

  update(detections) {
    this.frameCount++;
    for (const track of this.tracks) track.predict();

    const high = detections.filter(d => d.confidence >= TRACK_HIGH_THRESH);
    const low = detections.filter(
      d => d.confidence >= TRACK_LOW_THRESH && d.confidence < TRACK_HIGH_THRESH,
    );
    const first = match(high, this.tracks);
    const second = match(low, first.unmatchedTracks);
    for (const [detection, track] of [...first.pairs, ...second.pairs]) track.update(detection);
    for (const detection of first.unmatchedDetections) {
      this.tracks.push(new KalmanBoxTracker(detection));
    }

    this.tracks = this.tracks.filter(track => track.timeSinceUpdate <= MAX_AGE);
    // a track shows once it has had enough hits, except in the first frames, when none can have
    return this.tracks.filter(
      ({ hits, timeSinceUpdate }) =>
        (hits >= MIN_HITS || this.frameCount <= MIN_HITS) && timeSinceUpdate <= OUTPUT_COAST,
    );
  }
}
