#!/bin/sh
# sh render.sh [LogPilot|Promo|Full]   -> out/<name>.mp4 (Git Bash)
cd "$(dirname "$0")" && [ -f public/audio/promo.wav ] || python record/music.py
NODE_OPTIONS="--require ./ipv4.cjs" npx remotion render "${1:-LogPilot}" "out/${1:-LogPilot}.mp4" --concurrency=8 --crf=20 --log=error
