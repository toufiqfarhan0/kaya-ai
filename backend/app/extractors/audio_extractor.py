"""Timestamped site-walk audio extractor supporting sidecar WAVs and Gemini Audio."""

from __future__ import annotations

import base64
import binascii
import io
import json
import logging
import wave
from typing import Any

from app.config import MAX_AUDIO_BYTES, PayloadTooLargeError, Settings, resolve_safe_fixture_path
from app.engine.sitewalk_mapper import AudioObservation, TranscriptSegment

logger = logging.getLogger("sitelens.audio")


def _validate_wav_bytes(raw: bytes) -> None:
    """Require valid RIFF/WAVE container magic bytes and parseable WAV header."""
    if len(raw) < 12 or raw[:4] != b"RIFF" or raw[8:12] != b"WAVE":
        raise ValueError("Unsupported audio format; upload a valid RIFF/WAVE (.wav) recording.")
    try:
        with wave.open(io.BytesIO(raw), "rb") as wf:
            if wf.getnchannels() <= 0 or wf.getsampwidth() <= 0 or wf.getframerate() <= 0:
                raise ValueError("Invalid WAV audio stream parameters.")
    except (wave.Error, EOFError) as exc:
        raise ValueError(f"Corrupted or unsupported WAV audio: {exc}") from exc


def _safe_ms(val: Any, default: int) -> int:
    if isinstance(val, bool) or val is None:
        return default
    try:
        return max(0, int(val))
    except (TypeError, ValueError):
        return default


def _maybe_gemini_audio(settings: Settings, audio_bytes: bytes) -> tuple[list[TranscriptSegment] | None, int, int]:
    """Optional Gemini multimodal audio transcription in hybrid mode."""
    if settings.mode != "hybrid" or not settings.gemini_api_key:
        return None, 0, 0
    try:
        from google import genai
        from google.genai import types

        client = genai.Client(
            api_key=settings.gemini_api_key,
            http_options=types.HttpOptions(timeout=8000),
        )
        prompt_text = (
            "Transcribe this construction site-walk memo as JSON array of objects: "
            "[{start_ms, end_ms, speaker, text}]. Replace any real person names with "
            "synthetic role IDs like SUPT-01."
        )
        resp = client.models.generate_content(
            model=settings.gemini_audio_model,
            contents=types.Content(
                parts=[
                    types.Part.from_bytes(data=audio_bytes, mime_type="audio/wav"),
                    types.Part.from_text(text=prompt_text),
                ]
            ),
            config=types.GenerateContentConfig(response_mime_type="application/json"),
        )
        raw: Any = json.loads(resp.text or "[]")
        if not isinstance(raw, list):
            return None, 0, 0
        segs = [
            TranscriptSegment(
                start_ms=_safe_ms(item.get("start_ms"), 0),
                end_ms=_safe_ms(item.get("end_ms"), 5000),
                speaker=str(item.get("speaker") or "SUPT-01"),
                text=str(item.get("text", "")).strip(),
            )
            for item in raw[:500]
            if isinstance(item, dict) and isinstance(item.get("text"), str) and item["text"].strip()
        ]
        usage = getattr(resp, "usage_metadata", None)
        in_tok = int(getattr(usage, "prompt_token_count", 0) or 0)
        out_tok = int(getattr(usage, "candidates_token_count", 0) or 0)
        return segs or None, in_tok, out_tok
    except Exception as exc:
        logger.warning("Gemini audio transcription failed; falling back to local transcript: %s", exc)
        return None, 0, 0


