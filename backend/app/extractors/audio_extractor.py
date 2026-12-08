"""Timestamped site-walk audio extractor (faster-whisper + acoustic diarization, sidecar, Gemini)."""

from __future__ import annotations

import base64
import binascii
import io
import json
import logging
import os
import threading
import wave
from typing import Any

import av
import numpy as np
from av.container import InputContainer

from app.config import MAX_AUDIO_BYTES, PayloadTooLargeError, Settings, resolve_safe_fixture_path
from app.engine.sitewalk_mapper import AudioObservation, TranscriptSegment

logger = logging.getLogger("sitelens.audio")
_WHISPER_LOCK = threading.Lock()
_WHISPER_MODEL: Any | None = None
_WHISPER_UNAVAILABLE = False
_WHISPER_INITIAL_PROMPT = (
    "Construction site walk: equipment asset tags, purchase order numbers, "
    "schedule activities, zones, and levels."
)
_DIARIZER_ROLES = ("SUPT-01", "ELEC-LEAD-02", "MECH-LEAD-01")


def _detect_audio_format(raw: bytes) -> str | None:
    """Validate audio magic bytes and return normalized MIME subtype ('wav', 'mp3', 'mp4')."""
    if len(raw) >= 12 and raw[:4] == b"RIFF" and raw[8:12] == b"WAVE":
        try:
            with wave.open(io.BytesIO(raw), "rb") as wf:
                if wf.getnchannels() <= 0 or wf.getsampwidth() <= 0 or wf.getframerate() <= 0:
                    raise ValueError("Invalid WAV audio stream parameters.")
        except (wave.Error, EOFError) as exc:
            raise ValueError(f"Corrupted or unsupported WAV audio: {exc}") from exc
        return "wav"
    if len(raw) >= 3 and (
        raw[:3] == b"ID3"
        or (raw[0] == 0xFF and (raw[1] & 0xE0) == 0xE0)
    ):
        return "mp3"
    if len(raw) >= 12 and raw[4:8] == b"ftyp":
        return "mp4"
    return None


def _validate_wav_bytes(raw: bytes) -> str:
    """Require valid RIFF/WAVE (.wav), MP3, or M4A container magic bytes."""
    fmt = _detect_audio_format(raw)
    if fmt is None:
        raise ValueError(
            "Unsupported audio format; upload a valid RIFF/WAVE (.wav), MP3, or M4A recording."
        )
    return fmt


def _decode_mono_16k(audio_bytes: bytes) -> np.ndarray | None:
    """Decode WAV/MP3/M4A bytes via PyAV into mono float32 16 kHz samples for spectral diarization."""
    container: Any = None
    try:
        container = av.open(io.BytesIO(audio_bytes), mode="r")
        if not isinstance(container, InputContainer):
            return None
        resampler = av.AudioResampler(format="flt", layout="mono", rate=16000)
        chunks: list[np.ndarray] = []
        for frame in container.decode(audio=0):
            for out_frame in resampler.resample(frame):
                arr = out_frame.to_ndarray().reshape(-1).astype(np.float32)
                if arr.size:
                    chunks.append(arr)
        for out_frame in resampler.resample(None):
            arr = out_frame.to_ndarray().reshape(-1).astype(np.float32)
            if arr.size:
                chunks.append(arr)
        return np.concatenate(chunks) if chunks else None
    except Exception:
        return None
    finally:
        if container is not None:
            try:
                container.close()
            except Exception:
                pass


