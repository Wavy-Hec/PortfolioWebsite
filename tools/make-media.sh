#!/usr/bin/env bash
# Encode the clips in media/: H.264 in color, with a poster each.
#
#   tools/make-media.sh <drone-search-rescue> <poker-rl> <planet.txt> <VLM>, a checkout of each
set -euo pipefail

drone=$1/docs/media
poker=$2/docs
planet=$3/shots
vlm=$4/docs
out="$(cd "$(dirname "$0")/.." && pwd)/media"
mkdir -p "$out"

# the sources are GIFs: the filter takes the speckle of their dithering out before it is encoded
h264=(-an -c:v libx264 -preset veryslow -profile:v high -pix_fmt yuv420p -movflags +faststart -loglevel error -y)
encode() {
  local source=$1 name=$2 filter=$3 crf=$4
  ffmpeg -i "$source" -vf "$filter,format=yuv420p" -crf "$crf" "${h264[@]}" "$out/$name.mp4"
}

# poster <clip> <fraction of the clip's length>
poster() {
  local length
  length=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$out/$1.mp4")
  ffmpeg -loglevel error -y -ss "$(echo "$length * $2" | bc -l)" -i "$out/$1.mp4" \
    -frames:v 1 -q:v 5 "$out/$1.jpg"
}

encode "$drone/flight.gif" drone-search 'crop=944:530:0:0,hqdn3d=2:2:6:6' 28 &
encode "$drone/detection.gif" drone-detect 'crop=640:506:1:1,hqdn3d=2:2:6:6' 30 &
encode "$drone/hero.gif" drone-map 'crop=1386:1300:0:0,hqdn3d=1.5:1.5:5:5' 28 &
encode "$drone/finale.gif" drone-rescue 'scale=884:496:flags=lanczos,hqdn3d=1.5:1.5:5:5' 28 &
wait
encode "$poker/demo.gif" poker-table 'scale=880:618:flags=lanczos' 26 &
encode "$planet/run.gif" planet-run 'hqdn3d=1:1:2:2' 27 &
# the robot stands a second before its chair
encode "$vlm/go2-camera.gif" go2-camera 'hqdn3d=2:2:5:5,tpad=stop_mode=clone:stop_duration=1.1' 27 &
wait

poster drone-search 0.5
poster drone-detect 0.55
poster drone-map 0.93
poster drone-rescue 0.86
poster poker-table 0.55
poster planet-run 0.35
poster go2-camera 0.46
