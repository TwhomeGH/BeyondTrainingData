#!/usr/bin/env python3
"""Encode a frame folder into an H.264 mp4 and verify the result.

Contract: see Studio/Tools/qa/CONTRACT.md (`clip.encode`).

Usage:
  python clip_encode.py <frames-dir> <out.mp4> --fps 6 [--crf 18] [--out report.json]

Requires ffmpeg and ffprobe on PATH (or --ffmpeg/--ffprobe).
"""

import argparse
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

EXTS = {".png", ".jpg", ".jpeg", ".webp"}


def find_frames(folder: Path) -> list[Path]:
    return sorted(p for p in folder.iterdir() if p.suffix.lower() in EXTS)


def detect_pattern(files: list[Path]) -> dict | None:
    """Return an ffmpeg -i pattern when the numbers are contiguous."""
    m = re.match(r"^(.*?)(\d+)(\.[^.]+)$", files[0].name)
    if not m:
        return None
    prefix, number, ext = m.group(1), m.group(2), m.group(3)
    start = int(number)
    for i, path in enumerate(files):
        mm = re.match(r"^(.*?)(\d+)(\.[^.]+)$", path.name)
        if not mm:
            return None
        if (mm.group(1), mm.group(3)) != (prefix, ext):
            return None
        if int(mm.group(2)) != start + i:
            return None
    pattern = files[0].parent.as_posix() + "/" + prefix + f"%0{len(number)}d" + ext
    return {"pattern": pattern, "start": start}


def run(cmd: list[str]) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)


def probe(ffprobe: str, path: Path) -> dict:
    result = run([
        ffprobe, "-v", "error", "-select_streams", "v:0",
        "-count_frames", "-show_entries",
        "stream=nb_read_frames,width,height,avg_frame_rate",
        "-show_entries", "format=duration", "-of", "json", str(path),
    ])
    if result.returncode != 0:
        raise SystemExit(result.stdout.decode("utf-8", "replace"))
    data = json.loads(result.stdout.decode("utf-8", "replace"))
    stream = (data.get("streams") or [{}])[0]
    fmt = data.get("format") or {}
    return {
        "width": int(stream.get("width", 0)),
        "height": int(stream.get("height", 0)),
        "frames": int(stream.get("nb_read_frames", 0) or 0),
        "avg_frame_rate": stream.get("avg_frame_rate", ""),
        "duration": round(float(fmt.get("duration", 0) or 0), 3),
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("frames", type=Path)
    ap.add_argument("output", type=Path)
    ap.add_argument("--fps", type=float, required=True)
    ap.add_argument("--crf", type=int, default=18)
    ap.add_argument("--preset", default="medium")
    ap.add_argument("--ffmpeg", default="ffmpeg")
    ap.add_argument("--ffprobe", default="ffprobe")
    ap.add_argument("--out", type=Path, default=None)
    args = ap.parse_args()

    files = find_frames(args.frames)
    report = {
        "type": "clip.encode",
        "input": {"frames": len(files), "fps": args.fps},
        "output": {"file": str(args.output), "bytes": None, "sha256": None},
        "probe": {},
        "verdict": "",
        "errors": [],
    }

    if not files:
        report["errors"].append("no frames found")
        report["verdict"] = "失敗"
        return finish(report, args.out)

    detected = detect_pattern(files)
    if detected is None:
        report["errors"].append("frame numbering is not contiguous; rename frames first")
        report["verdict"] = "失敗"
        return finish(report, args.out)

    args.output.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        args.ffmpeg, "-y", "-hide_banner", "-loglevel", "error",
        "-framerate", str(args.fps), "-start_number", str(detected["start"]),
        "-i", detected["pattern"],
        "-c:v", "libx264", "-pix_fmt", "yuv420p",
        "-crf", str(args.crf), "-preset", args.preset,
        "-movflags", "+faststart", str(args.output),
    ]
    result = run(cmd)
    if result.returncode != 0:
        report["errors"].append(result.stdout.decode("utf-8", "replace")[-2000:])
        report["verdict"] = "失敗"
        return finish(report, args.out)

    data = args.output.read_bytes()
    report["output"]["bytes"] = len(data)
    report["output"]["sha256"] = hashlib.sha256(data).hexdigest()
    report["probe"] = probe(args.ffprobe, args.output)

    expected_duration = len(files) / args.fps
    if report["probe"]["frames"] != len(files):
        report["errors"].append(
            f"frame count {report['probe']['frames']} != {len(files)}")
    if abs(report["probe"]["duration"] - expected_duration) > 0.15:
        report["errors"].append(
            f"duration {report['probe']['duration']} != {expected_duration:.3f}")
    if report["probe"]["width"] % 2 or report["probe"]["height"] % 2:
        report["errors"].append("odd dimensions are not compatible with yuv420p")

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
