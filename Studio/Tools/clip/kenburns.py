#!/usr/bin/env python3
"""Turn a single still into a slow push-in / pull-out clip (2.5D).

No model involved: the source is upscaled with Lanczos, a shrinking window is
cropped per frame, then scaled to the delivery size. Deterministic and cheap.

Usage:
  python kenburns.py still.png out.mp4 --fps 6 --duration 2.33 [--zoom 1.08]

Contract: `clip.kenburns` in Studio/Tools/qa/CONTRACT.md.
"""

import argparse
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from clip_encode import probe, run  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("image", type=Path)
    ap.add_argument("output", type=Path)
    ap.add_argument("--fps", type=float, required=True)
    ap.add_argument("--duration", type=float, required=True)
    ap.add_argument("--zoom", type=float, default=None,
                    help="推近倍率（拉遠改用 --zoom-from/--zoom-to）")
    ap.add_argument("--zoom-from", type=float, default=1.0)
    ap.add_argument("--zoom-to", type=float, default=None)
    ap.add_argument("--pan", type=float, nargs=4, default=[0.5, 0.5, 0.5, 0.5],
                    metavar=("CX0", "CY0", "CX1", "CY1"),
                    help="取景中心由 (cx0,cy0) 移到 (cx1,cy1)，單位為畫面比例")
    ap.add_argument("--width", type=int, default=None)
    ap.add_argument("--height", type=int, default=None)
    ap.add_argument("--crf", type=int, default=18)
    ap.add_argument("--ffmpeg", default="ffmpeg")
    ap.add_argument("--ffprobe", default="ffprobe")
    ap.add_argument("--out", type=Path, default=None)
    args = ap.parse_args()

    zoom_from = args.zoom_from
    zoom_to = args.zoom_to if args.zoom_to is not None else (
        args.zoom if args.zoom is not None else 1.08)

    frames = max(2, round(args.duration * args.fps))
    report = {
        "type": "clip.kenburns",
        "input": {"image": str(args.image), "frames": frames,
                  "fps": args.fps, "duration": args.duration,
                  "zoom_from": zoom_from, "zoom_to": zoom_to, "pan": args.pan},
        "output": {"file": str(args.output), "bytes": None, "sha256": None},
        "notes": [],
        "probe": {},
        "verdict": "",
        "errors": [],
    }

    if not args.image.is_file():
        report["errors"].append("source image not found")
        report["verdict"] = "失敗"
        return finish(report, args.out)

    if args.width is None or args.height is None:
        from PIL import Image  # local import: only needed for size detection
        with Image.open(args.image) as im:
            width, height = im.size
    else:
        width, height = args.width, args.height

    # yuv420p 不接受奇數尺寸；自動降一像素並在報告中註明，避免丟出難讀的編碼器錯誤。
    size_note = None
    if width % 2 or height % 2:
        size_note = f"output size {width}x{height} rounded down to "
        width -= width % 2
        height -= height % 2
        size_note += f"{width}x{height} (yuv420p requires even dimensions)"
    if size_note:
        report["notes"].append(size_note)

    # Upscale first so the zoom window always has enough pixels.
    up_w, up_h = width * 4, height * 4
    n_last = frames - 1
    # zoompan 的 `on` 是輸出影格序號；用 crop+n 不會逐幀變化（實測差値 0.01）。
    # 平移用取景中心比例 (cx, cy) 表示，0.5 = 置中；z 上升是推近，下降是拉遠。
    cx0, cy0, cx1, cy1 = args.pan
    zoom_expr = f"{zoom_from:.6f}+{zoom_to - zoom_from:.6f}*on/{n_last}"
    x_expr = f"(iw-iw/zoom)*({cx0:.4f}+{cx1 - cx0:.4f}*on/{n_last})"
    y_expr = f"(ih-ih/zoom)*({cy0:.4f}+{cy1 - cy0:.4f}*on/{n_last})"
    vf = (
        f"scale={up_w}:{up_h}:flags=lanczos,"
        f"zoompan=z='{zoom_expr}':x='{x_expr}':y='{y_expr}'"
        f":d=1:s={width}x{height}:fps={args.fps}"
    )

    args.output.parent.mkdir(parents=True, exist_ok=True)
    result = run([
        args.ffmpeg, "-y", "-hide_banner", "-loglevel", "error",
        "-loop", "1", "-framerate", str(args.fps), "-i", str(args.image),
        "-vf", vf, "-frames:v", str(frames),
        "-c:v", "libx264", "-pix_fmt", "yuv420p",
        "-crf", str(args.crf), "-movflags", "+faststart", str(args.output),
    ])
    if result.returncode != 0:
        report["errors"].append(result.stdout.decode("utf-8", "replace")[-2000:])
        report["verdict"] = "失敗"
        return finish(report, args.out)

    data = args.output.read_bytes()
    import hashlib
    report["output"]["bytes"] = len(data)
    report["output"]["sha256"] = hashlib.sha256(data).hexdigest()
    report["probe"] = probe(args.ffprobe, args.output)

    if report["probe"]["frames"] != frames:
        report["errors"].append(
            f"frame count {report['probe']['frames']} != {frames}")
    if abs(report["probe"]["duration"] - args.duration) > 0.2:
        report["errors"].append(
            f"duration {report['probe']['duration']} != {args.duration}")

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
