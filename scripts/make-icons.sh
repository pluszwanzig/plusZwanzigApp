#!/usr/bin/env bash
# Generates the app icons in assets/ from the design: yellow "+20" badge (IBM Plex Mono) on railway blue.
# Usage: npm run icons   (requires ImageMagick 7 and node_modules)
set -euo pipefail
cd "$(dirname "$0")/.."

FONT=node_modules/@expo-google-fonts/ibm-plex-mono/600SemiBold/IBMPlexMono_600SemiBold.ttf
BLUE='#173A8F'
YELLOW='#FFD22E'
INK='#0E1A33'
OUT=assets

# Badge: width, height, corner radius, font size relative to an edge length $1.
# Adaptive icons: Android only shows the inner circle (about 66 % of the edge); the badge stays inside it.
badge() { # $1 edge, $2 badge width as a fraction of the edge, $3 badge colour, $4 text colour (or "none" for cut out), $5 target
  local s=$1 w h r pt x0 y0
  w=$(echo "$s * $2" | bc -l | cut -d. -f1)
  h=$(( w * 9 / 16 ))
  r=$(( w / 10 ))
  pt=$(( w * 42 / 100 ))
  x0=$(( (s - w) / 2 )); y0=$(( (s - h) / 2 ))
  if [ "$4" = none ]; then
    magick -size "${s}x${s}" xc:none \
      -fill "$3" -draw "roundrectangle $x0,$y0 $((x0 + w)),$((y0 + h)) $r,$r" \
      \( -size "${s}x${s}" xc:none -font "$FONT" -pointsize "$pt" -fill white -gravity center -annotate +0+0 '+20' \) \
      -compose DstOut -composite "$5"
  else
    magick -size "${s}x${s}" xc:none \
      -fill "$3" -draw "roundrectangle $x0,$y0 $((x0 + w)),$((y0 + h)) $r,$r" \
      -font "$FONT" -pointsize "$pt" -fill "$4" -gravity center -annotate +0+0 '+20' "$5"
  fi
}

# Android, adaptive: solid background, foreground and monochrome variant (themed icons) within the safe zone.
magick -size 512x512 "xc:$BLUE" "$OUT/android-icon-background.png"
badge 512 0.46 "$YELLOW" "$INK" "$OUT/android-icon-foreground.png"
badge 432 0.46 white none "$OUT/android-icon-monochrome.png"

# Classic icon (iOS, older Android versions) and splash, favicon.
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
badge 1024 0.68 "$YELLOW" "$INK" "$TMP/badge.png"
magick -size 1024x1024 "xc:$BLUE" "$TMP/badge.png" -composite -alpha off "$OUT/icon.png"
badge 1024 0.5 "$YELLOW" "$INK" "$OUT/splash-icon.png"
magick "$OUT/icon.png" -resize 48x48 "$OUT/favicon.png"
echo "Icons generated."
