#!/usr/bin/env python3
"""Smooth 2.5D camera move: sub-pixel affine sampling, no ffmpeg zoompan.

Why this exists: ffmpeg's `zoompan` rounds x/y to whole pixels, so a slow move
becomes a series of uneven 1-pixel jumps. Measured on S20 (zoom 1.04): per-frame
differences alternated 1.43 / 0.62 / 0.96 / 0.74 — visible as shaking.

This renderer computes the exact float window for every frame and resamples with
bicubic interpolation, so the motion is continuous. Frames are written to a temp
folder and encoded with libx264.

Usage:
  python render_25d.py still.png out.mp4 --fps 24 --duration 4 \
      --zoom-from 1.0 --zoom-to 1.12 --pan 0.5 0.5 0.5 0.5 [--ease]
"""

import argparse
import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from clip_encode import probe  # noqa: E402

from PIL import Image


def ease_in_out(t: float) -> float:
    """Smoothstep: zero velocity at both ends (nice for short shots)."""
    return t * t * (3.0 - 2.0 * t)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("image", type=Path)
    ap.add_argument("output", type=Path)
    ap.add_argument("--fps", type=float, required=True)
    ap.add_argument("--duration", type=float, required=True)
    ap.add_argument("--zoom-from", type=float, default=1.0)
    ap.add_argument("--zoom-to", type=float, default=None)
    ap.add_argument("--zoom", type=float, default=None)
    ap.add_argument("--pan", type=float, nargs=4, default=[0.5, 0.5, 0.5, 0.5],
                    metavar=("CX0", "CY0", "CX1", "CY1"))
    ap.add_argument("--width", type=int, required=True)
    ap.add_argument("--height", type=int, required=True)
    ap.add_argument("--crf", type=int, default=18)
    ap.add_argument("--ease", action="store_true")
    ap.add_argument("--ffmpeg", default="ffmpeg")
    ap.add_argument("--ffprobe", default="ffprobe")
    ap.add_argument("--out", type=Path, default=None)
    args = ap.parse_args()

    zoom_to = args.zoom_to if args.zoom_to is not None else (
        args.zoom if args.zoom is not None else 1.08)
    frames = max(2, round(args.duration * args.fps))
    report = {
        "type": "clip.render25d",
        "input": {"image": str(args.image), "frames": frames, "fps": args.fps,
                  "duration": args.duration, "zoom_from": args.zoom_from,
                  "zoom_to": zoom_to, "pan": args.pan, "ease": args.ease},
        "output": {"file": str(args.output), "bytes": None, "sha256": None},
        "probe": {},
        "verdict": "",
        "errors": [],
    }

    if not args.image.is_file():
        report["errors"].append("source image not found")
        report["verdict"] = "失敗"
        return finish(report, args.out)

    with Image.open(args.image) as im:
        source = im.convert("RGB")
    # Work at 2x the delivery size: enough headroom for smooth downsampling.
    work = source.resize((args.width * 2, args.height * 2), Image.LANCZOS)
    sw, sh = work.size

    tmp = Path(tempfile.mkdtemp(prefix="render25d-"))
    try:
        for index in range(frames):
            t = index / (frames - 1)
            k = ease_in_out(t) if args.ease else t
            zoom = args.zoom_from + (zoom_to - args.zoom_from) * k
            cx = args.pan[0] + (args.pan[2] - args.pan[0]) * k
            cy = args.pan[1] + (args.pan[3] - args.pan[1]) * k

            win_w = sw / zoom
            win_h = sh / zoom
            # Clamp the window inside the image so no black edge can appear.
            x0 = min(max(cx * sw - win_w / 2, 0), sw - win_w)
            y0 = min(max(cy * sh - win_h / 2, 0), sh - win_h)

            frame = work.transform(
                (args.width, args.height), Image.AFFINE,
                (win_w / args.width, 0, x0, 0, win_h / args.height, y0),
                resample=Image.BICUBIC)
            frame.save(tmp / f"f{index:05d}.png")

        args.output.parent.mkdir(parents=True, exist_ok=True)
        result = subprocess.run([
            args.ffmpeg, "-y", "-hide_banner", "-loglevel", "error",
            "-framerate", str(args.fps), "-i", str(tmp / "f%05d.png"),
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", str(args.crf),
            "-movflags", "+faststart", str(args.output),
        ], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    if result.returncode != 0:
        report["errors"].append(result.stdout.decode("utf-8", "replace")[-2000:])
        report["verdict"] = "失敗"
        return finish(report, args.out)

    data = args.output.read_bytes()
    report["output"]["bytes"] = len(data)
    report["output"]["sha256"] = hashlib.sha256(data).hexdigest()
    report["probe"] = probe(args.ffprobe, args.output)

    if report["probe"]["frames"] != frames:
        report["errors"].append(f"frame count {report['probe']['frames']} != {frames}")
    if abs(report["probe"]["duration"] - args.duration) > 0.2:
        report["errors"].append(f"duration {report['probe']['duration']} != {args.duration}")

    report["verdict"] = "通過" if not report["errors"] else "失敗"
    return finish(report, args.out)


def finish(report: dict, out: Path | None) -> int:
    text = json.dumps(report, ensure_ascii=False, indent=2)
    if out:
        out.write_text(text, encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False))
    return 0 if report["verdict"] == "通過" else 1


if __name__ == "__main__":
    sys.exit(main())