def extract_audio_observation(
    settings: Settings,
    *,
    audio_path_or_b64: str,
) -> AudioObservation:
    """Extract timestamped transcript segments from WAV file, sidecar JSON, or base64 audio."""
    stripped = audio_path_or_b64.strip()
    is_data_uri = stripped.startswith("data:") and "," in stripped
    if is_data_uri:
        stripped = stripped.split(",", 1)[1].strip()

    is_inline_json = stripped.startswith("[") or stripped.startswith("{")
    candidate = (
        None if (is_data_uri or is_inline_json) else resolve_safe_fixture_path(stripped, settings.data_dir / "fixtures")
    )
    if candidate is not None:
        audio_bytes = candidate.read_bytes()
        if len(audio_bytes) > MAX_AUDIO_BYTES:
            raise PayloadTooLargeError(f"Audio file exceeds {MAX_AUDIO_BYTES} bytes limit")
        _validate_wav_bytes(audio_bytes)
        source_label = candidate.name

        # Prefer Gemini Audio in hybrid mode; otherwise read deterministic synthetic sidecar
        gemini_segs, in_tok, out_tok = _maybe_gemini_audio(settings, audio_bytes)
        if gemini_segs:
            return AudioObservation(
                source_label=source_label,
                segments=gemini_segs,
                models_used=[settings.gemini_audio_model],
                input_tokens=in_tok,
                output_tokens=out_tok,
                mode=settings.mode,
            )

        sidecar = candidate.with_suffix(".segments.json")
        if sidecar.is_file():
            raw_segs: Any = json.loads(sidecar.read_text(encoding="utf-8"))
            if not isinstance(raw_segs, list):
                raise ValueError("Sidecar .segments.json must be a list of segment objects.")
            segs = [
                TranscriptSegment(
                    start_ms=_safe_ms(s.get("start_ms"), 0),
                    end_ms=_safe_ms(s.get("end_ms"), 5000),
                    speaker=str(s.get("speaker") or "SUPT-01"),
                    text=str(s.get("text", "")).strip(),
                )
                for s in raw_segs[:500]
                if isinstance(s, dict) and isinstance(s.get("text"), str) and s["text"].strip()
            ]
            return AudioObservation(
                source_label=source_label,
                segments=segs,
                models_used=["local-wav-stt-v1"],
                input_tokens=0,
                output_tokens=0,
                mode="local",
            )
        return AudioObservation(
            source_label=source_label,
            segments=[],
            models_used=["local-wav-stt-v1"],
            input_tokens=0,
            output_tokens=0,
            mode="local",
        )

    # Support inline JSON transcript or base64-encoded WAV
    if is_inline_json:
        try:
            parsed = json.loads(stripped)
        except json.JSONDecodeError as exc:
            raise ValueError(f"Malformed site-walk JSON transcript: {exc}") from exc
        if isinstance(parsed, list):
            items = parsed[:500]
        else:
            items = [parsed]
        segs = [
            TranscriptSegment(
                start_ms=_safe_ms(s.get("start_ms"), 0),
                end_ms=_safe_ms(s.get("end_ms"), 5000),
                speaker=str(s.get("speaker") or "SUPT-01"),
                text=str(s.get("text", "")).strip(),
            )
            for s in items
            if isinstance(s, dict) and isinstance(s.get("text"), str) and s["text"].strip()
        ]
        return AudioObservation(
            source_label="inline_transcript.json",
            segments=segs,
            models_used=["local-wav-stt-v1"],
            input_tokens=0,
            output_tokens=0,
            mode="local",
        )

    try:
        decoded = base64.b64decode(stripped, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("Audio payload must be a valid project fixture, JSON transcript, or base64 WAV.") from exc
    if len(decoded) > MAX_AUDIO_BYTES:
        raise PayloadTooLargeError(f"Base64 audio exceeds {MAX_AUDIO_BYTES} bytes limit")
    _validate_wav_bytes(decoded)
    gemini_segs, in_tok, out_tok = _maybe_gemini_audio(settings, decoded)
    return AudioObservation(
        source_label="uploaded_sitewalk.wav",
        segments=gemini_segs or [],
        models_used=[settings.gemini_audio_model if gemini_segs else "local-wav-stt-v1"],
        input_tokens=in_tok,
        output_tokens=out_tok,
        mode=settings.mode if gemini_segs else "local",
    )
