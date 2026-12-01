#!/usr/bin/env python3
"""Single-frame QA (Pillow only).

Mirrors the OpenBuildNet `qa_frame_worker.py` contract so the two sides can be
compared one-to-one, but takes the expected size from arguments instead of
hard-coding 640x360.

Usage:
  python frame_qa.py frame.png [--expect-width 640] [--expect-height 360] [--out report.json]
"""

import argparse
import hashlib
import json
import sys
from pathlib import Path

from PIL import Image

MAX_PIXELS = 4_000_000


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("frame", type=Path)
    ap.add_argument("--expect-width", type=int, default=640)
    ap.add_argument("--expect-height", type=int, default=360)
    ap.add_argument("--out", type=Path, default=None)
    args = ap.parse_args()

    data = args.frame.read_bytes()
    digest = hashlib.sha256(data).hexdigest()

    with Image.open(args.frame) as image:
        if image.width * image.height > MAX_PIXELS:
            raise SystemExit("frame exceeds sample pixel limit")
        image.verify()
    with Image.open(args.frame) as image:
        image.load()
        actual = [image.width, image.height]

    expected = [args.expect_width, args.expect_height]
    report = {
        "sha256": digest,
        "expected": expected,
        "actual": actual,
        "verdict": "通過" if actual == expected else "素材尺寸不符",
    }

    if args.out:
        args.out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False))
    return 0 if actual == expected else 1


if __name__ == "__main__":
    sys.exit(main())
