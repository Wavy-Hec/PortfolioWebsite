#!/usr/bin/env bash
# Makes the clips in media/ from the projects' GIFs, as H.264, each with a poster.
#
#   tools/make-media.sh <drone-search-rescue> <poker-rl> <planet.txt> <VLM>    a checkout of each
set -euo pipefail

drone=$1/docs/media
poker=$2/docs
planet=$3/shots
vlm=$4/docs
out="$(cd "$(dirname "$0")/.." && pwd)/media"
mkdir -p "$out"

# clip <gif> <name> <filter> <crf> <how far into the clip its poster is, from 0 to 1>
clip() {
  local length
  ffmpeg -loglevel error -y -i "$1" -vf "$3,format=yuv420p" -an -c:v libx264 -preset veryslow \
    -profile:v high -crf "$4" -movflags +faststart "$out/$2.mp4"
  length=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$out/$2.mp4")
  ffmpeg -loglevel error -y -ss "$(awk "BEGIN { print $length * $5 }")" -i "$out/$2.mp4" \
    -frames:v 1 -q:v 5 "$out/$2.jpg"
}

# hqdn3d takes out the speckle of the GIFs' dithering
clip "$drone/flight.gif" drone-search 'crop=944:530:0:0,hqdn3d=2:2:6:6' 28 0.5
clip "$drone/detection.gif" drone-detect 'crop=640:506:1:1,hqdn3d=2:2:6:6' 30 0.55
clip "$drone/hero.gif" drone-map 'crop=1386:1300:0:0,hqdn3d=1.5:1.5:5:5' 28 0.93
clip "$drone/finale.gif" drone-rescue 'scale=884:496:flags=lanczos,hqdn3d=1.5:1.5:5:5' 28 0.86
# the map is black on white, which would glare here: negated, with the colors turned back, the gray of
# what the robot has not seen taken out, and the floors lit. The line of text over it stays on black
clip "$drone/slam.gif" drone-indoors "negate,hue=h=180,eq=saturation=1.25,split=3[a][b][c];\
[a]lutrgb=7:6:12[dark];[b]format=rgba,colorkey=0x212120:0.03:0.02,curves=all='0/0.22 1/1'[lit];\
[c]crop=744:54:0:0[text];[dark][lit]overlay=format=gbrp[map];[map][text]overlay=format=gbrp" 27 0.97
clip "$poker/demo.gif" poker-table 'crop=900:562:0:0,scale=880:550:flags=lanczos' 26 0.6
# the dive from orbit, then the ride
ffmpeg -loglevel error -y -i "$planet/dive.gif" -i "$planet/ride.gif" -filter_complex concat \
  -c:v ffv1 "$out/planet.mkv"
clip "$out/planet.mkv" planet-run 'hqdn3d=1:1:2:2' 29 0.03
rm "$out/planet.mkv"
# the last frame, the robot at its chair, stays for another second
clip "$vlm/go2-camera.gif" go2-camera 'hqdn3d=2:2:5:5,tpad=stop_mode=clone:stop_duration=1.1' 27 0.46