def _spectral_signature(samples: np.ndarray) -> np.ndarray | None:
    """Compute a normalized spectral envelope descriptor over active frames for speaker clustering."""
    if samples.size < 800:
        return None
    rms = float(np.sqrt(np.mean(samples * samples)) + 1e-8)
    normed = samples / rms
    hop = 512
    win = np.hanning(1024).astype(np.float32)
    specs: list[np.ndarray] = []
    for start in range(0, max(1, normed.size - 1024), hop):
        frame = normed[start : start + 1024]
        if frame.size < 1024:
            break
        if float(np.sqrt(np.mean(frame * frame))) < 0.25:
            continue
        mag = np.abs(np.fft.rfft(frame * win))
        log_pow = np.log1p(mag[:256])
        # Pool into 16 acoustic bands capturing speaker vocal tract timbre
        bands = log_pow.reshape(16, 16).mean(axis=1)
        specs.append(bands)
        if len(specs) >= 60:
            break
    if not specs:
        return None
    vec = np.mean(specs, axis=0)
    norm = float(np.linalg.norm(vec))
    return vec / norm if norm > 1e-6 else None


def diarize_segments(
    audio_bytes: bytes,
    segments: list[TranscriptSegment],
) -> tuple[list[TranscriptSegment], bool]:
    """Assign synthetic role labels (SUPT-01, ELEC-LEAD-02, MECH-LEAD-01) by acoustic speaker clustering."""
    if len(segments) < 2:
        return segments, False
    pcm = _decode_mono_16k(audio_bytes)
    if pcm is None or pcm.size < 1600:
        return segments, False

    centroids: list[np.ndarray] = []
    out: list[TranscriptSegment] = []
    distinct_roles: set[str] = set()

    for seg in segments:
        i0 = max(0, int((seg.start_ms / 1000.0) * 16000))
        i1 = min(pcm.size, int((seg.end_ms / 1000.0) * 16000))
        sig = _spectral_signature(pcm[i0:i1])
        role = _DIARIZER_ROLES[0]
        if sig is not None:
            best_idx = -1
            best_sim = -1.0
            for idx, center in enumerate(centroids):
                sim = float(np.dot(sig, center))
                if sim > best_sim:
                    best_sim = sim
                    best_idx = idx
            if best_idx >= 0 and best_sim >= 0.965:
                role = _DIARIZER_ROLES[best_idx]
                updated = (centroids[best_idx] * 0.7) + (sig * 0.3)
                centroids[best_idx] = updated / max(1e-6, float(np.linalg.norm(updated)))
            elif len(centroids) < len(_DIARIZER_ROLES):
                centroids.append(sig)
                role = _DIARIZER_ROLES[len(centroids) - 1]
            else:
                role = _DIARIZER_ROLES[max(0, best_idx)]
        distinct_roles.add(role)
        out.append(
            TranscriptSegment(
                start_ms=seg.start_ms,
                end_ms=seg.end_ms,
                speaker=role,
                text=seg.text,
            )
        )
    return out, len(distinct_roles) > 1


def _get_whisper_model() -> Any | None:
    """Lazy-load quantized tiny.en CTranslate2 model cleanly (prefers local cache first)."""
    global _WHISPER_MODEL, _WHISPER_UNAVAILABLE
    if os.getenv("SITELENS_DISABLE_WHISPER", "").strip().lower() in {"1", "true", "yes"}:
        return None
    if _WHISPER_UNAVAILABLE:
        return None
    if _WHISPER_MODEL is not None:
        return _WHISPER_MODEL
    with _WHISPER_LOCK:
        if _WHISPER_MODEL is not None:
            return _WHISPER_MODEL
        if _WHISPER_UNAVAILABLE:
            return None
        try:
            from faster_whisper import WhisperModel

            try:
                _WHISPER_MODEL = WhisperModel(
                    "tiny.en",
                    device="cpu",
                    compute_type="int8",
                    local_files_only=True,
                )
            except Exception:
                _WHISPER_MODEL = WhisperModel("tiny.en", device="cpu", compute_type="int8")
            return _WHISPER_MODEL
        except Exception as exc:
            logger.warning("faster-whisper offline ASR unavailable; falling back safely: %s", exc)
            _WHISPER_UNAVAILABLE = True
            return None


def is_whisper_ready() -> bool:
    """Return True if offline faster-whisper ASR model is loaded in memory."""
    return _WHISPER_MODEL is not None


