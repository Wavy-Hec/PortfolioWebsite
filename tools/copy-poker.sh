#!/usr/bin/env bash
# Copies the table of Poker RL into poker/, as the project's own vercel.json puts it together. The
# game runs in the browser, bots included, and the Poker page loads it in a frame.
#
#   tools/copy-poker.sh <poker-rl>    a checkout of github.com/Wavy-Hec/poker-rl
set -euo pipefail

from=$1
out="$(cd "$(dirname "$0")/.." && pwd)/poker"
rm -rf "$out"
mkdir -p "$out"
cp -r "$from/server/static" "$out/static"
cp -r "$from"/web/* "$out/static/"
mv "$out/static/index.html" "$out/"
rm "$out/static/preview.png"
cp "$from/LICENSE" "$out/"
