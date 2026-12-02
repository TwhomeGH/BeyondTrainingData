#!/usr/bin/env python3
"""Draw an OpenPose-style skeleton so ControlNet can be told the pose.

The 18 keypoints follow the COCO order used by ControlNet openpose. Colors and
limb order mirror the reference renderer; ControlNet is tolerant but the
canonical scheme is the safest.

Usage:
    python pose_sketch.py --preset seated --size 640x360 --out pose.png
    python pose_sketch.py --points points.json --size 640x360 --out pose.png

points.json is {"0": [x, y], "1": [x, y], ...} in pixels of the given size.
"""

import argparse
import json
from pathlib import Path

from PIL import Image, ImageDraw

# Canonical limb order and colors (RGB).
LIMBS = [(1, 2), (1, 5), (2, 3), (3, 4), (5, 6), (6, 7), (1, 8), (8, 9),
         (9, 10), (1, 11), (11, 12), (12, 13), (1, 0), (0, 14), (14, 16),
         (0, 15), (15, 17)]
COLORS = [(255, 0, 0), (255, 85, 0), (255, 170, 0), (255, 255, 0),
          (170, 255, 0), (85, 255, 0), (0, 255, 0), (0, 255, 85),
          (0, 255, 170), (0, 255, 255), (0, 170, 255), (0, 85, 255),
          (0, 0, 255), (85, 0, 255), (170, 0, 255), (255, 0, 255),
          (255, 0, 170)]

# Presets are expressed in 640x360 space and scaled to the requested size.
PRESETS = {
    # Seated adult on a sofa, front three-quarter, knees together, hands on lap.
    "seated": {
        0: (250, 118),   # nose
        1: (250, 148),   # neck
        2: (228, 153),   # right shoulder
        3: (216, 184),   # right elbow
        4: (238, 206),   # right wrist (on lap)
        5: (272, 153),   # left shoulder
        6: (286, 184),   # left elbow
        7: (264, 206),   # left wrist (on lap)
        8: (240, 232),   # right hip
        9: (236, 270),   # right knee
        10: (234, 298),  # right ankle
        11: (262, 232),  # left hip
        12: (266, 270),  # left knee
        13: (268, 298),  # left ankle
        14: (242, 114),  # right eye
        15: (258, 114),  # left eye
        16: (232, 119),  # right ear
        17: (268, 119),  # left ear
    },
    # Standing, three-quarter, for "leaving the desk" style shots.
    "standing": {
        0: (320, 70), 1: (320, 104), 2: (292, 110), 3: (284, 158),
        4: (282, 206), 5: (348, 110), 6: (356, 158), 7: (358, 206),
        8: (306, 210), 9: (304, 280), 10: (302, 348),
        11: (336, 210), 12: (338, 280), 13: (340, 348),
        14: (310, 66), 15: (330, 66), 16: (300, 72), 17: (340, 72),
    },
}


def render(points: dict, width: int, height: int, scale: float = 1.0,
           offset: tuple[int, int] = (0, 0), stick: int = 4) -> Image.Image:
    img = Image.new("RGB", (width, height), (0, 0, 0))
    draw = ImageDraw.Draw(img)
    scaled = {}
    for key, (x, y) in points.items():
        scaled[int(key)] = ((x * scale) + offset[0], (y * scale) + offset[1])

    for (a, b), color in zip(LIMBS, COLORS):
        if a in scaled and b in scaled:
            draw.line([scaled[a], scaled[b]], fill=color, width=stick)
    for key, position in scaled.items():
        radius = stick + 2
        draw.ellipse([position[0] - radius, position[1] - radius,
                      position[0] + radius, position[1] + radius], fill=(255, 255, 255))
    return img


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--preset", choices=sorted(PRESETS), default=None)
    ap.add_argument("--points", type=Path, default=None)
    ap.add_argument("--size", default="640x360")
    ap.add_argument("--scale", type=float, default=1.0)
    ap.add_argument("--offset", type=int, nargs=2, default=[0, 0])
    ap.add_argument("--stick", type=int, default=4)
    ap.add_argument("--out", type=Path, required=True)
    args = ap.parse_args()

    if args.points:
        raw = json.loads(args.points.read_text(encoding="utf-8"))
        points = {int(k): tuple(v) for k, v in raw.items()}
    elif args.preset:
        points = PRESETS[args.preset]
    else:
        raise SystemExit("--preset or --points is required")

    width, height = (int(v) for v in args.size.lower().split("x"))
    args.out.parent.mkdir(parents=True, exist_ok=True)
    render(points, width, height, args.scale, tuple(args.offset), args.stick).save(args.out)
    print(json.dumps({"file": str(args.out), "size": [width, height],
                      "points": len(points)}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
