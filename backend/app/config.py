"""Runtime configuration and model cost table for SiteLens."""

from __future__ import annotations

import base64
import binascii
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

REPO_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = REPO_ROOT / "data" / "project_horizon"
SCHEMA_PATH = REPO_ROOT / "schemas" / "sitelens_response.schema.json"
DEFAULT_DB_PATH = REPO_ROOT / "data" / "sitelens.db"

CONFIDENCE_HANDOFF_THRESHOLD = 0.78
MAX_IMAGE_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_AUDIO_BYTES = 25 * 1024 * 1024  # 25 MB


class PayloadTooLargeError(ValueError):
    """Raised when an uploaded or decoded payload exceeds configured size limits."""


class InvalidSelectionError(ValueError):
    """Raised when a handoff resolution references an invalid or unknown candidate."""


class HandoffConflictError(ValueError):
    """Raised when resolving a handoff conflicts with an existing resolution or key."""


class ProjectConflictError(ValueError):
    """Raised when importing a project collides with reserved or foreign records."""

# Transparent USD per 1M tokens pricing used for cost telemetry
MODEL_PRICING_PER_1M: dict[str, tuple[float, float]] = {
    "gemini-3.5-flash-lite": (0.10, 0.40),
    "gemini-3.5-flash": (0.30, 1.20),
    "gemini-2.5-flash": (0.15, 0.60),
    "rapidocr-en-v4": (0.0, 0.0),
    "opencv-qr-v1": (0.0, 0.0),
    "opencv-clahe-rot-v1": (0.0, 0.0),
    "faster-whisper-tiny.en": (0.0, 0.0),
    "offline-acoustic-diarizer-v1": (0.0, 0.0),
    "docling-parse-v2": (0.0, 0.0),
    "deterministic-entity-linker-v1": (0.0, 0.0),
    "local-wav-stt-v1": (0.0, 0.0),
}


def _load_dotenv_if_present() -> None:
    env_file = REPO_ROOT / ".env"
    if not env_file.is_file():
        return
    for line in env_file.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        k, v = stripped.split("=", 1)
        val = v.strip()
        if len(val) >= 2 and val[0] == val[-1] and val[0] in {'"', "'"}:
            val = val[1:-1]
        os.environ.setdefault(k.strip(), val)


@dataclass(frozen=True)
class Settings:
    """Immutable runtime settings loaded from environment variables."""

    mode: Literal["local", "hybrid"]
    gemini_api_key: str | None
    gemini_vision_model: str
    gemini_audio_model: str
    db_path: Path
    data_dir: Path
    cors_origins: tuple[str, ...] = ("http://127.0.0.1:3000", "http://localhost:3000")
    api_key: str | None = None
    rate_limit_rpm: int = 360

    @classmethod
    def from_env(cls, db_path_override: Path | None = None) -> Settings:
        _load_dotenv_if_present()
        raw_mode = os.getenv("SITELENS_MODE", "local").strip().lower()
        api_key = os.getenv("GEMINI_API_KEY", "").strip() or None
        mode: Literal["local", "hybrid"] = "hybrid" if raw_mode == "hybrid" and api_key is not None else "local"
        env_db = os.getenv("SITELENS_DB_PATH", "").strip()
        if db_path_override is not None:
            resolved_db = db_path_override
        elif env_db:
            cand = Path(env_db)
            resolved_db = cand if cand.is_absolute() else (REPO_ROOT / cand).resolve()
        else:
            resolved_db = DEFAULT_DB_PATH
        raw_cors = os.getenv(
            "SITELENS_CORS_ORIGINS",
            "http://127.0.0.1:3000,http://localhost:3000",
        )
        cors = tuple(o.strip() for o in raw_cors.split(",") if o.strip())
        service_api_key = os.getenv("SITELENS_API_KEY", "").strip() or None
        raw_rpm = os.getenv("SITELENS_RATE_LIMIT_RPM", "360").strip()
        try:
            rate_limit_rpm = max(0, int(raw_rpm))
        except ValueError:
            rate_limit_rpm = 360
        return cls(
            mode=mode,
            gemini_api_key=api_key,
            gemini_vision_model=os.getenv("GEMINI_VISION_MODEL", "gemini-3.5-flash-lite"),
            gemini_audio_model=os.getenv("GEMINI_AUDIO_MODEL", "gemini-3.5-flash-lite"),
            db_path=resolved_db,
            data_dir=DATA_DIR,
            cors_origins=cors or ("http://127.0.0.1:3000",),
            api_key=service_api_key,
            rate_limit_rpm=rate_limit_rpm,
        )


def _looks_like_base64(value: str) -> bool:
    if len(value) < 4:
        return False
    try:
        base64.b64decode(value, validate=True)
        return True
    except (binascii.Error, ValueError):
        return False


def resolve_safe_fixture_path(raw_input: str, fixtures_root: Path) -> Path | None:
    """Resolve a path strictly inside the project fixtures directory; return None for inline payloads."""
    trimmed = raw_input.strip()
    if (
        not trimmed
        or len(raw_input) >= 300
        or "\n" in raw_input
        or trimmed.startswith("data:")
        or trimmed.startswith("[")
        or trimmed.startswith("{")
    ):
        return None
    candidate = Path(trimmed)
    allowed_root = fixtures_root.resolve()
    try:
        resolved = candidate.resolve()
    except OSError:
        return None
    if resolved.is_relative_to(allowed_root):
        return resolved if resolved.is_file() else None
    if _looks_like_base64(trimmed):
        return None
    if candidate.is_absolute() or "/" in trimmed or "\\" in trimmed:
        raise ValueError(
            "Filesystem path reads are restricted to project fixtures; submit an upload or base64 payload."
        )
    return None


def estimate_cost_usd(models_used: list[str], input_tokens: int, output_tokens: int) -> float:
    """Compute conservative USD estimate from configured model pricing."""
    total = 0.0
    for model in models_used:
        in_rate, out_rate = MODEL_PRICING_PER_1M.get(model, (0.0, 0.0))
        if in_rate > 0 or out_rate > 0:
            total += (input_tokens / 1_000_000.0) * in_rate
            total += (output_tokens / 1_000_000.0) * out_rate
    return round(total, 6)
