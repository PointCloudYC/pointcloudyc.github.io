#!/usr/bin/env python3
"""Generate 360-degree 5x5 WebP orbit sprites, class highlight overlays, and metadata JSONs.

Reads paired 100-frame 960x540 RGB/GT turntable GIFs and render_manifest.json from a
caller-supplied --source-dir without touching the two existing showcase sheets
(gallery and tank) shared with the root homepage.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT_SCENES = ROOT / "industrial3d" / "assets" / "scenes"
OUT_HIGHLIGHTS = OUT_SCENES / "highlights"
OUT_DATA = ROOT / "industrial3d" / "data"

SHEET_W = 3200
SHEET_H = 1800
MIN_HIGHLIGHT_PIXELS = 15000
MAX_HIGHLIGHTS_PER_ROOM = 5


@dataclass(frozen=True)
class RoomSpec:
    slug: str
    name: str
    area: int
    area_label: str
    split: str
    split_badge: str
    stem_prefix: str
    initial_frame: int
    existing_highlights: tuple[str, ...] = ()
    scan_note: str = ""


ROOMS: tuple[RoomSpec, ...] = (
    RoomSpec("gallery", "Service Gallery", 2, "Area 2", "train", "Train", "Area_2_service_gallery", 17, ("duct", "beam", "pipe")),
    RoomSpec("tank", "93m Tank Area", 3, "Area 3", "train", "Train", "Area_3_OGB_93m_Tank_Area", 6, ("tank", "beam", "pipe")),
    RoomSpec("sph", "SPH Pump Room", 12, "Area 12", "test", "Test", "Area_12_SPHRoom_1", 0),
    RoomSpec("psu", "93m PSU Room", 6, "Area 6", "test", "Test", "Area_6_OGB_93m_PSu_Rm", 0),
    RoomSpec("vspa1", "99.2m VSPA-1", 6, "Area 6", "test", "Test", "Area_6_OGB_99.2m_VSPA-1", 0),
    RoomSpec("chiller", "Chiller Room", 1, "Area 1", "train", "Train", "Area_1_ChillerRoom_1", 0, scan_note="Authentic BLK360 RGB captures dim plant lighting and dark metallic shadows; use Split or Class labels for fine fittings."),
    RoomSpec("corridor", "99.2m Corridor", 4, "Area 4", "train", "Train", "Area_4_99.2_corridor", 0),
    RoomSpec("ozone", "99.2m Ozone Gen.", 5, "Area 5", "train", "Train", "Area_5_OGB_99.2m_Ozone_Generation_Room", 0),
    RoomSpec("o2-rm1", "O2 Compressor Rm 1", 7, "Area 7", "train", "Train", "Area_7_OGB_93m_Oxygen_compressor_Rm1", 0),
    RoomSpec("o2-rm2", "O2 Compressor Rm 2", 7, "Area 7", "train", "Train", "Area_7_OGB_93m_Oxygen_compressor_Rm2", 0),
    RoomSpec("instrument", "Instrument Room", 8, "Area 8", "train", "Train", "Area_8_99.2_instrument_room", 0),
    RoomSpec("vspa2", "99.2m VSPA-2", 8, "Area 8", "train", "Train", "Area_8_OGB_99.2m_VSPA-2", 0),
    RoomSpec("vspa3", "99.2m VSPA-3", 8, "Area 8", "train", "Train", "Area_8_OGB_99.2m_VSPA-3", 0),
    RoomSpec("vspa4", "99.2m VSPA-4", 8, "Area 8", "train", "Train", "Area_8_OGB_99.2m_VSPA-4", 0),
    RoomSpec("vspa5", "99.2m VSPA-5", 8, "Area 8", "train", "Train", "Area_8_OGB_99.2m_VSPA-5", 0),
    RoomSpec("vspa6", "99.2m VSPA-6", 8, "Area 8", "train", "Train", "Area_8_OGB_99.2m_VSPA-6", 0),
    # Omitted until Area_9_OSCGRoom_1 is leveled to Z-up and re-rendered on GPU server
    # RoomSpec("oscg", "OSCG Room", 9, "Area 9", "train", "Train / Val", "Area_9_OSCGRoom_1", 0),
    RoomSpec("pbf1", "PBF2-1 Room", 10, "Area 10", "train", "Train", "Area_10_PBF21Room_1", 0),
    RoomSpec("pbf2", "PBF2-2 Room", 11, "Area 11", "train", "Train", "Area_11_PBF22Room_1", 0, scan_note="Authentic BLK360 RGB reflects industrial lighting color cast; switch to Split or Class labels to isolate beams and piping."),
    RoomSpec("wrt2", "WRT2 Room", 13, "Area 13", "train", "Train", "Area_13_WRT2Room_1", 18, scan_note="Authentic BLK360 RGB scan shows real under-beam shadows and low metallic contrast; switch to Split or Class labels to inspect occluded pipes and valves."),
)

# Verified HSV Hue bands in the rendered turntable GT colormap
HIGHLIGHT_CLASSES: tuple[dict[str, Any], ...] = (
    {"key": "duct", "label": "Ducts", "swatch": "#0000f1", "rgb": (0, 0, 241), "ranges": ((228.0, 252.0),)},
    {"key": "tank", "label": "Tanks", "swatch": "#f5bb00", "rgb": (245, 187, 0), "ranges": ((42.0, 56.0),)},
    {"key": "beam", "label": "Rectangular beams", "swatch": "#d6ec11", "rgb": (214, 236, 17), "ranges": ((60.0, 73.0),)},
    {"key": "pipe", "label": "Pipes", "swatch": "#74ef09", "rgb": (116, 239, 9), "ranges": ((85.0, 108.0),)},
    {"key": "ibeam", "label": "I-beams", "swatch": "#2fe173", "rgb": (47, 225, 115), "ranges": ((135.0, 155.0),)},
    {"key": "flange", "label": "Flanges", "swatch": "#02bfad", "rgb": (2, 191, 173), "ranges": ((163.0, 185.0),)},
    {"key": "elbow", "label": "Elbows", "swatch": "#018bd3", "rgb": (1, 139, 211), "ranges": ((192.0, 215.0),)},
    {"key": "valve", "label": "Valves", "swatch": "#ec0a08", "rgb": (236, 10, 8), "ranges": ((350.0, 360.0), (0.0, 15.0))},
)

TABLE6_CLASSES: list[dict[str, Any]] = [
    {"key": "RBeam", "abbr": "Rbm", "name": "Rectangular Beam", "tier": "head", "swatch": "swatch-rbeam", "hex": "#9bff00"},
    {"key": "Pipe", "abbr": "Pipe", "name": "Pipe", "tier": "head", "swatch": "swatch-pipe", "hex": "#07ff00"},
    {"key": "Duct", "abbr": "Dct", "name": "Duct", "tier": "head", "swatch": "swatch-duct", "hex": "#0000ff"},
    {"key": "Tank", "abbr": "Tank", "name": "Tank", "tier": "common", "swatch": "swatch-tank", "hex": "#ff8300"},
    {"key": "IBeam", "abbr": "Ibm", "name": "I-Beam", "tier": "common", "swatch": "swatch-ibeam", "hex": "#00ce1f"},
    {"key": "Flange", "abbr": "Flg", "name": "Flange", "tier": "tail", "swatch": "swatch-flange", "hex": "#00836a"},
    {"key": "Valve", "abbr": "Val", "name": "Valve", "tier": "tail", "swatch": "swatch-valve", "hex": "#ff0000"},
    {"key": "Elbow", "abbr": "Elb", "name": "Elbow", "tier": "tail", "swatch": "swatch-elbow", "hex": "#0039b4"},
    {"key": "Tee", "abbr": "Tee", "name": "Tee", "tier": "tail", "swatch": "swatch-tee", "hex": "#ff3900"},
    {"key": "Pump", "abbr": "Pmp", "name": "Pump", "tier": "tail", "swatch": "swatch-pump", "hex": "#52ff00"},
    {"key": "Reducer", "abbr": "Rdr", "name": "Reducer", "tier": "tail", "swatch": "swatch-reducer", "hex": "#e6ff00"},
    {"key": "Strainer", "abbr": "Str", "name": "Strainer", "tier": "tail", "swatch": "swatch-strainer", "hex": "#ffce00"},
]

# Exact per-area class counts (thousands of points) from Paper v2 Table 6
AREA_TABLE6: list[dict[str, Any]] = [
    {"area": 1, "name": "Chiller", "split": "train", "isVal": False, "rooms": 1, "countsK": {"RBeam": 5821, "Pipe": 22800, "Duct": 5311, "Tank": 0, "IBeam": 360, "Flange": 5150, "Valve": 1389, "Elbow": 2770, "Tee": 1252, "Pump": 1478, "Reducer": 29, "Strainer": 595}},
    {"area": 2, "name": "Service Gallery", "split": "train", "isVal": False, "rooms": 1, "countsK": {"RBeam": 25016, "Pipe": 18740, "Duct": 29443, "Tank": 0, "IBeam": 185, "Flange": 142, "Valve": 1743, "Elbow": 1432, "Tee": 2011, "Pump": 878, "Reducer": 3, "Strainer": 0}},
    {"area": 3, "name": "Tank Area", "split": "train", "isVal": False, "rooms": 1, "countsK": {"RBeam": 13340, "Pipe": 9738, "Duct": 0, "Tank": 37392, "IBeam": 0, "Flange": 558, "Valve": 148, "Elbow": 592, "Tee": 130, "Pump": 0, "Reducer": 27, "Strainer": 0}},
    {"area": 4, "name": "Corridor", "split": "train", "isVal": False, "rooms": 1, "countsK": {"RBeam": 22232, "Pipe": 5668, "Duct": 24007, "Tank": 240, "IBeam": 368, "Flange": 74, "Valve": 0, "Elbow": 145, "Tee": 47, "Pump": 0, "Reducer": 0, "Strainer": 0}},
    {"area": 5, "name": "Ozone Gen.", "split": "train", "isVal": False, "rooms": 1, "countsK": {"RBeam": 17204, "Pipe": 11609, "Duct": 17920, "Tank": 0, "IBeam": 0, "Flange": 774, "Valve": 300, "Elbow": 541, "Tee": 286, "Pump": 0, "Reducer": 176, "Strainer": 0}},
    {"area": 6, "name": "PSU / VSPA-1", "split": "test", "isVal": False, "rooms": 2, "countsK": {"RBeam": 25809, "Pipe": 6122, "Duct": 12819, "Tank": 0, "IBeam": 1907, "Flange": 131, "Valve": 1, "Elbow": 441, "Tee": 163, "Pump": 0, "Reducer": 0, "Strainer": 0}},
    {"area": 7, "name": "O2 Comp.", "split": "train", "isVal": False, "rooms": 2, "countsK": {"RBeam": 9836, "Pipe": 10764, "Duct": 6775, "Tank": 0, "IBeam": 2325, "Flange": 385, "Valve": 217, "Elbow": 372, "Tee": 97, "Pump": 0, "Reducer": 0, "Strainer": 53}},
    {"area": 8, "name": "Instr. & VSPA 2-6", "split": "train", "isVal": False, "rooms": 6, "countsK": {"RBeam": 26961, "Pipe": 10957, "Duct": 16824, "Tank": 3550, "IBeam": 8443, "Flange": 689, "Valve": 260, "Elbow": 1313, "Tee": 274, "Pump": 159, "Reducer": 6, "Strainer": 0}},
    {"area": 9, "name": "OSCG (Val)", "split": "train", "isVal": True, "rooms": 1, "countsK": {"RBeam": 2488, "Pipe": 5713, "Duct": 0, "Tank": 5456, "IBeam": 468, "Flange": 0, "Valve": 206, "Elbow": 348, "Tee": 123, "Pump": 280, "Reducer": 0, "Strainer": 41}},
    {"area": 10, "name": "PBF-1", "split": "train", "isVal": False, "rooms": 1, "countsK": {"RBeam": 4038, "Pipe": 26863, "Duct": 0, "Tank": 0, "IBeam": 11811, "Flange": 3369, "Valve": 3182, "Elbow": 868, "Tee": 1629, "Pump": 0, "Reducer": 338, "Strainer": 0}},
    {"area": 11, "name": "PBF-2", "split": "train", "isVal": False, "rooms": 1, "countsK": {"RBeam": 30862, "Pipe": 7843, "Duct": 3459, "Tank": 0, "IBeam": 5167, "Flange": 1029, "Valve": 160, "Elbow": 677, "Tee": 1017, "Pump": 0, "Reducer": 0, "Strainer": 0}},
    {"area": 12, "name": "SPH", "split": "test", "isVal": False, "rooms": 1, "countsK": {"RBeam": 9056, "Pipe": 8409, "Duct": 7943, "Tank": 1523, "IBeam": 3023, "Flange": 1824, "Valve": 2027, "Elbow": 405, "Tee": 363, "Pump": 2455, "Reducer": 240, "Strainer": 244}},
    {"area": 13, "name": "WRT2", "split": "train", "isVal": False, "rooms": 1, "countsK": {"RBeam": 7041, "Pipe": 3053, "Duct": 4785, "Tank": 0, "IBeam": 656, "Flange": 1365, "Valve": 1332, "Elbow": 139, "Tee": 536, "Pump": 837, "Reducer": 257, "Strainer": 0}},
]


def compute_hue_saturation(rgb_u8: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Return HSV hue [0, 360), saturation [0, 1], and value [0, 1] arrays."""
    rgb = rgb_u8.astype(np.float32) / 255.0
    mx = rgb.max(axis=2)
    mn = rgb.min(axis=2)
    d = mx - mn
    sat = np.where(mx > 0.0, d / mx, 0.0)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    d_safe = np.where(d > 0.0, d, 1.0)
    h = np.zeros_like(mx)
    mr = (mx == r) & (d > 0.0)
    mg = (mx == g) & (d > 0.0)
    mb = (mx == b) & (d > 0.0)
    h[mr] = (60.0 * ((g[mr] - b[mr]) / d_safe[mr]) + 360.0) % 360.0
    h[mg] = 60.0 * ((b[mg] - r[mg]) / d_safe[mg]) + 120.0
    h[mb] = 60.0 * ((r[mb] - g[mb]) / d_safe[mb]) + 240.0
    return h, sat, mx


