#!/usr/bin/env python3
"""
Frame-by-frame auditor for a recorded Minecraft session.

This does NOT try to watch every frame. A 10-minute clip at 30 fps is ~18,000 frames,
which is both too slow and pointless: the interesting information is (a) what the HUD and
UI screens look like, (b) what the world's colours actually are, and (c) *where the state
changed* -- a chest opening, a death, a portal, a new biome. So the tool samples, measures,
classifies, and then zooms in on the moments that matter.

Usage:
    python3 tools/video-audit.py VIDEO.mp4 [--out DIR] [--fps 2] [--sheets 12]

Outputs into DIR (default: /tmp/video-audit):
    timeline.json        per-sampled-frame measurements + a classified event list
    sheets/*.png         contact sheets, one per detected "moment", for eyeballing
    frames/*.png         full-resolution stills of the most informative frames
    report.md            human-readable summary

Requires ffmpeg (via imageio-ffmpeg) and Pillow.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import subprocess
import sys
from collections import Counter, defaultdict

try:
    from PIL import Image
except ImportError:
    sys.exit("Pillow is required: pip install --break-system-packages pillow")

try:
    import imageio_ffmpeg
    FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
except Exception:
    FFMPEG = "ffmpeg"


# ----------------------------------------------------------------------------- probing

def probe(path: str) -> dict:
    """Read duration / resolution / fps out of ffmpeg's stderr banner."""
    out = subprocess.run([FFMPEG, "-hide_banner", "-i", path],
                         capture_output=True, text=True).stderr
    info = {"duration": None, "width": None, "height": None, "fps": None, "has_audio": False}
    for line in out.splitlines():
        line = line.strip()
        if line.startswith("Duration:"):
            hh, mm, ss = line.split("Duration:")[1].split(",")[0].strip().split(":")
            info["duration"] = int(hh) * 3600 + int(mm) * 60 + float(ss)
        elif "Video:" in line and "x" in line:
            for tok in line.replace(",", " ").split():
                if "x" in tok and tok.replace("x", "").isdigit():
                    w, h = tok.split("x")
                    if int(w) > 100 and int(h) > 100:
                        info["width"], info["height"] = int(w), int(h)
                    break
            # fps appears as e.g. "30 fps"
            parts = line.replace(",", " ").split()
            for i, tok in enumerate(parts):
                if tok == "fps" and i > 0:
                    try:
                        info["fps"] = float(parts[i - 1])
                    except ValueError:
                        pass
        elif "Audio:" in line:
            info["has_audio"] = True
    return info


def _pixels(img):
    """Pillow 11 deprecated getdata(); get_flattened_data() is the replacement. Support both."""
    fn = getattr(img, "get_flattened_data", None)
    if callable(fn):
        try:
            return fn()
        except Exception:
            pass
    return img.getdata()


# ----------------------------------------------------------------------------- measuring

def measure(img: "Image.Image") -> dict:
    """Luminance / contrast / saturation / hue stats plus colour-class coverage."""
    small = img.convert("RGB").resize((160, 90), Image.BILINEAR)
    px = list(_pixels(small))
    n = len(px)

    lums, sats, hues = [], [], []
    green = blue = dark = bright = 0
    for r, g, b in px:
        lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255.0
        lums.append(lum)
        mx, mn = max(r, g, b), min(r, g, b)
        sat = 0.0 if mx == 0 else (mx - mn) / mx
        sats.append(sat)
        if mx != mn:
            if mx == r:
                h = (60 * ((g - b) / (mx - mn))) % 360
            elif mx == g:
                h = 60 * ((b - r) / (mx - mn)) + 120
            else:
                h = 60 * ((r - g) / (mx - mn)) + 240
            hues.append(h)
        # colour classes tuned for Minecraft, not for photographs
        if g > r + 18 and g > b + 18:
            green += 1                      # grass / leaves
        if b > r + 20 and b > 90:
            blue += 1                       # sky / water
        if lum < 0.12:
            dark += 1                       # caves, night, unlit interiors
        if lum > 0.72:
            bright += 1                     # snow, bright sky

    lums.sort()
    mean = sum(lums) / n
    var = sum((x - mean) ** 2 for x in lums) / n
    # trimmed contrast: 5th..95th percentile, robust to outliers like a white crosshair
    lo, hi = lums[int(n * 0.05)], lums[int(n * 0.95)]
    hue_mean = sum(hues) / len(hues) if hues else 0.0
    return {
        "lum": round(mean, 4),
        "contrast": round(hi - lo, 4),
        "sd": round(math.sqrt(var), 4),
        "sat": round(sum(sats) / n, 4),
        "hue": round(hue_mean, 1),
        "green": round(green / n, 4),
        "blue": round(blue / n, 4),
        "dark": round(dark / n, 4),
        "bright": round(bright / n, 4),
    }


