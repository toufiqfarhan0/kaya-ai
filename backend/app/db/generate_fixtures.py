"""Generate deterministic synthetic multimodal fixtures (PNGs + WAV) for Project Horizon."""

from __future__ import annotations

import json
import math
import struct
import wave
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

from app.config import DATA_DIR


def _load_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for candidate in ("arial.ttf", "DejaVuSansMono.ttf", "consola.ttf"):
        try:
            return ImageFont.truetype(candidate, size=size)
        except OSError:
            continue
    return ImageFont.load_default()


def _make_nameplate_card(
    out_path: Path,
    title: str,
    lines: list[str],
    zone_placard: str,
    accent: tuple[int, int, int],
    blur: bool = False,
) -> None:
    img = Image.new("RGB", (960, 600), (24, 34, 48))
    draw = ImageDraw.Draw(img)
    font_lg = _load_font(34)
    font_md = _load_font(26)
    font_sm = _load_font(22)

    # Room / Zone placard at top
    draw.rectangle((40, 30, 920, 115), fill=(14, 58, 94), outline=accent, width=3)
    draw.text((64, 54), zone_placard, fill=(255, 209, 102), font=font_lg)

    # Metallic OEM nameplate card
    draw.rectangle((60, 155, 900, 545), fill=(235, 240, 245), outline=(90, 105, 120), width=4)
    draw.rectangle((60, 155, 900, 215), fill=(15, 23, 42))
    draw.text((84, 170), title, fill=(255, 255, 255), font=font_md)

    y = 245
    for line in lines:
        draw.text((88, y), line, fill=(15, 23, 42), font=font_md)
        y += 52

    draw.text((88, 495), "SYNTHETIC DEMO FIXTURE - ZERO PII", fill=(90, 105, 120), font=font_sm)

    if blur:
        # Heavy optical blur + glare wash to trigger AMBIGUOUS_HANDOFF
        img = img.filter(ImageFilter.GaussianBlur(radius=9.5))
        overlay = Image.new("RGB", img.size, (245, 248, 255))
        img = Image.blend(img, overlay, alpha=0.52)

    img.save(out_path, format="PNG")


def _make_packing_slip(out_path: Path) -> None:
    img = Image.new("RGB", (960, 720), (252, 252, 250))
    draw = ImageDraw.Draw(img)
    font_lg = _load_font(30)
    font_md = _load_font(22)
    font_sm = _load_font(18)

    draw.rectangle((35, 30, 925, 685), outline=(30, 41, 59), width=3)
    draw.text((60, 52), "SCHNEIDER ELECTRIC DISTRIBUTION - PACKING SLIP", fill=(15, 23, 42), font=font_lg)
    draw.text((60, 102), "PO NUMBER: PO-4422    GATE: GATE-B-RECEIVING", fill=(30, 64, 175), font=font_md)
    draw.text((60, 140), "DRIVER ID: DRIVER-07  DATE: 2026-12-03", fill=(71, 85, 105), font=font_sm)
    draw.line((55, 180, 905, 180), fill=(100, 116, 139), width=2)

    rows = [
        "LINE | SKU             | TAG          | DELIVERED | UNIT",
        "1    | SQD-NQ442L2C-A  | LP-2A        | 1         | EA",
        "2    | SQD-NQ442L2C-B  | LP-2B        | 1         | EA",
        "3    | SQD-NLK-400     | LUG-KIT-400A | 4         | KIT",
    ]
    y = 210
    for idx, row in enumerate(rows):
        color = (185, 28, 28) if idx == 3 else (15, 23, 42)
        draw.text((60, y), row, fill=color, font=font_md)
        y += 58

    draw.rectangle((60, 480, 900, 580), fill=(254, 242, 242), outline=(220, 38, 38), width=2)
    draw.text((80, 505), "NOTE: LUG-KIT-400A PALLET COUNTED 4 OF 6 ORDERED", fill=(185, 28, 28), font=font_md)
    draw.text((60, 630), "DO NOT SIGN BOL UNTIL RECONCILED AGAINST PO-4422", fill=(71, 85, 105), font=font_sm)
    img.save(out_path, format="PNG")


