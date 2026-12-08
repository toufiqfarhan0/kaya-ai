"""Regression tests for packing-slip ORD vs SHIP column parsing in vision_extractor."""

from __future__ import annotations

import base64
import io
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from app.config import DATA_DIR, Settings
from app.extractors.vision_extractor import _parse_slip_lines_from_ocr, extract_delivery_observation


def _local_settings(tmp_path: Path) -> Settings:
    return Settings(
        mode="local",
        gemini_api_key=None,
        gemini_vision_model="gemini-3.5-flash-lite",
        gemini_audio_model="gemini-3.5-flash-lite",
        db_path=tmp_path / "test_vision.db",
        data_dir=DATA_DIR,
    )


def _load_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for candidate in ("arial.ttf", "DejaVuSans.ttf", "LiberationSans-Regular.ttf"):
        try:
            return ImageFont.truetype(candidate, size=size)
        except OSError:
            continue
    return ImageFont.load_default()


def _img_to_b64(img: Image.Image) -> str:
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def test_whitespace_multicolumn_ord_vs_ship_png(tmp_path: Path) -> None:
    """Synthetic whitespace multi-column packing slip extracts SHIP qty (not ORD) without duplicate lines."""
    img = Image.new("RGB", (1100, 560), (248, 246, 240))
    draw = ImageDraw.Draw(img)
    title_font = _load_font(30)
    body_font = _load_font(22)

    draw.rectangle([30, 30, 1070, 530], outline=(20, 20, 20), width=3)
    draw.text((60, 55), "BILL OF LADING / PACKING SLIP", fill=(20, 20, 20), font=title_font)
    draw.text((60, 105), "PO NUMBER: PO-8840   GATE B RECEIVING", fill=(20, 20, 20), font=body_font)
    draw.text((60, 145), "PROJECT: PROJ-PACIFIC-BIO  CARRIER: PACIFIC FREIGHT", fill=(40, 40, 40), font=body_font)
    draw.line([(45, 190), (1055, 190)], fill=(20, 20, 20), width=2)
    header = "LINE   SKU              DESCRIPTION                             ORD   SHIP"
    draw.text((60, 205), header, fill=(20, 20, 20), font=body_font)
    draw.line([(45, 240), (1055, 240)], fill=(80, 80, 80), width=1)

    # Row 1: ORD=3, SHIP=1
    draw.text((60, 270), "1", fill=(20, 20, 20), font=body_font)
    draw.text((130, 270), "AHU-39HQ-9X", fill=(20, 20, 20), font=body_font)
    draw.text((310, 270), "Carrier 39HQ Cleanroom AHU-9X", fill=(20, 20, 20), font=body_font)
    draw.text((710, 270), "3", fill=(20, 20, 20), font=body_font)
    draw.text((780, 270), "1", fill=(20, 20, 20), font=body_font)

    # Row 2: ORD=1, SHIP=1
    draw.text((60, 330), "2", fill=(20, 20, 20), font=body_font)
    draw.text((130, 330), "CH-HEX-9Y", fill=(20, 20, 20), font=body_font)
    draw.text((310, 330), "Plate Heat Exchanger Skid CH-9Y", fill=(20, 20, 20), font=body_font)
    draw.text((710, 330), "1", fill=(20, 20, 20), font=body_font)
    draw.text((780, 330), "1", fill=(20, 20, 20), font=body_font)

    draw.text((60, 415), "RECEIVING NOTE: 2 UNITS BACKORDERED ON TRUCK #408", fill=(150, 25, 25), font=body_font)

    obs = extract_delivery_observation(_local_settings(tmp_path), slip_image_path_or_b64=_img_to_b64(img))
    assert obs.po_id == "PO-8840"
    assert len(obs.lines) == 2

    line1, line2 = obs.lines
    assert line1.sku == "AHU-39HQ-9X"
    assert line1.asset_tag in (None, "AHU-9X")
    assert line1.delivered_qty == 1
    assert line2.sku == "CH-HEX-9Y"
    assert line2.asset_tag in (None, "CH-9Y")
    assert line2.delivered_qty == 1