def hud_signature(img: "Image.Image") -> dict:
    """
    Look for the bottom-centre HUD strip. In Minecraft the hotbar is a wide, dark,
    horizontally-uniform band at the bottom centre, with brighter hearts above it on the left.
    A frame with no HUD (a menu, a full-screen UI, a cinematic angle) will not have it.
    """
    w, h = img.size
    band_top = int(h * 0.86)
    crop = img.convert("RGB").crop((int(w * 0.25), band_top, int(w * 0.75), h)).resize((100, 20))
    px = list(_pixels(crop))
    dark = sum(1 for r, g, b in px if (0.2126 * r + 0.7152 * g + 0.0722 * b) < 70) / len(px)
    # row-to-row uniformity: the hotbar is a flat strip, gameplay behind it is not
    rows = [px[i * 100:(i + 1) * 100] for i in range(20)]
    row_means = [sum(0.2126 * r + 0.7152 * g + 0.0722 * b for r, g, b in row) / 100 for row in rows]
    spread = max(row_means) - min(row_means) if row_means else 0
    return {"hud_dark": round(dark, 3), "hud_flat": round(spread, 1)}


def edge_density(img: "Image.Image") -> float:
    """Rough UI detector: full-screen menus have far more high-contrast edges than terrain."""
    g = img.convert("L").resize((160, 90), Image.BILINEAR)
    px = list(_pixels(g))
    w, h = 160, 90
    edges = 0
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            i = y * w + x
            dx = abs(px[i] - px[i + 1])
            dy = abs(px[i] - px[i + w])
            if dx > 26 or dy > 26:
                edges += 1
    return edges / (w * h)


# ----------------------------------------------------------------------------- classifying

def classify(m: dict, hud: dict, edges: float) -> str:
    """
    Coarse scene classes, ordered most-specific first. These are heuristics, and the point is
    to group frames so a human can look at one representative of each rather than 1200 stills.
    """
    # A full-screen inventory / crafting / chest UI: busy, bright-ish, and the world is hidden
    if edges > 0.30 and m["contrast"] > 0.30:
        return "ui-screen"
    if m["dark"] > 0.60:
        return "cave-or-night"
    if m["blue"] > 0.22 and m["bright"] > 0.10:
        return "sky-heavy"
    if m["green"] > 0.28:
        return "overworld-grass"
    if m["bright"] > 0.30:
        return "snow-or-bright"
    if hud["hud_dark"] < 0.10:
        return "no-hud"
    return "other"


# ----------------------------------------------------------------------------- audio