def _make_synthetic_wav_with_sidecar(wav_path: Path, sidecar_path: Path) -> None:
    """Write a clean 4-second synthetic tone-marker WAV + timestamped transcript sidecar."""
    sample_rate = 16000
    duration_sec = 4
    frames = bytearray()
    for i in range(sample_rate * duration_sec):
        # Soft 440Hz chime bursts at 0.2s, 1.5s, 2.8s (zero real human voiceprints)
        t = i / sample_rate
        envelope = 0.0
        for burst_start in (0.2, 1.5, 2.8):
            if burst_start <= t <= burst_start + 0.15:
                envelope = 0.15
        val = int(envelope * 32767 * math.sin(2 * math.pi * 440 * t))
        frames.extend(struct.pack("<h", val))

    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(bytes(frames))

    segments = [
        {
            "start_ms": 1000,
            "end_ms": 8000,
            "speaker": "SUPT-01",
            "text": "GEN-01 pad concrete at YARD-PAD-01 cured early, ready 1 day ahead of schedule.",
        },
        {
            "start_ms": 9000,
            "end_ms": 16500,
            "speaker": "SUPT-01",
            "text": "Level 2 HVAC ductwork and hangers on ACT-204 will slip 4 days waiting on HGR-L2-SET.",
        },
        {
            "start_ms": 17000,
            "end_ms": 24500,
            "speaker": "ELEC-LEAD-02",
            "text": "Schneider panel on Level 2 is missing its neutral lug kit.",
        },
    ]
    sidecar_path.write_text(json.dumps(segments, indent=2), encoding="utf-8")


def generate_all_fixtures(data_dir: Path = DATA_DIR) -> list[Path]:
    """Generate all 6 Project Horizon multimodal fixture files."""
    fixtures_dir = data_dir / "fixtures"
    fixtures_dir.mkdir(parents=True, exist_ok=True)

    outputs: list[Path] = []

    p1 = fixtures_dir / "ch4b_room302.png"
    _make_nameplate_card(
        p1,
        title="TRANE COMMERCIAL HVAC NAMEPLATE",
        lines=[
            "MODEL: Trane CGAM-120",
            "ASSET TAG: CH-4B",
            "SERIAL NO: U26K04812",
            "RATING: 480V 3-PHASE 60HZ",
        ],
        zone_placard="LOCATION: ROOM 302 | L3-PLANT-302",
        accent=(220, 38, 38),
    )
    outputs.append(p1)

    p2 = fixtures_dir / "gen01_yard.png"
    _make_nameplate_card(
        p2,
        title="CATERPILLAR POWER SYSTEMS NAMEPLATE",
        lines=[
            "MODEL: Caterpillar C32 1000kW",
            "ASSET TAG: GEN-01",
            "SERIAL NO: CAT32G77410",
            "RATING: 480V STANDBY",
        ],
        zone_placard="LOCATION: YARD-PAD-01 | NORTH PAD",
        accent=(16, 185, 129),
    )
    outputs.append(p2)

    p3 = fixtures_dir / "po4422_slip_short.png"
    _make_packing_slip(p3)
    outputs.append(p3)

    p4 = fixtures_dir / "glare_unreadable.png"
    _make_nameplate_card(
        p4,
        title="UNREADABLE GLARE NAMEPLATE",
        lines=[
            "MODEL: ????-???",
            "ASSET TAG: ????",
            "SERIAL NO: ********",
            "RATING: 480V",
        ],
        zone_placard="LOCATION: UNKNOWN ZONE",
        accent=(245, 158, 11),
        blur=True,
    )
    outputs.append(p4)

    p5 = fixtures_dir / "pmp999_unknown.png"
    _make_nameplate_card(
        p5,
        title="UNINDEXED PUMP NAMEPLATE",
        lines=[
            "MODEL: Grundfos CR95-UNINDEXED",
            "ASSET TAG: PMP-999",
            "SERIAL NO: UNK9990001",
            "RATING: 480V 3-PHASE",
        ],
        zone_placard="LOCATION: L3-PLANT-302",
        accent=(148, 163, 184),
    )
    outputs.append(p5)

    p6 = fixtures_dir / "sitewalk_memo.wav"
    p6_sidecar = fixtures_dir / "sitewalk_memo.segments.json"
    _make_synthetic_wav_with_sidecar(p6, p6_sidecar)
    outputs.extend([p6, p6_sidecar])

    return outputs


if __name__ == "__main__":
    created = generate_all_fixtures()
    print(f"Generated {len(created)} fixture files in {DATA_DIR / 'fixtures'}")