def _split_whisper_segment_by_pauses(seg: Any, txt: str) -> list[TranscriptSegment]:
    """Split a merged Whisper segment into separate utterances at sentence-ending pauses >= 0.55s."""
    words = getattr(seg, "words", None) or []
    if len(words) < 2:
        return [
            TranscriptSegment(
                start_ms=max(0, int(round(float(seg.start) * 1000))),
                end_ms=max(0, int(round(float(seg.end) * 1000))),
                speaker="SUPT-01",
                text=txt,
            )
        ]

    chunks: list[list[Any]] = []
    cur: list[Any] = []
    for idx, w in enumerate(words):
        cur.append(w)
        w_txt = str(getattr(w, "word", "") or "").rstrip()
        if idx < len(words) - 1 and w_txt.endswith((".", "!", "?")):
            gap_s = float(words[idx + 1].start) - float(w.end)
            if gap_s >= 0.55:
                chunks.append(cur)
                cur = []
    if cur:
        chunks.append(cur)

    if len(chunks) <= 1:
        return [
            TranscriptSegment(
                start_ms=max(0, int(round(float(words[0].start) * 1000))),
                end_ms=max(0, int(round(float(words[-1].end) * 1000))),
                speaker="SUPT-01",
                text=txt,
            )
        ]

    out: list[TranscriptSegment] = []
    for chunk in chunks:
        chunk_txt = "".join(str(getattr(w, "word", "") or "") for w in chunk).strip()
        if not chunk_txt:
            continue
        out.append(
            TranscriptSegment(
                start_ms=max(0, int(round(float(chunk[0].start) * 1000))),
                end_ms=max(0, int(round(float(chunk[-1].end) * 1000))),
                speaker="SUPT-01",
                text=chunk_txt,
            )
        )
    return out


def _maybe_whisper_audio(
    audio_bytes: bytes,
    initial_prompt: str | None = None,
) -> tuple[list[TranscriptSegment] | None, bool]:
    """Run local CPU faster-whisper with word-level timestamps and acoustic speaker diarization."""
    model = _get_whisper_model()
    if model is None:
        return None, False
    prompt = (initial_prompt or "").strip() or _WHISPER_INITIAL_PROMPT
    try:
        segs_iter, _info = model.transcribe(
            io.BytesIO(audio_bytes),
            beam_size=1,
            vad_filter=True,
            word_timestamps=True,
            initial_prompt=prompt,
        )
        raw_segs: list[TranscriptSegment] = []
        for seg in segs_iter:
            txt = str(seg.text or "").strip()
            if not txt:
                continue
            raw_segs.extend(_split_whisper_segment_by_pauses(seg, txt))
        if not raw_segs:
            return None, False
        diarized, _multi = diarize_segments(audio_bytes, raw_segs)
        return diarized, True
    except Exception as exc:
        logger.warning("faster-whisper transcription failed cleanly: %s", exc)
        return None, False


def _safe_ms(val: Any, default: int) -> int:
    if isinstance(val, bool) or val is None:
        return default
    try:
        return max(0, int(val))
    except (TypeError, ValueError):
        return default