def render_tile_png(gif_path: Path, out_png: Path) -> None:
    """Tile 25 evenly spaced frames (step 4 of 100) into a 3200x1800 PNG."""
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            str(gif_path),
            "-vf",
            "select='not(mod(n,4))',scale=640:360:flags=lanczos,tile=5x5",
            "-frames:v",
            "1",
            "-y",
            str(out_png),
        ],
        check=True,
    )


def encode_webp_lossy(png_path: Path, webp_path: Path, quality: int = 76) -> None:
    """Encode PNG sheet to WebP."""
    subprocess.run(
        ["cwebp", "-quiet", "-q", str(quality), "-m", "4", str(png_path), "-o", str(webp_path)],
        check=True,
    )


def extract_highlights(gt_png: Path, slug: str) -> list[str]:
    """Extract transparent RGBA class highlight sheets from a 3200x1800 GT sheet."""
    raw = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", str(gt_png), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    )
    rgb = np.frombuffer(raw, dtype=np.uint8).reshape(SHEET_H, SHEET_W, 3)
    h, sat, val = compute_hue_saturation(rgb)
    valid = (sat > 0.35) & (val > 0.25)

    candidates: list[tuple[int, dict[str, Any], np.ndarray]] = []
    for cls in HIGHLIGHT_CLASSES:
        hue_mask = np.zeros((SHEET_H, SHEET_W), dtype=bool)
        for lo, hi in cls["ranges"]:
            hue_mask |= (h >= lo) & (h <= hi)
        mask = valid & hue_mask
        cnt = int(mask.sum())
        if cnt >= MIN_HIGHLIGHT_PIXELS:
            candidates.append((cnt, cls, mask))

    candidates.sort(key=lambda item: item[0], reverse=True)
    selected = candidates[:MAX_HIGHLIGHTS_PER_ROOM]

    hl_dir = OUT_HIGHLIGHTS / slug
    if hl_dir.exists():
        shutil.rmtree(hl_dir)
    hl_dir.mkdir(parents=True, exist_ok=True)

    kept_keys: list[str] = []
    with tempfile.TemporaryDirectory() as td:
        for _cnt, cls, mask in selected:
            rgba = np.zeros((SHEET_H, SHEET_W, 4), dtype=np.uint8)
            r, g, b = cls["rgb"]
            rgba[mask] = [r, g, b, 255]
            tmp_png = Path(td) / f"{cls['key']}.png"
            out_webp = hl_dir / f"{cls['key']}.webp"
            subprocess.run(
                [
                    "ffmpeg",
                    "-v",
                    "error",
                    "-f",
                    "rawvideo",
                    "-pix_fmt",
                    "rgba",
                    "-s",
                    f"{SHEET_W}x{SHEET_H}",
                    "-i",
                    "-",
                    "-y",
                    str(tmp_png),
                ],
                input=rgba.tobytes(),
                check=True,
            )
            subprocess.run(
                ["cwebp", "-quiet", "-lossless", "-z", "6", str(tmp_png), "-o", str(out_webp)],
                check=True,
            )
            kept_keys.append(cls["key"])

    return kept_keys


