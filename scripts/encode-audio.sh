#!/usr/bin/env bash
# Batch-encode source WAV/FLAC music loops for Chauka into loudness-normalized
# seamless Opus (.webm, 112 kbps) and AAC (.m4a, 128 kbps) assets.
#
# Usage:
#   ./scripts/encode-audio.sh [INPUT_DIR] [OUTPUT_DIR]
#
# Defaults:
#   INPUT_DIR  = ./assets/audio-src
#   OUTPUT_DIR = ./public/assets/audio
#
# Expected source filenames match MusicTrackId values:
#   indian_classical.wav, serene.wav, country.wav, rock.wav,
#   edm.wav, jazz.wav, hip_hop.wav, lofi.wav

set -euo pipefail

INPUT_DIR="${1:-./assets/audio-src}"
OUTPUT_DIR="${2:-./public/assets/audio}"

TARGET_LUFS="-16"
TARGET_TP="-1.5"
TARGET_LRA="11"
OPUS_BITRATE="112k"
AAC_BITRATE="128k"

if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "Error: ffmpeg is required but not installed or not on PATH." >&2
  exit 1
fi

if [[ ! -d "$INPUT_DIR" ]]; then
  echo "Error: input directory '$INPUT_DIR' does not exist." >&2
  exit 1
fi

mkdir -p "$OUTPUT_DIR"

shopt -s nullglob
files=("$INPUT_DIR"/*.wav "$INPUT_DIR"/*.flac)
if [[ ${#files[@]} -eq 0 ]]; then
  echo "No .wav or .flac files found in '$INPUT_DIR'."
  exit 0
fi

for src in "${files[@]}"; do
  base="$(basename "$src")"
  name="${base%.*}"
  webm_out="$OUTPUT_DIR/${name}.webm"
  m4a_out="$OUTPUT_DIR/${name}.m4a"

  echo "Encoding '${base}' -> ${name}.webm (Opus ${OPUS_BITRATE}) + ${name}.m4a (AAC ${AAC_BITRATE}) @ ${TARGET_LUFS} LUFS"

  # Seamless Opus (.webm) — Chrome, Firefox, Edge, Android
  ffmpeg -y -hide_banner -loglevel error \
    -i "$src" \
    -af "loudnorm=I=${TARGET_LUFS}:TP=${TARGET_TP}:LRA=${TARGET_LRA}" \
    -c:a libopus \
    -b:a "$OPUS_BITRATE" \
    -vbr on \
    -compression_level 10 \
    -application audio \
    -ar 48000 \
    "$webm_out"

  # Seamless AAC (.m4a) — Safari / iOS PWA fallback
  ffmpeg -y -hide_banner -loglevel error \
    -i "$src" \
    -af "loudnorm=I=${TARGET_LUFS}:TP=${TARGET_TP}:LRA=${TARGET_LRA}" \
    -c:a aac \
    -b:a "$AAC_BITRATE" \
    -ar 48000 \
    -movflags +faststart \
    "$m4a_out"
done

echo "Done. Encoded ${#files[@]} track(s) into '$OUTPUT_DIR'."
