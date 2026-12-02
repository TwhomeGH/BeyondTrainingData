#!/usr/bin/env python3
"""Submit a ComfyUI API-format workflow, wait for it, and download the images.

    python comfy_run.py workflow.json \
        --set 2.image=scene.png --set 6.seed=123 --set 9.filename_prefix=S01 \
        --out out.png [--server 127.0.0.1:8188] [--timeout 900]

Prints one JSON line: prompt id, files, elapsed seconds, peak VRAM used (MiB).

The workflow must be in API format (POSTable to /prompt), which is what
Studio/Workflows/ComfyUI/ stores.
"""

import argparse
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path


def api(server: str, path: str, payload: dict | None = None, timeout: float = 30):
    url = f"http://{server}{path}"
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data,
                                 headers={"Content-Type": "application/json"} if data else {})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = resp.read()
    except urllib.error.HTTPError as exc:
        # ComfyUI returns the validation details in the body; surface them instead of "400".
        detail = exc.read().decode("utf-8", "replace")[:2000]
        raise SystemExit(f"HTTP {exc.code} from {path}: {detail}") from exc
    return json.loads(body) if body else {}


def vram_used(server: str) -> int:
    try:
        stats = api(server, "/system_stats", timeout=5)
    except Exception:  # noqa: BLE001 - sampling must never break the run
        return 0
    devices = stats.get("devices") or []
    if not devices:
        return 0
    total = devices[0].get("vram_total", 0)
    free = devices[0].get("vram_free", 0)
    return max(0, (total - free) // (1024 * 1024))


def coerce(raw: str):
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return raw


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("workflow", type=Path)
    ap.add_argument("--set", action="append", default=[], metavar="NODE.FIELD=VALUE")
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--server", default="127.0.0.1:8188")
    ap.add_argument("--timeout", type=float, default=900)
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    prompt = json.loads(args.workflow.read_text(encoding="utf-8"))
    if "prompt" in prompt and len(prompt) == 1:
        prompt = prompt["prompt"]

    for item in args.set:
        target, _, raw = item.partition("=")
        node, _, field = target.partition(".")
        if node not in prompt:
            raise SystemExit(f"unknown node id: {node}")
        if field not in prompt[node].get("inputs", {}):
            raise SystemExit(f"unknown field on node {node}: {field}")
        prompt[node]["inputs"][field] = coerce(raw)

    if args.dry_run:
        print(json.dumps(prompt, ensure_ascii=False))
        return 0

    started = time.time()
    queued = api(args.server, "/prompt", {"prompt": prompt})
    prompt_id = queued.get("prompt_id")
    if not prompt_id:
        raise SystemExit(f"queue rejected: {json.dumps(queued, ensure_ascii=False)}")

    peak = 0
    history = {}
    while time.time() - started < args.timeout:
        peak = max(peak, vram_used(args.server))
        try:
            history = api(args.server, f"/history/{prompt_id}", timeout=10)
        except Exception:  # noqa: BLE001 - transient while the server is busy
            history = {}
        if prompt_id in history:
            break
        time.sleep(1.0)
    else:
        raise SystemExit(f"timeout after {args.timeout}s (peak VRAM {peak} MiB)")

    entry = history[prompt_id]
    status = entry.get("status", {})
    if status.get("status_str") == "error":
        raise SystemExit(f"execution error: {json.dumps(status, ensure_ascii=False)[:1500]}")

    args.out.parent.mkdir(parents=True, exist_ok=True)
    files = []
    images = [img for out in entry.get("outputs", {}).values() for img in out.get("images", [])]
    for index, image in enumerate(images):
        query = urllib.parse.urlencode({
            "filename": image["filename"],
            "subfolder": image.get("subfolder", ""),
            "type": image.get("type", "output"),
        })
        with urllib.request.urlopen(f"http://{args.server}/view?{query}", timeout=60) as resp:
            data = resp.read()
        target = args.out if index == 0 else args.out.with_name(
            f"{args.out.stem}_{index}{args.out.suffix}")
        target.write_bytes(data)
        files.append({"file": str(target), "bytes": len(data)})

    print(json.dumps({
        "prompt_id": prompt_id,
        "files": files,
        "elapsed_seconds": round(time.time() - started, 1),
        "peak_vram_mib": peak,
    }, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