def find_unique_stem_row(rows: list[dict[str, Any]], prefix: str) -> dict[str, Any]:
    """Return the single manifest entry whose stem begins with prefix."""
    matches = [row for row in rows if row["stem"].startswith(prefix)]
    if len(matches) != 1:
        raise RuntimeError(f"Expected 1 manifest entry for prefix {prefix!r}, found {len(matches)}")
    return matches[0]


def find_unique_gif(gifs_dir: Path, prefix: str, suffix: str) -> Path:
    """Return the single GIF path matching prefix and suffix."""
    matches = sorted(gifs_dir.glob(f"{prefix}*_{suffix}.gif"))
    if len(matches) != 1:
        raise FileNotFoundError(f"Expected 1 {suffix} GIF for prefix {prefix!r} in {gifs_dir}, found {len(matches)}")
    return matches[0]


def build_all(source_dir: Path) -> None:
    """Generate WebP sprite sheets, highlight masks, and scenes/areas JSON metadata."""
    gifs_dir = source_dir / "industrial3D_gifs"
    manifest_path = source_dir / "industrial3d_rooms" / "render_manifest.json"
    if not manifest_path.exists():
        raise FileNotFoundError(f"Missing manifest: {manifest_path}")
    manifest_rows = json.loads(manifest_path.read_text(encoding="utf-8"))

    OUT_SCENES.mkdir(parents=True, exist_ok=True)
    OUT_HIGHLIGHTS.mkdir(parents=True, exist_ok=True)
    OUT_DATA.mkdir(parents=True, exist_ok=True)

    total_rooms = len(ROOMS)
    scenes_payload_rooms: list[dict[str, Any]] = []

    for idx, room in enumerate(ROOMS, start=1):
        meta = find_unique_stem_row(manifest_rows, room.stem_prefix)
        n_pts = int(meta["n_pts"])
        max_dim = round(float(meta["max_dim"]), 2)

        if room.slug in {"gallery", "tank"}:
            highlights = list(room.existing_highlights)
            print(f"[{idx:02d}/{total_rooms:02d}] {room.slug:12s} (kept existing WebP sheets; highlights={highlights})")
        else:
            rgb_gif = find_unique_gif(gifs_dir, room.stem_prefix, "rgb")
            gt_gif = find_unique_gif(gifs_dir, room.stem_prefix, "gt")

            with tempfile.TemporaryDirectory() as td:
                rgb_png = Path(td) / f"{room.slug}-rgb.png"
                gt_png = Path(td) / f"{room.slug}-gt.png"
                render_tile_png(rgb_gif, rgb_png)
                render_tile_png(gt_gif, gt_png)
                encode_webp_lossy(rgb_png, OUT_SCENES / f"{room.slug}-rgb.webp", quality=76)
                encode_webp_lossy(gt_png, OUT_SCENES / f"{room.slug}-gt.webp", quality=76)
                highlights = extract_highlights(gt_png, room.slug)

            rgb_kb = (OUT_SCENES / f"{room.slug}-rgb.webp").stat().st_size / 1024
            gt_kb = (OUT_SCENES / f"{room.slug}-gt.webp").stat().st_size / 1024
            print(f"[{idx:02d}/{total_rooms:02d}] {room.slug:12s} rgb={rgb_kb:5.1f}KB gt={gt_kb:5.1f}KB highlights={highlights}")

        room_entry: dict[str, Any] = {
            "id": room.slug,
            "name": room.name,
            "area": room.area,
            "areaLabel": room.area_label,
            "split": room.split,
            "splitBadge": room.split_badge,
            "points": n_pts,
            "maxDim": max_dim,
            "initialFrame": room.initial_frame,
            "highlights": highlights,
        }
        if room.scan_note:
            room_entry["scanNote"] = room.scan_note
        scenes_payload_rooms.append(room_entry)

    classes_dict = {
        cls["key"]: {"label": cls["label"], "swatch": cls["swatch"]}
        for cls in HIGHLIGHT_CLASSES
    }
    scenes_json = {"classes": classes_dict, "rooms": scenes_payload_rooms}
    (OUT_DATA / "scenes.json").write_text(json.dumps(scenes_json, indent=2) + "\n", encoding="utf-8")

    areas_json = {
        "source": "arXiv:2603.28660v2 Table 6",
        "classes": TABLE6_CLASSES,
        "tiers": {
            "head": ["RBeam", "Pipe", "Duct"],
            "common": ["Tank", "IBeam"],
            "tail": ["Flange", "Valve", "Elbow", "Tee", "Pump", "Reducer", "Strainer"],
        },
        "areas": AREA_TABLE6,
    }
    (OUT_DATA / "areas.json").write_text(json.dumps(areas_json, indent=2) + "\n", encoding="utf-8")

    print("\nWrote industrial3d/data/scenes.json and industrial3d/data/areas.json")


def main() -> None:
    """Parse CLI arguments and run sprite sheet generation."""
    parser = argparse.ArgumentParser(description="Build Industrial3D scene sprite sheets and JSON metadata.")
    parser.add_argument(
        "--source-dir",
        type=Path,
        required=True,
        help="Path to turntable render directory containing industrial3D_gifs/ and industrial3d_rooms/render_manifest.json.",
    )
    args = parser.parse_args()
    build_all(args.source_dir.expanduser().resolve())


if __name__ == "__main__":
    main()