def audit_audio(video: str, out: str, info: dict) -> dict | None:
    """
    Pull the sound track out and measure it. The point is not to transcribe audio but to answer
    specific questions: how loud is a mining hit against the music, how long is a footstep,
    what is the spectral centre of a block break. Those are the numbers the synth needs.
    """
    if not info.get("has_audio"):
        print("\nno audio track in this file -- skipping audio audit")
        return None
    import array
    import wave as wavelib

    wav = os.path.join(out, "audio.wav")
    r = subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-i", video,
                        "-vn", "-ac", "1", "-ar", "44100", wav],
                       capture_output=True, text=True)
    if r.returncode != 0 or not os.path.exists(wav):
        print("\ncould not extract audio:", (r.stderr or "").strip()[:200])
        return None

    w = wavelib.open(wav)
    n, sr = w.getnframes(), w.getframerate()
    data = array.array("h")
    data.frombytes(w.readframes(n))
    w.close()
    if n == 0:
        return None
    dur = n / sr

    # Per-100ms window loudness, so silent stretches and loud events are separable.
    win = int(sr * 0.1)
    rms_win = []
    for i in range(0, n - win, win):
        chunk = data[i:i + win]
        rms_win.append(math.sqrt(sum(v * v for v in chunk) / len(chunk)) / 32768.0)

    overall_rms = math.sqrt(sum(v * v for v in data) / n) / 32768.0
    peak = max(abs(v) for v in data) / 32768.0
    zc = sum(1 for i in range(1, n) if (data[i - 1] < 0) != (data[i] < 0))
    centre = (zc / dur) / 2.38 if dur else 0      # same calibration as the reference README

    # Transient detection: windows that spike well above the local median are discrete events
    # (a hit, a pickup, a mob), which is what a mechanic-by-mechanic audit wants.
    # Use the 25th percentile as the "quiet floor" reference, not the median. Continuous
    # sound (music, wind, a looping dig) pins the median at the event level, so a
    # median-relative threshold finds nothing; the quiet fraction is the honest baseline.
    sorted_w = sorted(rms_win) or [0]
    quiet = sorted_w[max(0, len(sorted_w) // 4)]
    loud_ref = sorted_w[int(len(sorted_w) * 0.9)]
    transients = []
    for i, v in enumerate(rms_win):
        if v > max(0.015, quiet * 2.2) and v >= loud_ref * 0.5:
            transients.append(round(i * 0.1, 1))
    # collapse bursts closer than 150ms into one event
    collapsed = []
    for t in transients:
        if not collapsed or t - collapsed[-1] > 0.15:
            collapsed.append(t)

    result = {
        "duration": round(dur, 2),
        "rms": round(overall_rms, 4),
        "peak": round(peak, 4),
        "crest": round(peak / overall_rms, 2) if overall_rms else 0,
        "centre_hz": round(centre),
        "silent_fraction": round(sum(1 for v in rms_win if v < 0.005) / max(1, len(rms_win)), 3),
        "quiet_floor_rms": round(quiet, 4),
        "loud_window_rms": round(loud_ref, 4),
        "transient_count": len(collapsed),
        "transient_times": collapsed[:80],
    }
    print(f"\naudio: {dur:.1f}s, rms {result['rms']}, peak {result['peak']}, "
          f"centre ~{result['centre_hz']} Hz")
    print(f"  silent {100 * result['silent_fraction']:.0f}% of the time, "
          f"{len(collapsed)} distinct loud events")
    return result


# ----------------------------------------------------------------------------- main

def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("video")
    ap.add_argument("--out", default="/tmp/video-audit")
    ap.add_argument("--fps", type=float, default=2.0, help="sampling rate (frames per second)")
    ap.add_argument("--sheets", type=int, default=12, help="max contact sheets to emit")
    args = ap.parse_args()

    if not os.path.exists(args.video):
        sys.exit(f"no such file: {args.video}")

    out = args.out
    frames_dir = os.path.join(out, "frames")
    sheets_dir = os.path.join(out, "sheets")
    for d in (out, frames_dir, sheets_dir):
        os.makedirs(d, exist_ok=True)

    info = probe(args.video)
    audio = None
    print(f"video: {args.video}")
    print(f"  {info['width']}x{info['height']}, {info['fps']} fps, "
          f"{info['duration']:.1f}s" if info["duration"] else "  (metadata incomplete)")
    print(f"  audio track: {'yes' if info['has_audio'] else 'no'}")

    # Extract analysis-size frames (fast) at the requested sample rate.
    ana_dir = os.path.join(out, "ana")
    os.makedirs(ana_dir, exist_ok=True)
    for f in os.listdir(ana_dir):
        os.remove(os.path.join(ana_dir, f))
    subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-i", args.video,
                    "-vf", f"fps={args.fps},scale=320:-1", os.path.join(ana_dir, "a_%05d.png")],
                   check=True)

    files = sorted(os.listdir(ana_dir))
    step = 1.0 / args.fps
    timeline = []
    for i, name in enumerate(files):
        img = Image.open(os.path.join(ana_dir, name))
        m = measure(img)
        hud = hud_signature(img)
        e = edge_density(img)
        cls = classify(m, hud, e)
        timeline.append({"t": round(i * step, 2), "file": name, "class": cls,
                         "edges": round(e, 3), **m, **hud})

    if not timeline:
        sys.exit("no frames extracted -- is the file readable?")

    # ---- event detection: a change of class is a state change worth looking at
    events = []
    prev = None
    for fr in timeline:
        if fr["class"] != prev:
            events.append({"t": fr["t"], "from": prev, "to": fr["class"]})
            prev = fr["class"]

    counts = Counter(fr["class"] for fr in timeline)
    print("\nscene mix:")
    for k, v in counts.most_common():
        print(f"  {k:18} {v:5} frames  ({100 * v / len(timeline):.1f}%)")
    print(f"\n{len(events)} scene changes detected")

    # ---- pick representative frames: the first frame of each distinct class, plus
    #      the frames nearest each class transition (those are where mechanics happen)
    wanted: list[int] = []
    seen_cls = set()
    for idx, fr in enumerate(timeline):
        if fr["class"] not in seen_cls:
            seen_cls.add(fr["class"])
            wanted.append(idx)
    for ev in events[: args.sheets * 2]:
        idx = min(range(len(timeline)), key=lambda i: abs(timeline[i]["t"] - ev["t"]))
        if idx not in wanted:
            wanted.append(idx)
    # Even coverage: every clip gets representatives spread across its whole length, so a
    # long video that is visually uniform in the classifier's terms is still looked at
    # throughout. Screen changes are added on top of this, not instead of it.
    even_count = max(12, args.sheets * 3)
    if len(timeline) > 1:
        for k in range(even_count):
            idx = round(k * (len(timeline) - 1) / (even_count - 1))
            if idx not in wanted:
                wanted.append(idx)
    wanted = sorted(set(wanted))[: args.sheets * 4 + even_count]

    # ---- full-resolution stills for those moments
    if wanted:
        times = [timeline[i]["t"] for i in wanted]
        for j, t in enumerate(times):
            dest = os.path.join(frames_dir, f"t{t:07.2f}_{timeline[wanted[j]]['class']}.png")
            subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y",
                            "-ss", f"{t:.3f}", "-i", args.video, "-frames:v", "1", dest])

    # ---- contact sheets, 3x3, each cell labelled by its timestamp in the filename order
    sheet_paths = []
    per_sheet = 9
    for s in range(min(args.sheets, math.ceil(len(wanted) / per_sheet))):
        chunk = wanted[s * per_sheet:(s + 1) * per_sheet]
        if not chunk:
            break
        ims = []
        for idx in chunk:
            p = os.path.join(ana_dir, timeline[idx]["file"])
            im = Image.open(p).convert("RGB")
            im = im.resize((320, int(320 * im.height / im.width)), Image.LANCZOS)
            ims.append((im, timeline[idx]["t"]))
        cw, ch = ims[0][0].size
        sheet = Image.new("RGB", (cw * 3 + 8, ch * 3 + 8), (18, 18, 22))
        for k, (im, t) in enumerate(ims):
            x, y = (k % 3) * (cw + 4), (k // 3) * (ch + 4)
            sheet.paste(im, (x, y))
        sp = os.path.join(sheets_dir, f"sheet_{s:02d}.png")
        sheet.save(sp)
        sheet_paths.append(sp)

    # ---- aggregate palette by class, so "what does real grass look like" is a number
    by_class = defaultdict(list)
    for fr in timeline:
        by_class[fr["class"]].append(fr)
    palette = {}
    for cls, frs in by_class.items():
        palette[cls] = {
            key: round(sum(f[key] for f in frs) / len(frs), 4)
            for key in ("lum", "contrast", "sat", "hue", "green", "blue", "dark", "bright")
        }

    audio = audit_audio(args.video, out, info)
    json.dump({"video": info, "timeline": timeline, "events": events,
               "palette": palette, "counts": dict(counts), "audio": audio},
              open(os.path.join(out, "timeline.json"), "w"), indent=1)

    # ---- report
    lines = [f"# Video audit — `{os.path.basename(args.video)}`", ""]
    lines.append(f"- resolution: {info['width']}x{info['height']}")
    lines.append(f"- duration: {info['duration']:.1f}s" if info["duration"] else "- duration: ?")
    lines.append(f"- sampled at {args.fps} fps -> {len(timeline)} frames")
    lines.append(f"- audio track: {'yes' if info['has_audio'] else 'no'}")
    lines += ["", "## Scene mix", ""]
    for k, v in counts.most_common():
        lines.append(f"| {k} | {v} | {100 * v / len(timeline):.1f}% |")
    lines += ["", "## Measured palette by scene", "",
              "| class | lum | contrast | sat | hue | green | blue | dark |",
              "|---|---|---|---|---|---|---|---|"]
    for cls, p in sorted(palette.items()):
        lines.append(f"| {cls} | {p['lum']:.3f} | {p['contrast']:.3f} | {p['sat']:.3f} | "
                     f"{p['hue']:.0f} | {p['green']:.3f} | {p['blue']:.3f} | {p['dark']:.3f} |")
    lines += ["", "## Scene changes", ""]
    for ev in events[:60]:
        lines.append(f"- t={ev['t']:7.2f}s  {ev['from']} -> **{ev['to']}**")
    if audio:
        lines += ["", "## Audio", "",
                  f"- duration: {audio['duration']}s",
                  f"- RMS {audio['rms']}, peak {audio['peak']}, crest {audio['crest']}",
                  f"- spectral centre ~{audio['centre_hz']} Hz",
                  f"- silent {100 * audio['silent_fraction']:.0f}% of the time",
                  f"- {audio['transient_count']} distinct loud events", ""]
        if audio["transient_times"]:
            lines.append("Event times (s): " + ", ".join(str(t) for t in audio["transient_times"][:40]))
    lines += ["", "## Contact sheets", ""]
    for sp in sheet_paths:
        lines.append(f"- `{sp}`")
    open(os.path.join(out, "report.md"), "w").write("\n".join(lines) + "\n")

    print(f"\nwrote {out}/report.md")
    print(f"      {out}/timeline.json")
    for sp in sheet_paths:
        print(f"      {sp}")
    print(f"      {len(os.listdir(frames_dir))} full-res stills in {frames_dir}/")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
