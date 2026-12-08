#!/bin/sh
# OpenCV.js for the photo trace (src/components/TraceTool.tsx loads /vendor/opencv-4.10.0.js only when it opens).
# Not in git (10 MB): the Docker build fetches it the same way; run this once for `pnpm dev`.
#   sh web/scripts/fetch-opencv.sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p public/vendor
curl -fsSL -o public/vendor/opencv-4.10.0.js https://cdn.jsdelivr.net/npm/@techstark/opencv-js@4.10.0-release.1/dist/opencv.js
echo "19b46167b59efbef9cc3836264b0b657110833e4b1df84282004b8b3141c048d  public/vendor/opencv-4.10.0.js" | sha256sum -c -
