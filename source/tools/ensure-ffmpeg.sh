#!/bin/sh
# Ensures a working ffmpeg exists, installing the wheel-bundled one if not.
#
# The sandbox image has no system ffmpeg, and packages installed via pip do not survive
# between turns. imageio-ffmpeg ships a static ffmpeg binary inside the wheel, so this is a
# cheap, offline-after-install way to guarantee the video tools keep working.
set -e
if python3 -c "import imageio_ffmpeg" 2>/dev/null; then
    echo "ffmpeg ready: $(python3 -c 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())')"
    exit 0
fi
echo "installing imageio-ffmpeg..."
pip install --quiet --break-system-packages imageio-ffmpeg 2>/dev/null \
  || pip install --quiet --user imageio-ffmpeg
echo "ffmpeg ready: $(python3 -c 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())')"
