#!/usr/bin/env python3
"""Compose one shot (2.5D from a still) and verify it end to end.

A shot is described by a spec file so the whole thing is repeatable:

    EXP-01/Shots/S04.json
    {
      "shot": "S04",
      "source": "Assets/Scenes/Candidates/SCENE-03-clean-v1.png",
      "crop": [1240, 150, 400, 225],       // pixels, omit for the full frame
      "clip": { "fps": 12, "duration": 3.0, "zoom": 1.08 },
      "expect": { "width": 640, "height": 360 },
      "output": "Outputs/Video/S04/S04_2.5d_640x360_3s.mp4"
    }

Usage:
    python shot.py <spec.json> [--root <EXP-01>] [--dry-run] [--keep-frames]

Steps: crop the still -> kenburns -> encode + probe -> sequence QA -> manifest.json
"""

import argparse
import hashlib
import json
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
RENDER = TOOLS / "render_25d.py"
SEQUENCE_QA = TOOLS.parent / "qa" / "sequence_qa.py"


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def run_json(script: Path, args: list[str], report_path: Path) -> dict:
    """Run a helper tool and read its JSON report from disk (stdout may be mangled)."""
    result = subprocess.run([sys.executable, str(script), *args],
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    if report_path.is_file():
        return json.loads(report_path.read_text(encoding="utf-8"))
    return {"verdict": "失敗",
            "errors": [result.stdout.decode("utf-8", "replace")[-1500:]]}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("spec", type=Path)
    ap.add_argument("--root", type=Path, default=None)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--keep-frames", action="store_true")
    args = ap.parse_args()

    spec_path = args.spec.resolve()
    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    root = args.root or spec_path.parent.parent

    shot = spec["shot"]
    source = root / spec["source"]
    output = root / spec["output"]
    clip = {"fps": 12, "duration": 3.0, "zoom": 1.08, **spec.get("clip", {})}
    expect = spec.get("expect", {"width": 640, "height": 360})
    frames = max(2, round(clip["duration"] * clip["fps"]))

    print(f"[{shot}] source={source}")
    print(f"[{shot}] crop={spec.get('crop')} clip={clip} expect={expect} frames={frames}")
    print(f"[{shot}] output={output}")
    if args.dry_run:
        return 0

    if not source.is_file():
        print(f"[{shot}] source not found", file=sys.stderr)
        return 1

    work = output.parent
    still_dir = work / "_still"
    still_dir.mkdir(parents=True, exist_ok=True)

    # 1. crop the still (kept on disk so the framing is auditable)
    from PIL import Image  # local import: only needed here
    with Image.open(source) as im:
        image = im.convert("RGB")
        if spec.get("crop"):
            x, y, w, h = spec["crop"]
            # 超出邊界時 PIL 會用黑色補滿，導致成品底部出現黑邊；這裡直接擋下。
            if x < 0 or y < 0 or x + w > image.width or y + h > image.height:
                raise SystemExit(
                    f"[{shot}] crop {spec['crop']} exceeds source {image.width}x{image.height}")
            image = image.crop((x, y, x + w, y + h))
        still = still_dir / f"{shot}_still.png"
        image.save(still)

    # 2. render -> mp4（Python 子像素抽樣；不用 ffmpeg zoompan，因為它會把 x/y 取整造成抖動）
    output.parent.mkdir(parents=True, exist_ok=True)
    kb_report = work / "_render.json"
    kb_args = [
        str(still), str(output),
        "--fps", str(clip["fps"]), "--duration", str(clip["duration"]),
        "--width", str(expect["width"]), "--height", str(expect["height"]),
        "--out", str(kb_report),
    ]
    if "zoomFrom" in clip or "zoomTo" in clip:
        kb_args += ["--zoom-from", str(clip.get("zoomFrom", 1.0)),
                    "--zoom-to", str(clip.get("zoomTo", 1.08))]
    else:
        kb_args += ["--zoom", str(clip.get("zoom", 1.08))]
    if clip.get("pan"):
        kb_args += ["--pan", *[str(v) for v in clip["pan"]]]
    if clip.get("ease"):
        kb_args += ["--ease"]
    kb = run_json(RENDER, kb_args, kb_report)
    if kb.get("verdict") != "通過":
        print(json.dumps(kb, ensure_ascii=False, indent=2))
        return 1

    # 3. sequence QA on the decoded frames
    frame_dir = work / "_qa_frames"
    if frame_dir.exists():
        shutil.rmtree(frame_dir)
    frame_dir.mkdir(parents=True)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(output),
                    str(frame_dir / "f%04d.png")], check=True)
    qa_report = work / "_qa.json"
    qa = run_json(SEQUENCE_QA, [
        str(frame_dir),
        "--expect-width", str(expect["width"]),
        "--expect-height", str(expect["height"]),
        "--expect-frames", str(frames),
        "--out", str(qa_report),
    ], qa_report)

    # 4. manifest
    verdict = "通過"
    problems = []
    if qa.get("errors"):
        verdict = "失敗"
        problems.extend(qa["errors"])
    if qa.get("blank_frames"):
        verdict = "失敗"
        problems.append(f"blank frames: {qa['blank_frames']}")
    border = qa.get("black_border") or {}
    if max(border.values() or [0]) > 4:
        verdict = "失敗"
        problems.append(f"black border detected: {border}")

    manifest = {
        "shot": shot,
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "tool": "Studio/Tools/clip/shot.py",
        "spec": spec,
        "source": {"path": spec["source"], "sha256": sha256(source)},
        "clip": {**clip, "frames": frames},
        "output": {"file": spec["output"], "bytes": output.stat().st_size,
                   "sha256": sha256(output)},
        "probe": kb.get("probe", {}),
        "qa": qa,
        "verdict": verdict,
        "errors": problems,
    }
    (work / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    if not args.keep_frames:
        shutil.rmtree(frame_dir)
        kb_report.unlink(missing_ok=True)
        qa_report.unlink(missing_ok=True)

    print(json.dumps({"shot": shot, "verdict": verdict, "probe": manifest["probe"],
                      "mean_abs_diff": qa.get("mean_abs_diff"),
                      "max_abs_diff": qa.get("max_abs_diff"),
                      "errors": problems}, ensure_ascii=False))
    return 0 if verdict == "通過" else 1


if __name__ == "__main__":
    sys.exit(main())