def _maybe_gemini_audio(
    settings: Settings, audio_bytes: bytes, mime_subtype: str = "wav"
) -> tuple[list[TranscriptSegment] | None, int, int]:
    """Optional Gemini multimodal audio transcription in hybrid mode."""
    if settings.mode != "hybrid" or not settings.gemini_api_key:
        return None, 0, 0
    mime_map = {"wav": "audio/wav", "mp3": "audio/mpeg", "mp4": "audio/mp4"}
    try:
        from google import genai
        from google.genai import types

        client = genai.Client(
            api_key=settings.gemini_api_key,
            http_options=types.HttpOptions(
                timeout=12000,
                retry_options=types.HttpRetryOptions(attempts=1),
            ),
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
                    types.Part.from_bytes(data=audio_bytes, mime_type=mime_map.get(mime_subtype, "audio/wav")),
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
        logger.warning("Gemini audio transcription failed; falling back to offline ASR: %s", exc)
        return None, 0, 0


def _transcribe_audio_bytes(
    settings: Settings,
    *,
    audio_bytes: bytes,
    source_label: str,
    mime_subtype: str,
    sidecar_segments: list[TranscriptSegment] | None = None,
    initial_prompt: str | None = None,
) -> AudioObservation:
    """Try Gemini hybrid (if enabled), then offline faster-whisper + diarizer, then sidecar."""
    gemini_segs, in_tok, out_tok = _maybe_gemini_audio(settings, audio_bytes, mime_subtype=mime_subtype)
    if gemini_segs:
        return AudioObservation(
            source_label=source_label,
            segments=gemini_segs,
            models_used=[settings.gemini_audio_model],
            input_tokens=in_tok,
            output_tokens=out_tok,
            mode=settings.mode,
        )

    whisper_segs, diarized_ok = _maybe_whisper_audio(audio_bytes, initial_prompt=initial_prompt)
    if whisper_segs:
        models = ["faster-whisper-tiny.en"]
        if diarized_ok:
            models.append("offline-acoustic-diarizer-v1")
        return AudioObservation(
            source_label=source_label,
            segments=whisper_segs,
            models_used=models,
            input_tokens=0,
            output_tokens=0,
            mode="local",
        )

    if sidecar_segments:
        return AudioObservation(
            source_label=source_label,
            segments=sidecar_segments,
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


def extract_audio_observation(
    settings: Settings,
    *,
    audio_path_or_b64: str,
    initial_prompt: str | None = None,
) -> AudioObservation:
    """Extract timestamped transcript segments from WAV/MP3/M4A file, sidecar JSON, or base64 audio."""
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
        mime_subtype = _validate_wav_bytes(audio_bytes)

        sidecar_segs: list[TranscriptSegment] | None = None
        sidecar = candidate.with_suffix(".segments.json")
        if sidecar.is_file():
            raw_segs: Any = json.loads(sidecar.read_text(encoding="utf-8"))
            if not isinstance(raw_segs, list):
                raise ValueError("Sidecar .segments.json must be a list of segment objects.")
            sidecar_segs = [
                TranscriptSegment(
                    start_ms=_safe_ms(s.get("start_ms"), 0),
                    end_ms=_safe_ms(s.get("end_ms"), 5000),
                    speaker=str(s.get("speaker") or "SUPT-01"),
                    text=str(s.get("text", "")).strip(),
                )
                for s in raw_segs[:500]
                if isinstance(s, dict) and isinstance(s.get("text"), str) and s["text"].strip()
            ]
        return _transcribe_audio_bytes(
            settings,
            audio_bytes=audio_bytes,
            source_label=candidate.name,
            mime_subtype=mime_subtype,
            sidecar_segments=sidecar_segs,
            initial_prompt=initial_prompt,
        )

    if is_inline_json:
        try:
            parsed = json.loads(stripped)
        except json.JSONDecodeError as exc:
            raise ValueError(f"Malformed site-walk JSON transcript: {exc}") from exc
        items = parsed[:500] if isinstance(parsed, list) else [parsed]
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
        raise ValueError("Audio payload must be a valid project fixture, JSON transcript, or base64 audio.") from exc
    if len(decoded) > MAX_AUDIO_BYTES:
        raise PayloadTooLargeError(f"Base64 audio exceeds {MAX_AUDIO_BYTES} bytes limit")
    mime_subtype = _validate_wav_bytes(decoded)
    return _transcribe_audio_bytes(
        settings,
        audio_bytes=decoded,
        source_label=f"uploaded_sitewalk.{mime_subtype}",
        mime_subtype=mime_subtype,
        initial_prompt=initial_prompt,
    )
