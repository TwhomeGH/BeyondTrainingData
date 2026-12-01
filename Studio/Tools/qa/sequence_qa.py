#!/usr/bin/env python3
"""Sequence QA for rendered frame folders (Pillow only, no numpy).

Checks:
  - frame count and per-frame dimensions are consistent
  - temporal stability: mean absolute difference between consecutive frames
  - black / blank frames
  - frames whose jump exceeds a threshold

Usage:
  python sequence_qa.py <frames-dir> [--expect-width 640] [--expect-height 360]
                        [--expect-frames 14] [--max-diff 40] [--out report.json]

Exit code 0 when every hard check passes, 1 otherwise. The JSON report is
always written so a caller can inspect partial results.
"""

import argparse
import json
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageStat

EXTS = {".png", ".jpg", ".jpeg", ".webp"}


def mean_abs_diff(a: Image.Image, b: Image.Image) -> float:
    diff = ImageChops.difference(a.convert("RGB"), b.convert("RGB"))
    return sum(ImageStat.Stat(diff).mean) / 3.0


def is_blank(img: Image.Image, threshold: float = 3.0) -> bool:
    stat = ImageStat.Stat(img.convert("L"))
    return stat.stddev[0] < threshold


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("frames", type=Path)
    ap.add_argument("--expect-width", type=int, default=None)
    ap.add_argument("--expect-height", type=int, default=None)
    ap.add_argument("--expect-frames", type=int, default=None)
    ap.add_argument("--max-diff", type=float, default=None,
                    help="flag consecutive frames whose mean absolute diff exceeds this")
    ap.add_argument("--out", type=Path, default=None)
    args = ap.parse_args()

    files = sorted(p for p in args.frames.iterdir() if p.suffix.lower() in EXTS)
    report = {
        "frames": len(files),
        "spec": {"width": None, "height": None},
        "mean_abs_diff": None,
        "max_abs_diff": None,
        "per_frame_diff": [],
        "flagged_frames": [],
        "blank_frames": [],
        "errors": [],
    }

    if not files:
        report["errors"].append("no frames found")
        _write(report, args.out)
        return 1

    images = []
    for p in files:
        try:
            with Image.open(p) as im:
                im.load()
                images.append((p.name, im.copy()))
        except Exception as exc:  # noqa: BLE001
            report["errors"].append(f"{p.name}: {exc}")

    sizes = {im.size for _, im in images}
    if len(sizes) != 1:
        report["errors"].append(f"mixed frame sizes: {sorted(sizes)}")
    w, h = images[0][1].size
    report["spec"] = {"width": w, "height": h}

    if args.expect_width is not None and w != args.expect_width:
        report["errors"].append(f"width {w} != {args.expect_width}")
    if args.expect_height is not None and h != args.expect_height:
        report["errors"].append(f"height {h} != {args.expect_height}")
    if args.expect_frames is not None and len(images) != args.expect_frames:
        report["errors"].append(f"frame count {len(images)} != {args.expect_frames}")

    report["blank_frames"] = [name for name, im in images if is_blank(im)]

    diffs = []
    for i in range(1, len(images)):
        d = mean_abs_diff(images[i - 1][1], images[i][1])
        diffs.append(round(d, 2))
        if args.max_diff is not None and d > args.max_diff:
            report["flagged_frames"].append({"from": images[i - 1][0], "to": images[i][0],
                                             "diff": round(d, 2)})

    if diffs:
        report["per_frame_diff"] = diffs
        report["mean_abs_diff"] = round(sum(diffs) / len(diffs), 2)
        report["max_abs_diff"] = max(diffs)

    _write(report, args.out)
    print(json.dumps(report, ensure_ascii=False))
    return 0 if not report["errors"] else 1


def _write(report: dict, out: Path | None) -> None:
    if out:
        out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    sys.exit(main())
