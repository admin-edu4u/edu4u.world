#!/usr/bin/env python3
"""
Remove solid black backgrounds from Edu4u character avatars (transparent PNG).

Uses edge flood-fill so dark clothing stays intact. Cheaper than regenerating images.

From web/:
  python3 scripts/remove-character-backgrounds.py
  python3 scripts/remove-character-backgrounds.py --force
  python3 scripts/remove-character-backgrounds.py --only=medicine,law
  python3 scripts/remove-character-backgrounds.py --threshold=28 --feather=2
"""

from __future__ import annotations

import argparse
import io
import re
import sys
from collections import deque
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
CHAR_DIR = ROOT / "public" / "images" / "characters"
LEGACY_HASHED = re.compile(r"^character-(male|female)-[a-f0-9]{10,}\.", re.I)


def is_legacy_hashed_name(name: str) -> bool:
    return bool(LEGACY_HASHED.match(name))


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Make character avatar backgrounds transparent")
    p.add_argument("--dir", type=Path, default=CHAR_DIR, help="Image directory")
    p.add_argument("--force", action="store_true", help="Re-process even if already RGBA with alpha")
    p.add_argument("--only", default="", help="Comma-separated slug filters, e.g. medicine,law")
    p.add_argument("--threshold", type=int, default=24, help="Max RGB channel value treated as background")
    p.add_argument("--feather", type=int, default=2, help="Alpha feather radius in pixels")
    p.add_argument(
        "--include-legacy",
        action="store_true",
        help="Also process old hashed character-*-{hex}.jpg files (default: slug avatars only)",
    )
    p.add_argument("--dry-run", action="store_true")
    return p.parse_args()


def is_bg(px: tuple[int, int, int, int], threshold: int) -> bool:
    r, g, b, _a = px
    return r <= threshold and g <= threshold and b <= threshold


def already_transparent(img: Image.Image) -> bool:
    if img.mode != "RGBA":
        return False
    # Sample corners: if any corner alpha is already low, treat as processed.
    w, h = img.size
    for xy in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1), (w // 2, 0), (0, h // 2)):
        if img.getpixel(xy)[3] < 200:
            return True
    return False


def flood_background_mask(img: Image.Image, threshold: int) -> Image.Image:
    """Return L mask: 0 = background, 255 = keep."""
    rgba = img.convert("RGBA")
    w, h = rgba.size
    pixels = rgba.load()
    bg = [[False] * w for _ in range(h)]
    q: deque[tuple[int, int]] = deque()

    def try_push(x: int, y: int) -> None:
        if x < 0 or y < 0 or x >= w or y >= h or bg[y][x]:
            return
        if not is_bg(pixels[x, y], threshold):
            return
        bg[y][x] = True
        q.append((x, y))

    # Seed from all edge pixels that look like background.
    for x in range(w):
        try_push(x, 0)
        try_push(x, h - 1)
    for y in range(h):
        try_push(0, y)
        try_push(w - 1, y)

    while q:
        x, y = q.popleft()
        try_push(x - 1, y)
        try_push(x + 1, y)
        try_push(x, y - 1)
        try_push(x, y + 1)

    mask = Image.new("L", (w, h), 255)
    mp = mask.load()
    for y in range(h):
        for x in range(w):
            if bg[y][x]:
                mp[x, y] = 0
    return mask


def feather_mask(mask: Image.Image, radius: int) -> Image.Image:
    if radius <= 0:
        return mask
    # Box blur approximates soft edges cheaply without extra deps.
    return mask.filter(__import__("PIL.ImageFilter", fromlist=["BoxBlur"]).BoxBlur(radius))


def process_one(path: Path, threshold: int, feather: int, force: bool, dry_run: bool) -> tuple[str, Path]:
    img = Image.open(path)
    rgba = img.convert("RGBA")
    if not force and already_transparent(rgba):
        return "skip", path

    mask = flood_background_mask(img, threshold)
    mask = feather_mask(mask, feather)

    r, g, b, _old_a = rgba.split()
    out = Image.merge("RGBA", (r, g, b, mask))

    # Always persist as real PNG with alpha.
    out_path = path if path.suffix.lower() == ".png" else path.with_suffix(".png")
    if dry_run:
        return "dry", out_path

    buf = io.BytesIO()
    out.save(buf, format="PNG", optimize=True)
    out_path.write_bytes(buf.getvalue())
    return "ok", out_path


def main() -> int:
    args = parse_args()
    only = {s.strip().lower() for s in args.only.split(",") if s.strip()}
    paths = sorted(args.dir.glob("character-*.png")) + sorted(args.dir.glob("character-*.jpg"))
    # Prefer unique stems; png over jpg.
    by_stem: dict[str, Path] = {}
    for p in paths:
        if not args.include_legacy and is_legacy_hashed_name(p.name):
            continue
        if only and not any(token in p.stem.lower() for token in only):
            continue
        prev = by_stem.get(p.stem)
        if prev is None or p.suffix.lower() == ".png":
            by_stem[p.stem] = p

    if not by_stem:
        print(f"No character images in {args.dir}", file=sys.stderr)
        return 1

    counts = {"ok": 0, "skip": 0, "dry": 0, "fail": 0}
    for stem, path in sorted(by_stem.items()):
        try:
            status, out_path = process_one(path, args.threshold, args.feather, args.force, args.dry_run)
            counts[status] = counts.get(status, 0) + 1
            label = out_path.name if out_path == path else f"{path.name} -> {out_path.name}"
            print(f"{status} {label}")
        except Exception as err:  # noqa: BLE001
            counts["fail"] += 1
            print(f"fail {path.name}: {err}", file=sys.stderr)

    print(
        f"done ok={counts['ok']} skip={counts['skip']} dry={counts['dry']} fail={counts['fail']} dir={args.dir}"
    )
    return 1 if counts["fail"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
