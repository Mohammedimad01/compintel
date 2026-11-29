#!/usr/bin/env bash
# Builds the 54-second cut: renders scene60.html, mixes the narration (vo/*.wav, Kokoro-82M voice af_heart)
# with subtle synthesized transition sounds, and muxes to compintel-pitch-60s.mp4.
# Usage: bash demo/video/build60.sh            (run from the repo root; needs ffmpeg + Playwright Chromium)
set -euo pipefail
D=demo/video; OUT=$D/compintel-pitch-60s.mp4; TMP=$(mktemp -d)
node $D/render.cjs $TMP/video.mp4 --scene scene60.html

# Narration start times (seconds), aligned with the timeline in scene60.html.
declare -A AT=( [intro]=0.5 [problem]=2.8 [solution]=13.1 [code]=16.8 [d1]=19.6 [d2]=23.05 [d3]=24.95 [d4]=27.15 [d5]=29.6 [d6]=31.75 [d7]=34.65 [results]=36.7 [close]=47.9 )
inputs=(); filters=""; i=0
for k in intro problem solution code d1 d2 d3 d4 d5 d6 d7 results close; do
  inputs+=(-i "$D/vo/$k.wav"); ms=$(awk "BEGIN{printf \"%d\", ${AT[$k]}*1000}")
  filters+="[$i:a]aresample=48000,adelay=${ms}|${ms}[v$i];"; i=$((i+1))
done
vmix=""; for j in $(seq 0 $((i-1))); do vmix+="[v$j]"; done
filters+="${vmix}amix=inputs=$i:normalize=0,volume=1.0[voice];"

# Transition whooshes (filtered pink noise, very quiet) and two soft clicks for the cursor presses.
W=(2.25 12.75 16.45 19.25 21.1 22.9 24.75 26.9 29.4 31.5 34.4 36.2 47.45); n=0; smix=""
for w in "${W[@]}"; do
  ms=$(awk "BEGIN{printf \"%d\", $w*1000}")
  filters+="anoisesrc=d=0.55:c=pink:a=0.6:r=48000,highpass=f=500,lowpass=f=5000,afade=t=in:st=0:d=0.3:curve=qsin,afade=t=out:st=0.3:d=0.25,volume=0.10,adelay=${ms}|${ms}[w$n];"
  smix+="[w$n]"; n=$((n+1))
done
for c in 20.5 35.6; do
  ms=$(awk "BEGIN{printf \"%d\", $c*1000}")
  filters+="sine=f=1900:d=0.035:r=48000,afade=t=out:st=0:d=0.035,volume=0.18,adelay=${ms}|${ms}[w$n];"; smix+="[w$n]"; n=$((n+1))
done
filters+="${smix}amix=inputs=$n:normalize=0[sfx];[voice][sfx]amix=inputs=2:normalize=0,apad,atrim=0:54,loudnorm=I=-16:TP=-1.5:LRA=11[aout]"

ffmpeg -y -loglevel error "${inputs[@]}" -filter_complex "$filters" -map "[aout]" -ar 48000 -ac 2 $TMP/audio.wav
ffmpeg -y -loglevel error -i $TMP/video.mp4 -i $TMP/audio.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -shortest -movflags +faststart $OUT
rm -rf "$TMP"; echo "wrote $OUT"