def test_pipe_separated_slip_regression_png_and_fixture(tmp_path: Path) -> None:
    """Pipe-separated packing slips keep extracting exact delivered quantities."""
    img = Image.new("RGB", (820, 360), (248, 248, 248))
    draw = ImageDraw.Draw(img)
    body_font = _load_font(24)

    draw.text((40, 40), "PO NUMBER: PO-4422", fill=(20, 20, 20), font=body_font)
    draw.text((40, 100), "LINE | TAG | DELIVERED | UNIT", fill=(20, 20, 20), font=body_font)
    draw.text((40, 160), "1 | LP-2A | 1 | EA", fill=(20, 20, 20), font=body_font)
    draw.text((40, 220), "2 | LUG-KIT-400A | 4 | KIT", fill=(20, 20, 20), font=body_font)

    obs = extract_delivery_observation(_local_settings(tmp_path), slip_image_path_or_b64=_img_to_b64(img))
    assert obs.po_id == "PO-4422"
    by_tag = {line.asset_tag: line.delivered_qty for line in obs.lines}
    assert by_tag.get("LP-2A") == 1
    assert by_tag.get("LUG-KIT-400A") == 4

    fixture_obs = extract_delivery_observation(
        _local_settings(tmp_path),
        slip_image_path_or_b64=str(DATA_DIR / "fixtures" / "po4422_slip_short.png"),
    )
    assert fixture_obs.po_id == "PO-4422"
    fixture_by_tag = {line.asset_tag: line.delivered_qty for line in fixture_obs.lines}
    assert fixture_by_tag == {"LP-2A": 1, "LP-2B": 1, "LUG-KIT-400A": 4}


def test_parse_slip_lines_from_ocr_multibox_inline_and_currency_cases() -> None:
    """Direct unit tests for multi-box y-rows, inline rows, text-only fallback, and currency filtering."""
    texts = [
        "LINE",
        "SKU",
        "DESCRIPTION",
        "ORD SHIP",
        "1",
        "AHU-39HQ-9X",
        "Carrier 39HQ Cleanroom AHU-9X",
        "3",
        "1",
        "2",
        "CH-HEX-9Y",
        "Plate Heat Exchanger Skid CH-9Y",
        "1",
        "1",
    ]
    bboxes = [
        "bbox [69, 246, 123, 268]: 'LINE' (ocr=0.99)",
        "bbox [132, 246, 186, 268]: 'SKU' (ocr=1.00)",
        "bbox [256, 245, 409, 269]: 'DESCRIPTION' (ocr=1.00)",
        "bbox [549, 244, 673, 271]: 'ORD SHIP' (ocr=0.96)",
        "bbox [69, 319, 86, 338]: '1' (ocr=0.97)",
        "bbox [125, 317, 285, 339]: 'AHU-39HQ-9X' (ocr=1.00)",
        "bbox [308, 316, 670, 341]: 'Carrier 39HQ Cleanroom AHU-9X' (ocr=0.98)",
        "bbox [708, 318, 724, 339]: '3' (ocr=1.00)",
        "bbox [758, 318, 770, 339]: '1' (ocr=0.99)",
        "bbox [69, 378, 85, 400]: '2' (ocr=1.00)",
        "bbox [124, 377, 255, 401]: 'CH-HEX-9Y' (ocr=1.00)",
        "bbox [293, 375, 665, 404]: 'Plate Heat Exchanger Skid CH-9Y' (ocr=0.99)",
        "bbox [686, 378, 697, 398]: '1' (ocr=1.00)",
        "bbox [734, 378, 745, 398]: '1' (ocr=1.00)",
    ]
    lines, _ = _parse_slip_lines_from_ocr(texts, bboxes)
    assert len(lines) == 2
    assert (lines[0].sku, lines[0].asset_tag, lines[0].delivered_qty) == ("AHU-39HQ-9X", "AHU-9X", 1)
    assert (lines[1].sku, lines[1].asset_tag, lines[1].delivered_qty) == ("CH-HEX-9Y", "CH-9Y", 1)

    # Inline single-line row and text-only fallback (no bboxes)
    inline_lines, _ = _parse_slip_lines_from_ocr(
        [
            "1 AHU-39HQ-9X Carrier 39HQ Cleanroom AHU-9X 3 1",
            "2",
            "CH-HEX-9Y",
            "Plate Heat Exchanger Skid CH-9Y",
            "1",
            "1",
        ],
        [],
    )
    assert len(inline_lines) == 2
    assert inline_lines[0].delivered_qty == 1
    assert inline_lines[1].delivered_qty == 1

    # Currency / percentage / #ref values must not be treated as shipped qty; QTY | UNIT_PRICE picks QTY
    price_lines, _ = _parse_slip_lines_from_ocr(
        [
            "SKU | QTY | UNIT_PRICE",
            "LP-2A | 2 | $12.00 | 50% | #408",
            "LUG-KIT-400A | 4 | 250",
        ],
        [],
    )
    assert [(ln.asset_tag, ln.delivered_qty) for ln in price_lines] == [
        ("LP-2A", 2),
        ("LUG-KIT-400A", 4),
    ]
