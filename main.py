from __future__ import annotations

import asyncio
import base64
import copy
import hashlib
import html as html_lib
import ipaddress
import json
import math
import os
import platform
import re
import secrets
import shutil
import socket
import stat
import ssl
import sys
import subprocess
import tempfile
import threading
import traceback
import unicodedata
import urllib.parse
import urllib.request
import urllib.error
import time
import zipfile
from pathlib import Path
from typing import Any

import decky

SUPPORTED_AUDIO_EXTENSIONS = {"mp3", "aac", "flac", "ogg", "wav", "m4a"}
YTDLP_RELEASE_URLS = (
    "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp",
    "https://yt-dlp.org/downloads/latest/yt-dlp",
    "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux",
)
YTDLP_RELEASE_URLS_WINDOWS = (
    "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe",
    "https://yt-dlp.org/downloads/latest/yt-dlp.exe",
)
DENO_MINIMUM_VERSION = (2, 3, 0)
DENO_RELEASE_BASE_URL = "https://github.com/denoland/deno/releases/latest/download"
DENO_RELEASE_ASSETS = {
    ("linux", "x86_64"): "deno-x86_64-unknown-linux-gnu.zip",
    ("linux", "amd64"): "deno-x86_64-unknown-linux-gnu.zip",
    ("linux", "aarch64"): "deno-aarch64-unknown-linux-gnu.zip",
    ("linux", "arm64"): "deno-aarch64-unknown-linux-gnu.zip",
    ("windows", "amd64"): "deno-x86_64-pc-windows-msvc.zip",
    ("windows", "x86_64"): "deno-x86_64-pc-windows-msvc.zip",
}
NAVIDROME_API_VERSION = "1.16.1"
NAVIDROME_CLIENT = "ThemeDeck"
NAVIDROME_MAX_JSON_BYTES = 2 * 1024 * 1024
NAVIDROME_MAX_DOWNLOAD_BYTES = 512 * 1024 * 1024
NAVIDROME_HTTP_WARNING = (
    "Security warning: this server uses unencrypted HTTP. Credentials and music "
    "are sent without TLS protection. Use HTTPS when possible."
)
THEMEDECK_REPO = "BrenticusMaximus/ThemeDeck"
THEMEDECK_LATEST_RELEASE_URL = (
    f"https://api.github.com/repos/{THEMEDECK_REPO}/releases/latest"
)
THEMEDECK_MAX_RELEASE_RESPONSE = 2 * 1024 * 1024
THEMEDECK_MAX_UPDATE_ARCHIVE_BYTES = 64 * 1024 * 1024
THEMEDECK_MAX_UPDATE_MEMBERS = 100
THEMEDECK_MAX_RESTORE_MEMBERS = 10000
THEMEDECK_MAX_RESTORE_UNCOMPRESSED = 8 * 1024 * 1024 * 1024
NAVIDROME_AUDIO_CONTENT_TYPES = {
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/mpeg3": "mp3",
    "audio/x-mpeg": "mp3",
    "audio/mp4": "m4a",
    "audio/x-m4a": "m4a",
    "audio/m4a": "m4a",
    "audio/aac": "aac",
    "audio/aacp": "aac",
    "audio/flac": "flac",
    "audio/x-flac": "flac",
    "audio/ogg": "ogg",
    "application/ogg": "ogg",
    "audio/vorbis": "ogg",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/wave": "wav",
}


def _is_local_or_lan_host(hostname: str) -> bool:
    host = (hostname or "").strip().lower().rstrip(".")
    if not host:
        return False
    if host == "localhost" or host.endswith(".localhost") or host.endswith(".local"):
        return True
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        return False
    return bool(
        address.is_loopback
        or address.is_private
        or address.is_link_local
    )


def normalize_navidrome_base_url(
    value: str, allow_insecure_http: bool = False
) -> dict[str, Any]:
    raw = (value or "").strip()
    if not raw:
        raise ValueError("Navidrome server URL is required")
    if len(raw) > 2048:
        raise ValueError("Navidrome server URL is too long")
    if any(ord(char) < 32 or char in "\r\n\t" for char in raw):
        raise ValueError("Navidrome server URL contains invalid characters")
    if any(char.isspace() for char in raw):
        raise ValueError("Navidrome server URL cannot contain spaces")
    if "?" in raw or "#" in raw:
        raise ValueError("Navidrome server URL must not include a query or fragment")
    if "\\" in raw:
        raise ValueError("Navidrome server URL contains invalid characters")
    if "://" not in raw:
        raw = f"https://{raw}"
    parsed = urllib.parse.urlsplit(raw)
    scheme = (parsed.scheme or "").lower()
    if scheme not in {"http", "https"}:
        raise ValueError("Navidrome server URL must start with http:// or https://")
    if parsed.username is not None or parsed.password is not None or "@" in parsed.netloc:
        raise ValueError("Navidrome server URL must not contain a username or password")
    if parsed.query or parsed.fragment:
        raise ValueError("Navidrome server URL must not include a query or fragment")
    hostname = parsed.hostname
    if not hostname:
        raise ValueError("Navidrome server URL requires a host name")
    try:
        port = parsed.port
    except ValueError as error:
        raise ValueError("Navidrome server URL has an invalid port") from error
    if port is not None and not 1 <= port <= 65535:
        raise ValueError("Navidrome server URL has an invalid port")
    path = parsed.path or ""
    if path and not path.startswith("/"):
        path = f"/{path}"
    if any(part in {".", ".."} for part in path.split("/")):
        raise ValueError("Navidrome server URL path is invalid")
    path = path.rstrip("/")
    host_for_netloc = f"[{hostname}]" if ":" in hostname else hostname
    netloc = f"{host_for_netloc}:{port}" if port is not None else host_for_netloc
    normalized = f"{scheme}://{netloc}{path}"
    insecure_http = scheme == "http"
    local_or_lan = _is_local_or_lan_host(hostname)
    if insecure_http and not local_or_lan and not allow_insecure_http:
        raise ValueError(
            "Unencrypted HTTP is only allowed for localhost or LAN servers "
            "unless insecure HTTP is explicitly enabled"
        )
    return {
        "url": normalized,
        "scheme": scheme,
        "hostname": hostname,
        "insecure_http": insecure_http,
        "local_or_lan": local_or_lan,
        "allow_insecure_http": bool(allow_insecure_http),
        "http_warning": NAVIDROME_HTTP_WARNING if insecure_http else "",
    }


def _same_url_origin(summary: urllib.parse.SplitResult, base: urllib.parse.SplitResult) -> bool:
    def origin(parts: urllib.parse.SplitResult) -> tuple[str, str, int | None]:
        scheme = (parts.scheme or "").lower()
        default_port = 443 if scheme == "https" else 80 if scheme == "http" else None
        try:
            port = parts.port
        except ValueError:
            port = None
        return (scheme, (parts.hostname or "").lower(), port if port is not None else default_port)
    return origin(summary) == origin(base)


class _NavidromeSameOriginRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Follow redirects only to the configured origin; never to arbitrary hosts."""

    def __init__(self, base_url: str) -> None:
        super().__init__()
        self._base = urllib.parse.urlsplit(base_url)

    def redirect_request(self, req, fp, code, msg, headers, newurl):  # type: ignore[no-untyped-def]
        try:
            target = urllib.parse.urlsplit(newurl)
        except ValueError as error:
            raise urllib.error.URLError("Navidrome redirect URL is invalid") from error
        if not _same_url_origin(target, self._base):
            raise urllib.error.URLError("Navidrome redirect to a different server was blocked")
        return super().redirect_request(req, fp, code, msg, headers, newurl)

# Names of non-Steam shortcuts that are launchers, stores or apps rather than games.
# Matched case-insensitively against the cleaned shortcut name. Game shortcuts that
# launch *through* one of these (e.g. NonSteamLaunchers entries) keep their own name,
# so they are not affected.
NON_STEAM_LAUNCHER_NAMES = {
    "amazon games",
    "amazon luna",
    "antstream arcade",
    "arc launcher",
    "artix game launcher",
    "battle.net",
    "big fish games manager",
    "bottles",
    "decky loader",
    "discord",
    "ea app",
    "emudeck",
    "epic games",
    "epic games launcher",
    "faugus launcher",
    "game jolt client",
    "geforce now",
    "glyph launcher",
    "gog galaxy",
    "google chrome",
    "gryphlink",
    "heroic games launcher",
    "hoyoplay",
    "humble games collection",
    "humble app",
    "indiegala",
    "itch.io",
    "legacy games",
    "lutris",
    "microsoft edge",
    "minecraft launcher",
    "moonlight",
    "moonlight game streaming",
    "mozilla firefox",
    "netflix",
    "nexon launcher",
    "nonsteamlaunchers",
    "nvidia geforce now",
    "origin",
    "playstation plus",
    "plarium play",
    "purple launcher",
    "remoteplaywhatever",
    "remote play whatever",
    "repair ea app",
    "retroarch",
    "rockstar games launcher",
    "spotify",
    "steam rom manager",
    "stove client",
    "tempo launcher",
    "twitch",
    "ubisoft connect",
    "uplay",
    "vfun launcher",
    "vk play",
    "waydroid",
    "xbox cloud gaming",
    "xbox game pass",
    "youtube",
    "youtube tv",
}
NON_STEAM_LAUNCHER_PATTERN = re.compile(
    r"(launchers?|client)$|^(repair|uninstall)\b", re.IGNORECASE
)
NON_STEAM_TRAILING_TAG_PATTERN = re.compile(r"\s*[\(\[\{][^\(\)\[\]\{\}]*[\)\]\}]\s*$")
NON_STEAM_TRADEMARK_PATTERN = re.compile(r"[™®©]")


MAX_BINARY_VDF_DEPTH = 64


def parse_binary_vdf(data: bytes) -> dict[str, Any]:
    """Parse Valve's binary KeyValues format (used by shortcuts.vdf)."""

    total = len(data)

    def read_cstring(offset: int) -> tuple[str, int]:
        if offset < 0 or offset > total:
            raise ValueError(f"Binary VDF offset out of bounds at {offset}")
        end = data.find(b"\x00", offset)
        if end == -1:
            raise ValueError(f"Unterminated binary VDF string at {offset}")
        return data[offset:end].decode("utf-8", errors="replace"), end + 1

    def require_bytes(offset: int, size: int, label: str) -> None:
        if offset < 0 or offset + size > total:
            raise ValueError(f"Truncated binary VDF {label} at {offset}")

    def read_map(offset: int, depth: int) -> tuple[dict[str, Any], int]:
        if depth > MAX_BINARY_VDF_DEPTH:
            raise ValueError(
                f"Binary VDF nesting exceeds {MAX_BINARY_VDF_DEPTH} levels"
            )
        result: dict[str, Any] = {}
        while True:
            if offset >= total:
                raise ValueError("Truncated binary VDF: missing end-of-map marker")
            value_type = data[offset]
            offset += 1
            if value_type in (0x08, 0x0B):  # end of map
                return result, offset
            key, offset = read_cstring(offset)
            if value_type == 0x00:
                result[key], offset = read_map(offset, depth + 1)
            elif value_type == 0x01:
                result[key], offset = read_cstring(offset)
            elif value_type in (0x02, 0x04, 0x06):  # int32, pointer, color
                require_bytes(offset, 4, "int32")
                result[key] = int.from_bytes(
                    data[offset : offset + 4], "little", signed=True
                )
                offset += 4
            elif value_type == 0x03:  # float32
                require_bytes(offset, 4, "float32")
                result[key] = data[offset : offset + 4]
                offset += 4
            elif value_type in (0x07, 0x0A):  # uint64, int64
                require_bytes(offset, 8, "int64")
                result[key] = int.from_bytes(
                    data[offset : offset + 8],
                    "little",
                    signed=value_type == 0x0A,
                )
                offset += 8
            else:
                raise ValueError(f"Unsupported binary VDF type 0x{value_type:02x} at {offset - 1}")

    parsed, _ = read_map(0, 0)
    return parsed


def extract_non_steam_shortcuts(data: bytes) -> list[dict[str, Any]]:
    """Return [{appid, name}] for every entry in a shortcuts.vdf blob."""
    root = parse_binary_vdf(data)
    shortcuts = next(
        (value for key, value in root.items() if key.lower() == "shortcuts"),
        root,
    )
    if not isinstance(shortcuts, dict):
        return []

    entries: list[dict[str, Any]] = []
    for entry in shortcuts.values():
        if not isinstance(entry, dict):
            continue
        fields = {str(key).lower(): value for key, value in entry.items()}
        raw_app_id = fields.get("appid")
        name = str(fields.get("appname") or "").strip()
        if not isinstance(raw_app_id, int) or not name:
            continue
        # Stored as a signed int32; Steam's UI uses the unsigned value.
        entries.append({"appid": raw_app_id & 0xFFFFFFFF, "name": name})
    return entries


def clean_game_search_name(name: str) -> str:
    """Strip tags like "(USA)", "[GOG]" and trademark symbols from a game name."""
    cleaned = NON_STEAM_TRADEMARK_PATTERN.sub("", str(name or ""))
    previous = None
    while previous != cleaned:
        previous = cleaned
        cleaned = NON_STEAM_TRAILING_TAG_PATTERN.sub("", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" -_:|")
    return cleaned or str(name or "").strip()


def _compact_name(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", name.lower())


# Shortcut tools often save names without spaces ("EAapp", "RockstarGamesLauncher"),
# so launcher names are also compared with spaces and punctuation removed.
NON_STEAM_LAUNCHER_COMPACT_NAMES = {
    _compact_name(launcher) for launcher in NON_STEAM_LAUNCHER_NAMES
}
# Long launcher names are distinctive enough to match as a prefix, which catches
# stray suffixes such as "UbisoftConnectx".
NON_STEAM_LAUNCHER_PREFIX_MIN_LENGTH = 10


def is_launcher_shortcut_name(name: str) -> bool:
    normalized = clean_game_search_name(name).lower()
    compact = _compact_name(normalized)
    if normalized in NON_STEAM_LAUNCHER_NAMES or compact in NON_STEAM_LAUNCHER_COMPACT_NAMES:
        return True
    if any(
        len(launcher) >= NON_STEAM_LAUNCHER_PREFIX_MIN_LENGTH and compact.startswith(launcher)
        for launcher in NON_STEAM_LAUNCHER_COMPACT_NAMES
    ):
        return True
    return bool(NON_STEAM_LAUNCHER_PATTERN.search(normalized))


def parse_plugin_version(value: Any) -> tuple[int, int, int, str | None]:
    raw = str(value or "").strip()
    if raw[:1].lower() == "v":
        raw = raw[1:]
    match = re.fullmatch(r"(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?", raw)
    if not match:
        raise ValueError(f"Unsupported version format: {value}")
    return (
        int(match.group(1)),
        int(match.group(2)),
        int(match.group(3)),
        match.group(4),
    )


def plugin_version_key(value: Any) -> tuple[tuple[int, int, int], int, tuple[Any, ...]]:
    major, minor, patch, prerelease = parse_plugin_version(value)
    if prerelease is None:
        return ((major, minor, patch), 1, ())
    tokens: list[tuple[int, Any]] = []
    for part in prerelease.split("."):
        tokens.append((0, int(part)) if part.isdigit() else (1, part))
    return ((major, minor, patch), 0, tuple(tokens))


def clamp(value: float, minimum: float = 0.0, maximum: float = 1.0) -> float:
    return max(minimum, min(maximum, value))


def clamp_seconds(value: float, minimum: float = 0.0, maximum: float = 30.0) -> float:
    return max(minimum, min(maximum, value))


LOOP_POINT_PRECISION = 0.25
MAX_LOOP_POINT_SECONDS = 24 * 60 * 60


def quantize_loop_point(value: float) -> float:
    scaled = value / LOOP_POINT_PRECISION + 0.5
    if not math.isfinite(scaled):
        raise ValueError("Loop point is too large")
    return math.floor(scaled) * LOOP_POINT_PRECISION


def normalize_loop_points(
    loop_start: Any, loop_end: Any
) -> tuple[float, float] | None:
    """Validate and round optional per-track loop points to 0.25 s precision."""
    if loop_start is None and loop_end is None:
        return None
    if loop_start is None or loop_end is None:
        raise ValueError("Both loop start and loop end are required")
    if isinstance(loop_start, bool) or isinstance(loop_end, bool):
        raise ValueError("Loop points must be numbers")
    try:
        start = float(loop_start)
        end = float(loop_end)
    except (TypeError, ValueError) as error:
        raise ValueError("Loop points must be numbers") from error
    if not math.isfinite(start) or not math.isfinite(end):
        raise ValueError("Loop points must be finite")
    if start < 0 or end < 0:
        raise ValueError("Loop points must be nonnegative")
    if start > MAX_LOOP_POINT_SECONDS or end > MAX_LOOP_POINT_SECONDS:
        raise ValueError("Loop points exceed the maximum supported duration")
    start = quantize_loop_point(start)
    end = quantize_loop_point(end)
    if not math.isfinite(start) or not math.isfinite(end):
        raise ValueError("Loop points must remain finite after rounding")
    if start < 0 or end <= 0 or start > MAX_LOOP_POINT_SECONDS or end > MAX_LOOP_POINT_SECONDS:
        raise ValueError("Loop points are outside the supported range")
    if start >= end:
        raise ValueError("Loop start must be less than loop end")
    return start, end


class Plugin:
    def __init__(self) -> None:
        self._storage_lock = asyncio.Lock()
        self._plugin_update_lock = asyncio.Lock()
        self._yt_dlp_repair_lock = asyncio.Lock()
        self._tracks: dict[str, dict[str, Any]] = {}
        self._global_track_key = "__global__"
        self._store_track_key = "__store__"
        self._settings_dir = Path(decky.DECKY_PLUGIN_SETTINGS_DIR)
        self._tracks_file = self._settings_dir / "tracks.json"
        self._youtube_support_settings_file = (
            self._settings_dir / "youtube-support.json"
        )
        self._navidrome_settings_file = self._settings_dir / "navidrome.json"
        self._navidrome_config: dict[str, Any] | None = None
        self._navidrome_connected = False
        self._is_windows = os.name == "nt"
        executable_suffix = ".exe" if self._is_windows else ""
        self._bin_dir = self._settings_dir / "bin"
        self._yt_dlp_path = self._bin_dir / f"yt-dlp{executable_suffix}"
        self._yt_venv_dir = self._settings_dir / "ytvenv"
        self._yt_venv_bin = self._yt_venv_dir / (
            "Scripts" if self._is_windows else "bin"
        )
        self._yt_venv_python = self._yt_venv_bin / f"python{executable_suffix}"
        self._yt_venv_yt_dlp = self._yt_venv_bin / f"yt-dlp{executable_suffix}"
        self._deno_dir = self._settings_dir / "deno"
        self._deno_path = self._deno_dir / "bin" / f"deno{executable_suffix}"
        self._downloads_dir = self._settings_dir / "downloads"
        self._preview_dir = self._settings_dir / "previews"
        self._debug_log_file = Path.home() / "ThemeDeck" / "themedeck-debug.log"
        self._playback_process: subprocess.Popen[bytes] | None = None
        self._playback_player: str | None = None
        self._playback_started_at: float = 0.0
        self._playback_start_offset: float = 0.0
        self._playback_log_file = self._settings_dir / "backend-player.log"
        self._use_firefox_cookies = False
        self._preferred_yt_dlp_source = "venv"

    async def _main(self) -> None:
        self._settings_dir.mkdir(parents=True, exist_ok=True)
        self._bin_dir.mkdir(parents=True, exist_ok=True)
        self._downloads_dir.mkdir(parents=True, exist_ok=True)
        self._preview_dir.mkdir(parents=True, exist_ok=True)
        self._load_tracks()
        self._load_youtube_support_settings()
        self._load_navidrome_settings()
        self._log_info("ThemeDeck backend ready")

    async def _unload(self) -> None:
        self._stop_playback_process()
        self._log_info("ThemeDeck backend unloaded")

    async def _migration(self) -> None:
        self._settings_dir.mkdir(parents=True, exist_ok=True)
        self._bin_dir.mkdir(parents=True, exist_ok=True)
        self._downloads_dir.mkdir(parents=True, exist_ok=True)
        self._preview_dir.mkdir(parents=True, exist_ok=True)

    async def get_tracks(self) -> dict[str, dict[str, Any]]:
        return self._tracks

    async def backup_songs(self) -> dict[str, Any]:
        """Snapshot assignments and stream their audio to a ZIP off the event loop."""
        if self._storage_lock.locked():
            raise RuntimeError("A download, preview, or backup is in progress. Try again when it finishes.")
        async with self._storage_lock:
            tracks = json.loads(json.dumps(self._tracks))
            worker = asyncio.create_task(asyncio.to_thread(self._write_song_backup, tracks))
            try:
                return await asyncio.shield(worker)
            except asyncio.CancelledError:
                # Cancelling an RPC does not stop its disk-writing thread.
                # Keep transfers/deletions locked until that thread finishes.
                try:
                    await worker
                finally:
                    raise

    def _song_backup_directory(self) -> Path:
        return Path.home() / "Music" / "ThemeDeck-backups"

    def _write_song_backup(self, tracks: dict[str, dict[str, Any]]) -> dict[str, Any]:
        destination = self._song_backup_directory()
        destination.mkdir(parents=True, exist_ok=True)
        try:
            games, _ = self._read_steam_library_games()
        except OSError:
            games = []
        names = {str(game["appid"]): game["name"] for game in games}
        created = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        files: dict[Path, str] = {}
        missing: list[dict[str, str]] = []
        assignments: dict[str, Any] = {}
        listing = ["ThemeDeck song backup", f"Created: {created}", ""]
        for key, track in tracks.items():
            label = ("Global ambient" if key == self._global_track_key else
                     "Store" if key == self._store_track_key else names.get(key, f"Game {key}"))
            listing.append(f"{label} [{key}]")
            songs = []
            for item in self._playlist_entries(track):
                path = Path(item["path"]).expanduser().resolve()
                archived = None
                if path.is_file():
                    if path not in files:
                        # Numeric directories prevent collisions and unsafe archive names.
                        basename = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", path.name)
                        files[path] = f"audio/{len(files) + 1:04d}/{basename}"
                    archived = files[path]
                else:
                    missing.append({"assignment": key, "path": str(path)})
                songs.append({"track": item, "archive_path": archived})
                listing.append(f"  - {item.get('filename') or path.name}")
                listing.append(f"    Original: {item['path']}")
                listing.append(f"    Backup: {archived or 'MISSING — audio not included'}")
            assignments[key] = {"name": label, "songs": songs}
            listing.append("")
        manifest = {"format": "themedeck-song-backup", "version": 1,
                    "created_at": created, "assignments": assignments, "missing_files": missing}
        fd, temporary = tempfile.mkstemp(
            prefix=f"ThemeDeck-songs-{time.strftime('%Y%m%d-%H%M%S')}-",
            suffix=".zip.partial", dir=str(destination))
        os.close(fd)
        partial = Path(temporary)
        final = partial.with_suffix("")
        try:
            with zipfile.ZipFile(partial, "w", compression=zipfile.ZIP_STORED, allowZip64=True) as archive:
                for path, archived in files.items():
                    archive.write(path, archived)
                archive.writestr("tracks.json", json.dumps(tracks, ensure_ascii=False, indent=2))
                archive.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2))
                archive.writestr("songs.txt", "\n".join(listing))
                archive.writestr("README.txt",
                    "ThemeDeck song backup\n\n"
                    "audio/ contains all available assigned songs, including local files and playlists.\n"
                    "Shared files are stored once. Unassigned downloads and previews are not included.\n"
                    "songs.txt lists games and song titles; manifest.json maps original paths to ZIP paths.\n"
                    "tracks.json preserves original assignments, playlist order, and playback settings.\n"
                    "Missing files are listed in manifest.json and songs.txt; they could not be backed up.\n\n"
                    "To recover manually, extract this ZIP and assign the audio files in ThemeDeck.\n"
                    "Original absolute paths in tracks.json will not automatically point to extracted audio.\n"
                    "This is a song backup, not a backup of frontend preferences or downloader credentials.\n")
            os.replace(partial, final)
        except BaseException:
            partial.unlink(missing_ok=True)
            raise
        return {"path": str(final), "bytes": final.stat().st_size,
                "file_count": len(files), "assignment_count": len(tracks), "missing_files": missing}

    def _read_song_backup_manifest(self, path: Path) -> dict[str, Any]:
        with zipfile.ZipFile(path) as archive:
            try:
                info = archive.getinfo("manifest.json")
            except KeyError as error:
                raise ValueError("Backup is missing manifest.json") from error
            if info.file_size > 4 * 1024 * 1024:
                raise ValueError("Backup manifest is too large")
            try:
                manifest = json.loads(archive.read(info).decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError) as error:
                raise ValueError("Backup manifest is not valid JSON") from error
        if not isinstance(manifest, dict) or manifest.get("format") != "themedeck-song-backup":
            raise ValueError("Not a ThemeDeck song backup")
        if manifest.get("version") != 1:
            raise ValueError("Unsupported ThemeDeck backup version")
        if not isinstance(manifest.get("assignments"), dict):
            raise ValueError("Backup manifest has invalid assignments")
        return manifest

    async def list_song_backups(self) -> dict[str, Any]:
        def scan() -> dict[str, Any]:
            directory = self._song_backup_directory()
            backups: list[dict[str, Any]] = []
            if directory.is_dir():
                for path in directory.glob("*.zip"):
                    try:
                        if path.is_symlink() or not path.is_file():
                            continue
                        manifest = self._read_song_backup_manifest(path)
                        assignments = manifest["assignments"]
                        archive_paths = {
                            song.get("archive_path")
                            for item in assignments.values()
                            if isinstance(item, dict)
                            for song in item.get("songs", [])
                            if isinstance(song, dict) and isinstance(song.get("archive_path"), str)
                        }
                        stat_result = path.stat()
                        backups.append({
                            "filename": path.name,
                            "bytes": stat_result.st_size,
                            "modified_at": stat_result.st_mtime,
                            "created_at": str(manifest.get("created_at") or ""),
                            "file_count": len(archive_paths),
                            "assignment_count": len(assignments),
                            "missing_count": len(manifest.get("missing_files") or []),
                        })
                    except (OSError, zipfile.BadZipFile, ValueError):
                        continue
            backups.sort(key=lambda item: (-float(item["modified_at"]), item["filename"]))
            return {"directory": str(directory), "backups": backups}
        return await asyncio.to_thread(scan)

    def _restore_song_backup_file(
        self, backup_path: Path
    ) -> tuple[dict[str, dict[str, Any]], Path | None, dict[str, Any]]:
        directory = self._song_backup_directory().resolve()
        if backup_path.is_symlink() or not backup_path.is_file():
            raise FileNotFoundError("Backup file not found")
        resolved = backup_path.resolve()
        if not resolved.is_relative_to(directory):
            raise ValueError("Backup must be inside ThemeDeck's backup folder")
        with zipfile.ZipFile(resolved) as archive:
            infos = archive.infolist()
            if len(infos) > THEMEDECK_MAX_RESTORE_MEMBERS:
                raise ValueError("Backup contains too many files")
            members: dict[str, zipfile.ZipInfo] = {}
            total_bytes = 0
            for info in infos:
                name = info.filename
                if (
                    not name
                    or "\\" in name
                    or name.startswith("/")
                    or any(part in {"", ".", ".."} for part in name.split("/"))
                ):
                    raise ValueError("Backup contains an unsafe archive path")
                if info.flag_bits & 0x1:
                    raise ValueError("Encrypted backups are not supported")
                mode = (info.external_attr >> 16) & 0xFFFF
                if mode and stat.S_ISLNK(mode):
                    raise ValueError("Backup contains a symbolic link")
                if info.is_dir():
                    continue
                total_bytes += info.file_size
                if total_bytes > THEMEDECK_MAX_RESTORE_UNCOMPRESSED:
                    raise ValueError("Backup is too large to restore safely")
                members[name] = info
            if "manifest.json" not in members or "tracks.json" not in members:
                raise ValueError("Backup is missing required metadata")
            try:
                tracks_json = json.loads(archive.read(members["tracks.json"]).decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError) as error:
                raise ValueError("Backup tracks.json is invalid") from error
            if not isinstance(tracks_json, dict):
                raise ValueError("Backup tracks.json must contain an object")
            manifest = self._read_song_backup_manifest(resolved)
            assignments = manifest["assignments"]
            restore_id = f"{time.strftime('%Y%m%d-%H%M%S')}-{secrets.token_hex(4)}"
            restore_root = self._downloads_dir / "restored" / restore_id
            extracted: dict[str, Path] = {}
            warnings: list[str] = []
            skipped = 0
            new_tracks: dict[str, dict[str, Any]] = {}
            try:
                for key, item in assignments.items():
                    if key not in {self._global_track_key, self._store_track_key} and not (
                        isinstance(key, str) and key.isdigit()
                    ):
                        raise ValueError("Backup contains an invalid assignment key")
                    if not isinstance(item, dict) or not isinstance(item.get("songs"), list):
                        raise ValueError("Backup contains an invalid assignment")
                    restored_entries: list[dict[str, Any]] = []
                    for song in item["songs"]:
                        if not isinstance(song, dict) or not isinstance(song.get("track"), dict):
                            raise ValueError("Backup contains an invalid song entry")
                        original = song["track"]
                        original_path = original.get("path")
                        archive_path = song.get("archive_path")
                        restored_path: str | None = None
                        if isinstance(archive_path, str) and archive_path:
                            if (
                                "\\" in archive_path
                                or archive_path.startswith("/")
                                or any(part in {"", ".", ".."} for part in archive_path.split("/"))
                                or not archive_path.startswith("audio/")
                            ):
                                raise ValueError("Backup contains an unsafe audio path")
                            info = members.get(archive_path)
                            if info is None:
                                raise ValueError(f"Backup audio file is missing: {archive_path}")
                            extension = Path(archive_path).suffix.lower().lstrip(".")
                            if extension not in SUPPORTED_AUDIO_EXTENSIONS:
                                raise ValueError(f"Unsupported audio type in backup: {extension}")
                            if archive_path not in extracted:
                                destination = restore_root / archive_path
                                destination.parent.mkdir(parents=True, exist_ok=True)
                                with archive.open(info) as source, destination.open("wb") as target:
                                    shutil.copyfileobj(source, target)
                                destination.chmod(0o644)
                                extracted[archive_path] = destination
                            restored_path = str(extracted[archive_path])
                        elif isinstance(original_path, str) and original_path:
                            original_file = Path(original_path).expanduser()
                            if (
                                original_file.is_file()
                                and original_file.suffix.lower().lstrip(".")
                                in SUPPORTED_AUDIO_EXTENSIONS
                            ):
                                restored_path = str(original_file.resolve())
                            else:
                                skipped += 1
                                warnings.append(
                                    f"Skipped unavailable song for {key}: {original_path}"
                                )
                                continue
                        else:
                            skipped += 1
                            warnings.append(f"Skipped unavailable song for {key}")
                            continue
                        restored = dict(original)
                        restored["path"] = restored_path
                        if not restored.get("filename"):
                            restored["filename"] = Path(
                                archive_path or original_path or restored_path
                            ).name
                        restored_entries.append(restored)
                    if restored_entries:
                        root = dict(restored_entries[0])
                        root.pop("additional_tracks", None)
                        if len(restored_entries) > 1:
                            root["additional_tracks"] = restored_entries[1:]
                        new_tracks[key] = root
            except Exception:
                if restore_root.exists():
                    shutil.rmtree(restore_root, ignore_errors=True)
                raise
            stats = {
                "restored_files": len(extracted),
                "restored_assignments": len(new_tracks),
                "restored_songs": sum(
                    len(self._playlist_entries(track)) for track in new_tracks.values()
                ),
                "skipped_songs": skipped,
                "warnings": warnings[:20],
            }
            return new_tracks, restore_root if restore_root.exists() else None, stats

    async def restore_song_backup(self, filename: str) -> dict[str, Any]:
        filename = str(filename or "")
        if (
            not filename
            or Path(filename).name != filename
            or not filename.lower().endswith(".zip")
        ):
            raise ValueError("Choose a ThemeDeck backup ZIP by filename")
        if self._storage_lock.locked():
            raise RuntimeError(
                "A preview, download, or backup is in progress. Wait for it to finish before restoring."
            )
        async with self._storage_lock:
            backup_path = self._song_backup_directory() / filename
            previous = copy.deepcopy(self._tracks)
            new_tracks, restore_root, stats = await asyncio.to_thread(
                self._restore_song_backup_file, backup_path
            )
            try:
                (self._settings_dir / "tracks-before-restore.json").write_text(
                    json.dumps(previous, indent=2, ensure_ascii=False), encoding="utf-8"
                )
            except OSError:
                pass
            try:
                self._tracks = new_tracks
                self._save_tracks()
            except Exception:
                self._tracks = previous
                if restore_root is not None and restore_root.exists():
                    shutil.rmtree(restore_root, ignore_errors=True)
                raise
            self._log_info(
                f"Restored song backup {filename}: "
                f"{stats['restored_assignments']} playlists, {stats['restored_songs']} songs"
            )
            return {"tracks": self._tracks, "backup": filename, **stats}

    def _plugin_directory(self) -> Path:
        configured = getattr(decky, "DECKY_PLUGIN_DIR", "")
        if configured:
            return Path(configured)
        return Path(__file__).resolve().parent

    def _current_plugin_version(self) -> str:
        try:
            package = json.loads(
                (self._plugin_directory() / "package.json").read_text(encoding="utf-8")
            )
            version = str(package.get("version") or "").strip()
            if version:
                parse_plugin_version(version)
                return version
        except (OSError, ValueError, json.JSONDecodeError):
            pass
        fallback = str(getattr(decky, "DECKY_PLUGIN_VERSION", "") or "").strip()
        return fallback or "0.0.0"

    def _plugin_https_context(self) -> ssl.SSLContext:
        default_paths = ssl.get_default_verify_paths()
        candidates = [
            os.environ.get("SSL_CERT_FILE"),
            getattr(default_paths, "cafile", None),
            "/etc/ssl/certs/ca-certificates.crt",
            "/etc/ssl/cert.pem",
        ]
        for candidate in candidates:
            if candidate and Path(candidate).is_file():
                try:
                    return ssl.create_default_context(cafile=candidate)
                except (OSError, ssl.SSLError):
                    continue
        return ssl.create_default_context()

    def _get_latest_plugin_release(self) -> dict[str, Any]:
        current = self._current_plugin_version()
        request = urllib.request.Request(
            THEMEDECK_LATEST_RELEASE_URL,
            headers={
                "Accept": "application/vnd.github+json",
                "User-Agent": f"ThemeDeck/{current}",
            },
        )
        with urllib.request.urlopen(
            request, timeout=15, context=self._plugin_https_context()
        ) as response:
            raw = response.read(THEMEDECK_MAX_RELEASE_RESPONSE + 1)
        if len(raw) > THEMEDECK_MAX_RELEASE_RESPONSE:
            raise RuntimeError("GitHub release response is too large")
        release = json.loads(raw.decode("utf-8"))
        if not isinstance(release, dict) or release.get("draft") or release.get("prerelease"):
            raise RuntimeError("Latest ThemeDeck release is not a stable release")
        tag = str(release.get("tag_name") or "").strip()
        latest = tag[1:] if tag[:1].lower() == "v" else tag
        parse_plugin_version(latest)
        asset_name = f"ThemeDeck-v{latest}.zip"
        asset = next(
            (
                item
                for item in release.get("assets", [])
                if isinstance(item, dict) and item.get("name") == asset_name
            ),
            None,
        )
        if asset is None:
            raise RuntimeError(f"Release asset {asset_name} was not found")
        download_url = str(asset.get("browser_download_url") or "")
        parsed = urllib.parse.urlsplit(download_url)
        if parsed.scheme != "https" or (parsed.hostname or "").lower() != "github.com":
            raise RuntimeError("Release download URL is invalid")
        digest = str(asset.get("digest") or "").strip().lower()
        if digest and not digest.startswith("sha256:"):
            digest = ""
        body = str(release.get("body") or "")
        return {
            "tag_name": tag,
            "latest_version": latest,
            "release_name": str(release.get("name") or ""),
            "release_url": str(release.get("html_url") or ""),
            "published_at": str(release.get("published_at") or ""),
            "notes": self._trim_message(body, 4000),
            "asset_name": asset_name,
            "asset_url": download_url,
            "asset_digest": digest,
        }

    async def check_plugin_update(self) -> dict[str, Any]:
        current = self._current_plugin_version()
        try:
            release = await asyncio.to_thread(self._get_latest_plugin_release)
            latest = str(release["latest_version"])
            update_available = plugin_version_key(latest) > plugin_version_key(current)
            return {
                "current_version": current,
                "latest_version": latest,
                "update_available": update_available,
                "release_name": release.get("release_name") or f"ThemeDeck v{latest}",
                "release_url": release.get("release_url") or "",
                "published_at": release.get("published_at") or "",
                "notes": release.get("notes") or "",
                "asset_name": release.get("asset_name") or "",
                "asset_url": release.get("asset_url") or "",
                "asset_digest": release.get("asset_digest") or "",
                "error": "",
            }
        except Exception as error:
            self._log_warning(f"Update check failed: {error}")
            return {
                "current_version": current,
                "latest_version": "",
                "update_available": False,
                "release_name": "",
                "release_url": "",
                "published_at": "",
                "notes": "",
                "asset_name": "",
                "asset_url": "",
                "asset_digest": "",
                "error": self._trim_message(str(error), 240),
            }

    def _extract_plugin_update(
        self, archive_path: Path, staging_dir: Path, expected_version: str
    ) -> list[str]:
        members: dict[str, zipfile.ZipInfo] = {}
        total_bytes = 0
        with zipfile.ZipFile(archive_path) as archive:
            infos = archive.infolist()
            if len(infos) > THEMEDECK_MAX_UPDATE_MEMBERS:
                raise ValueError("Update archive contains too many files")
            for info in infos:
                name = info.filename
                if "\\" in name or name.startswith("/"):
                    raise ValueError("Update archive contains an unsafe path")
                if name.startswith("ThemeDeck/"):
                    relative = name[len("ThemeDeck/"):]
                elif name == "ThemeDeck":
                    continue
                else:
                    raise ValueError("Update archive has an unexpected root folder")
                if info.is_dir():
                    continue
                if (
                    not relative
                    or any(part in {"", ".", ".."} for part in relative.split("/"))
                    or info.flag_bits & 0x1
                ):
                    raise ValueError("Update archive contains an unsafe entry")
                mode = (info.external_attr >> 16) & 0xFFFF
                if mode and stat.S_ISLNK(mode):
                    raise ValueError("Update archive contains a symbolic link")
                total_bytes += info.file_size
                if total_bytes > THEMEDECK_MAX_UPDATE_ARCHIVE_BYTES:
                    raise ValueError("Update archive is too large")
                members[relative] = info
            required = {"plugin.json", "package.json", "main.py", "dist/index.js"}
            if not required.issubset(members):
                raise ValueError("Update archive is missing required plugin files")
            for relative, info in members.items():
                destination = staging_dir / relative
                destination.parent.mkdir(parents=True, exist_ok=True)
                data = archive.read(info)
                destination.write_bytes(data)
                destination.chmod(0o644)
            package = json.loads((staging_dir / "package.json").read_text(encoding="utf-8"))
            plugin_meta = json.loads((staging_dir / "plugin.json").read_text(encoding="utf-8"))
            if package.get("name") != "themedeck" or str(package.get("version")) != expected_version:
                raise ValueError("Update archive version does not match the release")
            if plugin_meta.get("name") != "ThemeDeck":
                raise ValueError("Update archive has an unexpected plugin name")
            try:
                compile((staging_dir / "main.py").read_text(encoding="utf-8"), "main.py", "exec")
            except SyntaxError as error:
                raise ValueError(f"Update backend failed syntax validation: {error}") from error
            if (staging_dir / "dist/index.js").stat().st_size < 100:
                raise ValueError("Update frontend is empty or invalid")
            return sorted(members)

    def _backup_plugin_before_update(self) -> Path:
        plugin_dir = self._plugin_directory()
        homebrew = Path(
            getattr(decky, "DECKY_HOME", "") or str(plugin_dir.parent.parent)
        )
        backup_root = homebrew / "ThemeDeck-install-backups"
        backup_root.mkdir(parents=True, exist_ok=True)
        try:
            backup_root.chmod(0o700)
        except OSError:
            pass
        stamp = time.strftime("%Y%m%d-%H%M%S")
        backup_dir = backup_root / f"auto-update-{stamp}"
        if backup_dir.exists():
            backup_dir = backup_root / f"auto-update-{stamp}-{secrets.token_hex(3)}"
        shutil.copytree(plugin_dir, backup_dir / "ThemeDeck", symlinks=True)
        return backup_dir

    def _install_staged_plugin(
        self, staging_dir: Path, files: list[str], backup_dir: Path
    ) -> None:
        plugin_dir = self._plugin_directory().resolve()
        backup_plugin = backup_dir / "ThemeDeck"
        replaced: list[str] = []
        try:
            for relative in files:
                source = staging_dir / relative
                target = (plugin_dir / relative).resolve()
                if not target.is_relative_to(plugin_dir):
                    raise ValueError("Update target escaped the plugin directory")
                target.parent.mkdir(parents=True, exist_ok=True)
                temporary = target.parent / f".{target.name}.update-{os.getpid()}.tmp"
                shutil.copyfile(source, temporary)
                temporary.chmod(0o644)
                os.replace(temporary, target)
                replaced.append(relative)
        except Exception:
            for relative in reversed(replaced):
                target = plugin_dir / relative
                saved = backup_plugin / relative
                try:
                    if saved.is_file():
                        temporary = target.parent / f".{target.name}.rollback-{os.getpid()}.tmp"
                        shutil.copyfile(saved, temporary)
                        temporary.chmod(0o644)
                        os.replace(temporary, target)
                    else:
                        target.unlink(missing_ok=True)
                except OSError:
                    pass
            raise

    def _schedule_plugin_loader_restart(self) -> None:
        if self._is_windows:
            return
        systemd_run = shutil.which("systemd-run")
        systemctl = shutil.which("systemctl") or "/bin/systemctl"
        if systemd_run:
            unit = f"themedeck-update-restart-{int(time.time() * 1000)}"
            result = subprocess.run(
                [
                    systemd_run,
                    "--quiet",
                    "--collect",
                    f"--unit={unit}",
                    "--on-active=1s",
                    systemctl,
                    "restart",
                    "plugin_loader",
                ],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                timeout=15,
            )
            if result.returncode == 0:
                return
        subprocess.Popen(
            ["/bin/sh", "-c", f"sleep 1; {systemctl} restart plugin_loader"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
        )

    async def update_plugin(self) -> dict[str, Any]:
        if self._plugin_update_lock.locked():
            raise RuntimeError("A ThemeDeck update is already in progress.")
        async with self._plugin_update_lock:
            status = await self.check_plugin_update()
            if status.get("error"):
                raise RuntimeError(f"Could not check for updates: {status['error']}")
            if not status.get("update_available"):
                return {**status, "updated": False, "message": "ThemeDeck is already up to date."}
            latest = str(status["latest_version"])
            updates_dir = self._settings_dir / "updates"
            updates_dir.mkdir(parents=True, exist_ok=True)
            try:
                updates_dir.chmod(0o700)
            except OSError:
                pass
            fd, archive_name = tempfile.mkstemp(
                prefix="themedeck-update-", suffix=".zip", dir=str(updates_dir)
            )
            os.close(fd)
            archive_path = Path(archive_name)
            staging_dir = Path(
                tempfile.mkdtemp(prefix="themedeck-update-staged-", dir=str(updates_dir))
            )
            try:
                await self._download_file(
                    str(status["asset_url"]), archive_path, timeout=300
                )
                digest = str(status.get("asset_digest") or "")
                if digest.startswith("sha256:"):
                    expected_digest = digest.split(":", 1)[1]
                    actual_digest = hashlib.sha256()
                    with archive_path.open("rb") as handle:
                        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
                            actual_digest.update(chunk)
                    if actual_digest.hexdigest().lower() != expected_digest:
                        raise RuntimeError("Downloaded update checksum did not match GitHub")
                files = await asyncio.to_thread(
                    self._extract_plugin_update, archive_path, staging_dir, latest
                )
                backup_dir = await asyncio.to_thread(self._backup_plugin_before_update)
                await asyncio.to_thread(
                    self._install_staged_plugin, staging_dir, files, backup_dir
                )
                restart_error = ""
                try:
                    await asyncio.to_thread(self._schedule_plugin_loader_restart)
                except Exception as error:
                    restart_error = self._trim_message(str(error), 240)
                self._log_info(
                    f"Updated ThemeDeck from v{status['current_version']} to v{latest}; "
                    f"backup={backup_dir}"
                )
                return {
                    **status,
                    "updated": True,
                    "current_version": latest,
                    "latest_version": latest,
                    "update_available": False,
                    "backup_path": str(backup_dir),
                    "restart_error": restart_error,
                    "message": f"Updated ThemeDeck to v{latest}.",
                }
            finally:
                archive_path.unlink(missing_ok=True)
                shutil.rmtree(staging_dir, ignore_errors=True)

    async def play_track_backend(
        self,
        path: str,
        volume: float = 1.0,
        loop: bool = True,
        start_offset: float = 0.0,
    ) -> dict[str, Any]:
        resolved = Path(path).expanduser().resolve()
        if not resolved.exists() or not resolved.is_file():
            raise FileNotFoundError(f"Audio file not found: {resolved}")
        try:
            resolved.open("rb").close()
        except PermissionError as error:
            raise PermissionError(f"Permission denied: {resolved}") from error

        player = self._resolve_audio_player()
        if not player:
            raise RuntimeError("No supported backend player found")

        volume_pct = int(round(clamp(volume) * 100))
        offset_seconds = clamp_seconds(start_offset)
        self._stop_playback_process()

        ffplay_path = self._find_command_path("ffplay")
        if player == "mpv":
            command = [
                "mpv",
                "--no-video",
                "--quiet",
                "--audio-display=no",
                f"--volume={volume_pct}",
                f"--start={offset_seconds}",
                "--loop-file=inf" if loop else "--loop-file=no",
                str(resolved),
            ]
        elif player == "mpg123":
            scale = max(1, int(round(clamp(volume) * 32768)))
            command = [
                "mpg123",
                "-q",
                "-f",
                str(scale),
            ]
            if loop:
                command.extend(["--loop", "-1"])
            # mpg123 accepts frame-based skip, not second-based seek; keep behavior
            # stable by always starting from beginning for backend fallback.
            command.append(str(resolved))
        elif player == "ffmpeg":
            command = [
                "ffmpeg",
                "-hide_banner",
                "-loglevel",
                "error",
                "-nostdin",
            ]
            if loop:
                command.extend(["-stream_loop", "-1"])
            command.extend(
                [
                    "-ss",
                    str(offset_seconds),
                    "-i",
                    str(resolved),
                    "-vn",
                    "-af",
                    f"volume={clamp(volume)}",
                    "-f",
                    "pulse",
                    "default",
                ]
            )
        elif player == "ffplay":
            ffplay_exec = ffplay_path or "ffplay"
            command = [
                ffplay_exec,
                "-nodisp",
                "-loglevel",
                "error",
                "-ss",
                str(offset_seconds),
                "-af",
                f"volume={clamp(volume)}",
            ]
            if loop:
                # ffplay on Steam Deck does not support -stream_loop; use -loop 0.
                command.extend(["-loop", "0"])
            else:
                command.append("-autoexit")
            command.append(str(resolved))
        else:
            raise RuntimeError(f"Unsupported backend player selection: {player}")

        decky.logger.info(
            "play_track_backend start "
            f"player={player} path={resolved} "
            f"ffplay={ffplay_path} ffmpeg={self._find_command_path('ffmpeg')} "
            f"mpv={self._find_command_path('mpv')} mpg123={self._find_command_path('mpg123')}"
        )
        self._settings_dir.mkdir(parents=True, exist_ok=True)
        log_handle = self._playback_log_file.open("ab")
        log_handle.write(
            f"\n[{time.strftime('%Y-%m-%d %H:%M:%S')}] start player={player} path={resolved}\n".encode(
                "utf-8", errors="ignore"
            )
        )
        log_handle.flush()
        process = subprocess.Popen(
            command,
            stdout=log_handle,
            stderr=log_handle,
            stdin=subprocess.DEVNULL,
            start_new_session=True,
            env=self._build_backend_audio_env(),
        )
        self._playback_process = process
        self._playback_player = player
        self._playback_started_at = time.time()
        self._playback_start_offset = offset_seconds
        threading.Thread(
            target=self._monitor_playback_process,
            args=(process, player, str(resolved), log_handle),
            daemon=True,
        ).start()
        return {
            "ok": True,
            "pid": process.pid,
            "player": player,
            "path": str(resolved),
            "loop": bool(loop),
            "volume": clamp(volume),
            "start_offset": offset_seconds,
        }

    async def stop_backend_playback(self) -> dict[str, Any]:
        stopped = self._stop_playback_process()
        return {"ok": True, "stopped": stopped}

    async def get_backend_playback_state(self) -> dict[str, Any]:
        process = self._playback_process
        running = bool(process and process.poll() is None)
        elapsed = 0.0
        if running:
            elapsed = max(0.0, time.time() - self._playback_started_at)
        return {
            "running": running,
            "player": self._playback_player,
            "pid": process.pid if process else None,
            "elapsed": elapsed,
            "start_offset": self._playback_start_offset,
        }

    async def log_client_event(
        self, level: str, message: str, payload: dict[str, Any] | None = None
    ) -> bool:
        level_name = str(level or "info").strip().lower()
        normalized_message = self._trim_message(str(message or "").strip() or "event", 240)
        payload_suffix = ""
        if payload is not None:
            try:
                payload_text = json.dumps(payload, ensure_ascii=True, sort_keys=True)
            except Exception:
                payload_text = repr(payload)
            payload_suffix = f" payload={self._trim_message(payload_text, 1400)}"
        line = f"[client] {normalized_message}{payload_suffix}"
        if level_name == "error":
            decky.logger.error(line)
        elif level_name in {"warn", "warning"}:
            decky.logger.warning(line)
        elif level_name == "debug":
            decky.logger.debug(line)
        else:
            decky.logger.info(line)
        self._write_debug_log(level_name, line)
        return True

    async def get_localconfig_app_ids(self) -> dict[str, Any]:
        return {"app_ids": self._read_localconfig_app_ids()}

    async def get_steam_library_games(self) -> dict[str, Any]:
        games, installed_app_ids = await asyncio.to_thread(self._read_steam_library_games)
        return {
            "games": games,
            "installed_app_ids": sorted(installed_app_ids),
        }

    async def get_non_steam_shortcuts(self) -> dict[str, Any]:
        shortcuts = await asyncio.to_thread(self._read_non_steam_shortcuts)
        return {"shortcuts": shortcuts}

    async def resolve_store_app_names(self, app_ids: list[int]) -> dict[str, str]:
        unique_ids = sorted(
            {
                int(value)
                for value in app_ids or []
                if isinstance(value, (int, float, str)) and str(value).strip()
            }
        )
        unique_ids = [app_id for app_id in unique_ids if app_id > 0]
        if not unique_ids:
            return {}

        resolved: dict[str, str] = {}
        chunk_size = 20
        for index in range(0, len(unique_ids), chunk_size):
            chunk = unique_ids[index : index + chunk_size]
            try:
                resolved.update(
                    await asyncio.to_thread(self._resolve_store_app_names_chunk, chunk)
                )
            except Exception as error:
                decky.logger.error(
                    f"resolve_store_app_names chunk failed ({chunk[0]}..{chunk[-1]}): {error}"
                )

        unresolved_ids = [app_id for app_id in unique_ids if str(app_id) not in resolved]
        if unresolved_ids:
            decky.logger.info(
                f"resolve_store_app_names falling back for {len(unresolved_ids)} app ids"
            )

            semaphore = asyncio.Semaphore(2)

            async def resolve_one(app_id: int) -> tuple[int, str | None]:
                async with semaphore:
                    try:
                        community_name = await asyncio.to_thread(
                            self._resolve_steamcommunity_app_name, app_id
                        )
                        if community_name:
                            return app_id, community_name
                    except Exception as error:
                        decky.logger.error(
                            f"resolve_steamcommunity_app_name failed ({app_id}): {error}"
                        )
                    return app_id, None

            resolved_pairs = await asyncio.gather(
                *(resolve_one(app_id) for app_id in unresolved_ids)
            )
            for app_id, name in resolved_pairs:
                if name:
                    resolved[str(app_id)] = name
        return resolved

    @staticmethod
    def _playlist_entries(track: dict[str, Any]) -> list[dict[str, Any]]:
        return [{k: v for k, v in track.items() if k != "additional_tracks"},
                *track.get("additional_tracks", [])] if track.get("path") else []

    def _append_track(self, key: str, track: dict[str, Any]) -> None:
        previous = self._tracks.get(key)
        if not previous:
            self._tracks[key] = track
            return
        entries = self._playlist_entries(previous)
        # Adding the same file again is harmless and does not duplicate it.
        if any(item["path"] == track["path"] for item in entries):
            return
        self._tracks[key] = {**previous, "additional_tracks": [*entries[1:], track]}

    def _keep_playlist_entries(self, key: str, entries: list[dict[str, Any]]) -> None:
        if not entries:
            self._tracks.pop(key, None)
            return
        previous = self._tracks[key]
        self._tracks[key] = {**entries[0],
                             **{name: previous[name] for name in ("volume", "start_offset", "loop") if name in previous},
                             "additional_tracks": entries[1:]}

    async def move_playlist_track(self, key: str, path: str, direction: int) -> dict[str, dict[str, Any]]:
        if direction not in (-1, 1):
            raise ValueError("Invalid playlist direction")
        if key not in self._tracks:
            raise ValueError("Playlist no longer exists")
        entries = self._playlist_entries(self._tracks[key])
        index = next((i for i, item in enumerate(entries) if item["path"] == path), None)
        if index is None:
            raise ValueError("Song no longer exists in this playlist")
        destination = index + direction
        if not 0 <= destination < len(entries):
            return self._tracks
        entries[index], entries[destination] = entries[destination], entries[index]
        previous = self._tracks.copy()
        self._keep_playlist_entries(key, entries)
        try:
            self._save_tracks()
        except Exception:
            self._tracks = previous
            raise
        return self._tracks

    async def remove_playlist_track(self, key: str, path: str) -> dict[str, dict[str, Any]]:
        previous = self._tracks.copy()
        if key in self._tracks:
            self._keep_playlist_entries(key, [item for item in self._playlist_entries(self._tracks[key]) if item["path"] != path])
        try:
            self._save_tracks()
        except Exception:
            self._tracks = previous
            raise
        return self._tracks

    async def set_track(
        self, app_id: int, path: str, filename: str
    ) -> dict[str, dict[str, Any]]:
        key = str(app_id)
        decky.logger.info(f"set_track request app={app_id} path={path}")
        try:
            resolved = Path(path).expanduser().resolve()
            if not resolved.exists() or not resolved.is_file():
                raise ValueError(f"File not found or inaccessible: {resolved}")
            try:
                resolved.open("rb").close()
            except PermissionError as error:
                raise PermissionError(f"Permission denied: {resolved}") from error
            self._append_track(key, {
                "app_id": app_id,
                "assigned_at": time.time(),
                "path": str(resolved),
                "filename": filename,
                "volume": self._tracks.get(key, {}).get("volume", 1.0),
                "start_offset": self._tracks.get(key, {}).get("start_offset", 0.0),
                "loop": bool(self._tracks.get(key, {}).get("loop", True)),
            })
            self._save_tracks()
            decky.logger.info(f"set_track stored app={app_id} path={resolved}")
            return self._tracks
        except Exception as error:
            decky.logger.error(
                f"set_track failed app={app_id} path={path}: {error}"
            )
            raise

    async def load_track_audio(self, path: str) -> dict[str, Any]:
        resolved = Path(path).expanduser().resolve()
        decky.logger.info(f"load_track_audio path={resolved}")
        if not resolved.exists() or not resolved.is_file():
            raise FileNotFoundError(f"Audio file not found: {resolved}")

        try:
            data = resolved.read_bytes()
        except PermissionError as error:
            raise PermissionError(f"Permission denied: {resolved}") from error

        suffix = resolved.suffix.lower().lstrip(".")
        mime = {
            "mp3": "audio/mpeg",
            "aac": "audio/aac",
            "flac": "audio/flac",
            "ogg": "audio/ogg",
            "wav": "audio/wav",
            "m4a": "audio/mp4",
        }.get(suffix, "application/octet-stream")

        encoded = base64.b64encode(data).decode("ascii")
        stats = resolved.stat()
        decky.logger.info(
            f"load_track_audio served bytes={len(data)} mtime={stats.st_mtime}"
        )
        return {"data": encoded, "mime": mime, "mtime": stats.st_mtime}

    async def set_volume(
        self, app_id: int, volume: float
    ) -> dict[str, dict[str, Any]]:
        key = str(app_id)
        if key not in self._tracks:
            raise ValueError(f"No track found for app {app_id}")
        self._tracks[key]["volume"] = clamp(volume)
        self._save_tracks()
        return self._tracks

    async def set_start_offset(
        self, app_id: int, start_offset: float
    ) -> dict[str, dict[str, Any]]:
        key = str(app_id)
        if key not in self._tracks:
            raise ValueError(f"No track found for app {app_id}")
        self._tracks[key]["start_offset"] = clamp_seconds(start_offset)
        self._save_tracks()
        return self._tracks

    async def set_loop(self, app_id: int, loop: bool) -> dict[str, dict[str, Any]]:
        key = str(app_id)
        if key not in self._tracks:
            raise ValueError(f"No track found for app {app_id}")
        self._tracks[key]["loop"] = bool(loop)
        self._save_tracks()
        return self._tracks

    async def set_loop_points(
        self,
        key: str,
        path: str | None,
        loop_start: float | None,
        loop_end: float | None,
    ) -> dict[str, dict[str, Any]]:
        """Store optional loop points on a game, global, or store playlist entry.

        Backend players do not implement loop points; the browser player handles
        them. Pass None for both values to clear them.
        """
        if key not in self._tracks:
            raise ValueError(f"No track found for {key}")
        root = self._tracks[key]
        if path is None or path == root.get("path"):
            target = root
        else:
            target = next(
                (
                    item
                    for item in root.get("additional_tracks", [])
                    if item.get("path") == path
                ),
                None,
            )
            if target is None:
                raise ValueError("Song no longer exists in this playlist")
        normalized = normalize_loop_points(loop_start, loop_end)
        if normalized is None:
            target.pop("loop_start", None)
            target.pop("loop_end", None)
        else:
            target["loop_start"], target["loop_end"] = normalized
        self._save_tracks()
        return self._tracks

    async def remove_track(self, app_id: int) -> dict[str, dict[str, Any]]:
        self._tracks.pop(str(app_id), None)
        self._save_tracks()
        return self._tracks

    def _storage_path(self, file_id: str) -> Path:
        """Accept only relative IDs under our own non-symlink storage trees."""
        relative = Path(file_id)
        if relative.is_absolute() or ".." in relative.parts or len(relative.parts) < 2:
            raise ValueError("Invalid storage file")
        root = {"downloads": self._downloads_dir, "previews": self._preview_dir}.get(relative.parts[0])
        if root is None or root.is_symlink():
            raise ValueError("Only ThemeDeck downloads and previews can be deleted")
        candidate = root
        for part in relative.parts[1:]:
            candidate = candidate / part
            if candidate.is_symlink():
                raise ValueError("Symbolic links cannot be managed")
        if not candidate.resolve().is_relative_to(root.resolve()):
            raise ValueError("File is outside ThemeDeck storage")
        return candidate

    def _storage_references(self, path: Path) -> list[str]:
        resolved = path.resolve()
        return [key for key, track in self._tracks.items()
                if any(Path(item["path"]).expanduser().resolve() == resolved for item in self._playlist_entries(track))]

    async def get_song_storage(self) -> dict[str, Any]:
        files: list[dict[str, Any]] = []
        references: dict[Path, list[str]] = {}
        missing: list[str] = []
        for key, track in self._tracks.items():
            for item in self._playlist_entries(track):
                path = Path(item["path"]).expanduser().resolve()
                references.setdefault(path, []).append(key)
                if not path.is_file() and key not in missing:
                    missing.append(key)
        for category, root in (("downloads", self._downloads_dir), ("previews", self._preview_dir)):
            if not root.exists() or root.is_symlink():
                continue
            for directory, dirs, names in os.walk(root, followlinks=False):
                dirs[:] = [name for name in dirs if not (Path(directory) / name).is_symlink()]
                for name in names:
                    path = Path(directory) / name
                    file_id = f"{category}/{path.relative_to(root).as_posix()}"
                    try:
                        self._storage_path(file_id)
                        if not path.is_file():
                            continue
                        size = path.stat().st_size
                        refs = references.get(path.resolve(), [])
                    except (OSError, ValueError):
                        continue
                    files.append({"id": file_id, "name": name, "path": str(path),
                                  "category": category, "bytes": size, "assignments": refs})
        files.sort(key=lambda item: (-item["bytes"], item["id"]))
        return {"files": files, "total_bytes": sum(item["bytes"] for item in files),
                "download_bytes": sum(item["bytes"] for item in files if item["category"] == "downloads"),
                "preview_bytes": sum(item["bytes"] for item in files if item["category"] == "previews"),
                "unused_bytes": sum(item["bytes"] for item in files if not item["assignments"]),
                "missing_assignments": missing, "busy": self._storage_lock.locked()}

    def _delete_storage_file(
        self, file_id: str, remove_assignments: bool, known_refs: list[str] | None = None
    ) -> int:
        path = self._storage_path(file_id)
        refs = self._storage_references(path) if known_refs is None else known_refs
        if refs and not remove_assignments:
            raise ValueError("This file is assigned. Confirm removal of its assignments first.")
        if path.exists() and not path.is_file():
            raise ValueError("Select a file, not a folder")
        size = path.stat().st_size if path.exists() else 0
        previous = self._tracks.copy()
        for key in refs:
            self._keep_playlist_entries(key, [item for item in self._playlist_entries(self._tracks[key])
                                              if Path(item["path"]).expanduser().resolve() != path.resolve()])
        # Save before deleting; restore assignments if saving/deleting fails.
        try:
            if refs:
                self._save_tracks()
            path.unlink(missing_ok=True)
        except Exception:
            self._tracks = previous
            if refs:
                self._save_tracks()
            raise
        parent = path.parent
        root = self._downloads_dir if file_id.startswith("downloads/") else self._preview_dir
        while parent != root and parent.is_relative_to(root):
            try:
                parent.rmdir()
            except OSError:
                break
            parent = parent.parent
        return size

    async def delete_song_storage(
        self, file_id: str, remove_assignments: bool = False,
        expected_assignments: list[str] | None = None,
    ) -> dict[str, Any]:
        if self._storage_lock.locked():
            raise RuntimeError("A preview or download is in progress. Wait for it to finish before deleting files.")
        async with self._storage_lock:
            if expected_assignments is not None:
                actual = self._storage_references(self._storage_path(file_id))
                if set(actual) != set(expected_assignments):
                    raise ValueError("This file's assignments changed. Refresh storage and review them before deleting.")
            freed = self._delete_storage_file(file_id, remove_assignments)
        return {"freed_bytes": freed, "storage": await self.get_song_storage()}

    async def clean_song_storage(self, category: str) -> dict[str, Any]:
        if category not in {"previews", "unused"}:
            raise ValueError("Invalid cleanup category")
        if self._storage_lock.locked():
            raise RuntimeError("A preview or download is in progress. Wait for it to finish before cleaning storage.")
        freed = 0
        deleted = 0
        errors: list[str] = []
        async with self._storage_lock:
            storage = await self.get_song_storage()
            for item in storage["files"]:
                if item["assignments"] or (category == "previews" and item["category"] != "previews"):
                    continue
                try:
                    freed += self._delete_storage_file(item["id"], False, [])
                    deleted += 1
                except (OSError, ValueError) as error:
                    errors.append(f"{item['name']}: {error}")
        return {"freed_bytes": freed, "deleted": deleted, "errors": errors,
                "storage": await self.get_song_storage()}

    async def clear_missing_song_assignments(self) -> dict[str, Any]:
        # Clears broken references only; never deletes files, including local music.
        missing = (await self.get_song_storage())["missing_assignments"]
        previous = self._tracks.copy()
        for key in missing:
            self._keep_playlist_entries(key, [item for item in self._playlist_entries(self._tracks[key])
                                              if Path(item["path"]).expanduser().is_file()])
        try:
            self._save_tracks()
        except Exception:
            self._tracks = previous
            raise
        return await self.get_song_storage()

    async def get_track(self, app_id: int) -> dict[str, Any] | None:
        return self._tracks.get(str(app_id))

    async def get_global_track(self) -> dict[str, Any] | None:
        return self._tracks.get(self._global_track_key)

    async def set_global_track(self, path: str, filename: str) -> dict[str, Any]:
        decky.logger.info(f"set_global_track request path={path}")
        try:
            resolved = Path(path).expanduser().resolve()
            if not resolved.exists() or not resolved.is_file():
                raise ValueError(f"File not found or inaccessible: {resolved}")
            try:
                resolved.open("rb").close()
            except PermissionError as error:
                raise PermissionError(f"Permission denied: {resolved}") from error
            previous = self._tracks.get(self._global_track_key, {})
            self._append_track(self._global_track_key, {
                "scope": "global",
                "assigned_at": time.time(),
                "path": str(resolved),
                "filename": filename,
                "volume": previous.get("volume", 1.0),
                "start_offset": previous.get("start_offset", 0.0),
                "loop": bool(previous.get("loop", True)),
            })
            self._save_tracks()
            return self._tracks[self._global_track_key]
        except Exception as error:
            decky.logger.error(f"set_global_track failed path={path}: {error}")
            raise

    async def set_global_volume(self, volume: float) -> dict[str, Any]:
        if self._global_track_key not in self._tracks:
            raise ValueError("No global track found")
        self._tracks[self._global_track_key]["volume"] = clamp(volume)
        self._save_tracks()
        return self._tracks[self._global_track_key]

    async def set_global_start_offset(self, start_offset: float) -> dict[str, Any]:
        if self._global_track_key not in self._tracks:
            raise ValueError("No global track found")
        self._tracks[self._global_track_key]["start_offset"] = clamp_seconds(
            start_offset
        )
        self._save_tracks()
        return self._tracks[self._global_track_key]

    async def set_global_loop(self, loop: bool) -> dict[str, Any]:
        if self._global_track_key not in self._tracks:
            raise ValueError("No global track found")
        self._tracks[self._global_track_key]["loop"] = bool(loop)
        self._save_tracks()
        return self._tracks[self._global_track_key]

    async def remove_global_track(self) -> dict[str, dict[str, Any]]:
        self._tracks.pop(self._global_track_key, None)
        self._save_tracks()
        return self._tracks

    async def get_store_track(self) -> dict[str, Any] | None:
        return self._tracks.get(self._store_track_key)

    async def set_store_track(self, path: str, filename: str) -> dict[str, Any]:
        decky.logger.info(f"set_store_track request path={path}")
        try:
            resolved = Path(path).expanduser().resolve()
            if not resolved.exists() or not resolved.is_file():
                raise ValueError(f"File not found or inaccessible: {resolved}")
            try:
                resolved.open("rb").close()
            except PermissionError as error:
                raise PermissionError(f"Permission denied: {resolved}") from error
            previous = self._tracks.get(self._store_track_key, {})
            self._append_track(self._store_track_key, {
                "scope": "store",
                "assigned_at": time.time(),
                "path": str(resolved),
                "filename": filename,
                "volume": previous.get("volume", 1.0),
                "start_offset": previous.get("start_offset", 0.0),
                "loop": bool(previous.get("loop", True)),
            })
            self._save_tracks()
            return self._tracks[self._store_track_key]
        except Exception as error:
            decky.logger.error(f"set_store_track failed path={path}: {error}")
            raise

    async def set_store_volume(self, volume: float) -> dict[str, Any]:
        if self._store_track_key not in self._tracks:
            raise ValueError("No store track found")
        self._tracks[self._store_track_key]["volume"] = clamp(volume)
        self._save_tracks()
        return self._tracks[self._store_track_key]

    async def set_store_start_offset(self, start_offset: float) -> dict[str, Any]:
        if self._store_track_key not in self._tracks:
            raise ValueError("No store track found")
        self._tracks[self._store_track_key]["start_offset"] = clamp_seconds(
            start_offset
        )
        self._save_tracks()
        return self._tracks[self._store_track_key]

    async def set_store_loop(self, loop: bool) -> dict[str, Any]:
        if self._store_track_key not in self._tracks:
            raise ValueError("No store track found")
        self._tracks[self._store_track_key]["loop"] = bool(loop)
        self._save_tracks()
        return self._tracks[self._store_track_key]

    async def remove_store_track(self) -> dict[str, dict[str, Any]]:
        self._tracks.pop(self._store_track_key, None)
        self._save_tracks()
        return self._tracks

    async def get_local_file_roots(self) -> dict[str, Any]:
        home = Path.home()
        shortcuts: list[dict[str, str]] = [{"label": "Home", "path": str(home)}]
        for label, child in (("Music", "Music"), ("Downloads", "Downloads")):
            candidate = home / child
            if candidate.is_dir():
                shortcuts.append({"label": label, "path": str(candidate)})
        if not self._is_windows:
            sd_card = Path("/run/media/mmcblk0p1")
            if sd_card.is_dir():
                shortcuts.append({"label": "SD card", "path": str(sd_card)})
        root = Path(home.anchor or os.sep)
        shortcuts.append({"label": "Root", "path": str(root)})
        return {
            "home": str(home),
            "separator": os.sep,
            "shortcuts": shortcuts,
        }

    async def list_directory(
        self, path: str | None = None
    ) -> dict[str, Any]:
        base = path or os.path.expanduser("~")
        resolved = Path(os.path.expanduser(base)).resolve()
        if not resolved.exists():
            resolved = resolved.parent
        if not resolved.exists() or not resolved.is_dir():
            resolved = Path(os.path.expanduser("~"))
        decky.logger.info(f"Listing directory: {resolved}")

        directories: list[str] = []
        files: list[str] = []

        try:
            for entry in sorted(resolved.iterdir(), key=lambda p: p.name.lower()):
                try:
                    if entry.is_dir():
                        directories.append(entry.name)
                    elif entry.is_file():
                        files.append(entry.name)
                except PermissionError:
                    continue
        except Exception as error:
            decky.logger.error(f"Failed to list directory {resolved}: {error}")

        parent = resolved.parent
        return {
            "path": str(resolved),
            "parent": "" if parent == resolved else str(parent),
            "dirs": directories,
            "files": files,
        }

    async def get_yt_dlp_status(self) -> dict[str, Any]:
        invocation = await self._working_yt_dlp_invocation()
        installed = bool(invocation)
        deno_path = self._resolve_deno_path()
        deno_version = await self._get_deno_version(deno_path) if deno_path else None
        deno_installed = bool(deno_path and self._is_supported_deno_version(deno_version))
        status: dict[str, Any] = {
            "installed": installed,
            "path": invocation["path"] if invocation else "",
            "source": "none",
            "version": "",
            "deno_installed": deno_installed,
            "deno_path": str(deno_path) if deno_path else "",
            "deno_version": deno_version or "",
            "cookies_browser": "firefox" if self._use_firefox_cookies else "",
            "firefox_cookies_enabled": self._use_firefox_cookies,
            "ready": installed and deno_installed,
        }
        if not invocation:
            self._log_info("yt-dlp status: not installed")
            return status
        status["source"] = invocation["source"]
        version = await self._get_yt_dlp_version(invocation)
        if version:
            status["version"] = version
        self._log_info(
            f"yt-dlp status source={status.get('source')} "
            f"path={status.get('path')} version={status.get('version') or 'unknown'} "
            f"deno={deno_version or 'not installed'} ready={status.get('ready')}"
        )
        return status

    async def set_youtube_firefox_cookies(self, enabled: bool) -> dict[str, Any]:
        previous = self._use_firefox_cookies
        self._use_firefox_cookies = enabled is True
        try:
            self._save_youtube_support_settings()
        except Exception:
            self._use_firefox_cookies = previous
            raise
        self._log_info(
            "YouTube Firefox cookie access "
            f"{'enabled' if self._use_firefox_cookies else 'disabled'}"
        )
        return await self.get_yt_dlp_status()

    async def _finish_youtube_support_setup(self) -> dict[str, Any]:
        deno_error = await self._ensure_deno()
        if deno_error:
            raise RuntimeError(
                f"yt-dlp installed, but Deno setup failed: {deno_error}"
            )

        status = await self.get_yt_dlp_status()
        if not status.get("installed"):
            raise RuntimeError("yt-dlp update completed but executable was not found")
        if not status.get("deno_installed"):
            raise RuntimeError("Deno setup completed but a supported executable was not found")
        return status

    async def update_yt_dlp(self) -> dict[str, Any]:
        self._log_info("yt-dlp update requested")
        self._bin_dir.mkdir(parents=True, exist_ok=True)
        venv_error = await self._install_yt_dlp_in_venv()
        if venv_error:
            self._log_warning(f"yt-dlp venv install/update failed: {venv_error}")
        else:
            self._set_preferred_yt_dlp_source("venv")
            self._log_info("yt-dlp venv install/update completed")
        status = await self.get_yt_dlp_status()
        if not venv_error and status.get("source") == "venv":
            status = await self._finish_youtube_support_setup()
            if status.get("version"):
                self._log_info(
                    "YouTube support available via "
                    f"{status.get('source')} yt-dlp {status.get('version')} and "
                    f"Deno {status.get('deno_version') or 'unknown'}"
                )
            return status

        file_descriptor, temp_name = tempfile.mkstemp(
            prefix="yt-dlp-", dir=str(self._bin_dir)
        )
        os.close(file_descriptor)
        temp_path = Path(temp_name)
        try:
            await self._download_yt_dlp_binary(temp_path)
            temp_path.chmod(0o755)
            temp_path.replace(self._yt_dlp_path)
            version = await self._get_yt_dlp_version(
                {
                    "command": [str(self._yt_dlp_path)],
                    "env": None,
                }
            )
            if not version:
                raise RuntimeError(
                    f"Installed file is not executable: {self._yt_dlp_path}"
                )
            self._set_preferred_yt_dlp_source("local")
            self._log_info(f"yt-dlp local binary updated successfully ({version})")
        except Exception as error:
            self._log_error(f"Failed to update yt-dlp local binary: {error}")
            pip_error = await self._try_install_yt_dlp_with_pip()
            if pip_error:
                self._log_warning(f"yt-dlp user pip fallback failed: {pip_error}")
            else:
                self._set_preferred_yt_dlp_source("system")
            status = await self.get_yt_dlp_status()
            if not pip_error and status.get("source") == "system":
                self._log_info("yt-dlp became available via pip/system fallback")
                return await self._finish_youtube_support_setup()
            summary = self._trim_message(str(error), 140)
            if venv_error:
                summary = self._trim_message(f"{summary}; venv: {venv_error}", 220)
            if pip_error:
                summary = self._trim_message(f"{summary}; pip: {pip_error}", 220)
            raise RuntimeError(f"Failed to update yt-dlp: {summary}") from error
        finally:
            if temp_path.exists():
                try:
                    temp_path.unlink()
                except OSError:
                    pass
        status = await self._finish_youtube_support_setup()
        self._log_info(
            f"yt-dlp update finished source={status.get('source')} "
            f"version={status.get('version') or 'unknown'} "
            f"deno={status.get('deno_version') or 'unknown'}"
        )
        return status

    async def search_youtube(self, query: str, limit: int = 10) -> dict[str, Any]:
        try:
            cleaned_query = (query or "").strip()
            if not cleaned_query:
                raise ValueError("Search query is required")

            self._log_info(
                f"youtube search preflight query={cleaned_query!r} "
                f"platform={platform.system()} deno={self._resolve_deno_path()}"
            )
            yt_dlp = await self._require_yt_dlp_invocation()
            safe_limit = max(1, min(int(limit), 25))

            search_queries = self._youtube_search_candidates(cleaned_query)
            results: list[dict[str, Any]] = []
            last_stdout = ""
            for search_query in search_queries:
                self._log_info(
                    f"youtube search requested query={search_query!r} "
                    f"source={yt_dlp.get('source')} path={yt_dlp.get('path')}"
                )
                command = [
                    *yt_dlp["command"],
                    *self._youtube_access_args(),
                    "--no-warnings",
                    "--no-check-certificate",
                    "--ignore-config",
                    "--skip-download",
                    "--flat-playlist",
                    "--dump-json",
                    f"ytsearch{safe_limit}:{search_query}",
                ]
                result = await self._run_command(command, timeout=90, env=yt_dlp["env"])
                last_stdout = result.stdout or ""
                if result.returncode != 0:
                    raise RuntimeError(self._command_error(result, "YouTube search failed"))

                results = self._parse_youtube_search_json_lines(last_stdout)
                if results:
                    if search_query != cleaned_query:
                        self._log_info(
                            f"youtube search fallback succeeded original={cleaned_query!r} "
                            f"fallback={search_query!r}"
                        )
                    break

                self._log_warning(
                    f"youtube search returned no parseable results query={search_query!r} "
                    f"stdout_sample={self._trim_message(last_stdout, 500)!r}"
                )

            self._log_info(
                f"youtube search completed query={cleaned_query!r} results={len(results)}"
            )
            return {"results": results}
        except Exception as error:
            self._log_error(f"search_youtube failed query={query!r}: {error}")
            self._log_error(traceback.format_exc())
            raise

    async def get_youtube_preview_stream(self, video_url: str) -> dict[str, Any]:
        try:
            async with self._storage_lock:
                return await self._prepare_youtube_preview(video_url)
        except Exception:
            self._log_error(f"YouTube preview failed:\n{traceback.format_exc()}")
            raise

    async def _prepare_youtube_preview(self, video_url: str) -> dict[str, Any]:
        yt_dlp = await self._require_yt_dlp_invocation()
        normalized_url = self._normalize_download_url(video_url)
        video_id = self._extract_youtube_video_id(normalized_url)
        preview_key = re.sub(r"[^A-Za-z0-9_-]+", "_", video_id or "preview")[:80]
        preview_dir = self._preview_dir / preview_key
        preview_dir.mkdir(parents=True, exist_ok=True)
        self._log_info(f"youtube preview requested url={normalized_url} key={preview_key}")

        cached_path = self._find_latest_audio_file(preview_dir)
        if cached_path:
            self._log_info(f"youtube preview using cached file={cached_path}")
            payload = await self.load_track_audio(str(cached_path))
            payload["path"] = str(cached_path)
            return payload

        command = [
            *yt_dlp["command"],
            *self._youtube_access_args(),
            "--no-warnings",
            "--no-check-certificate",
            "--no-playlist",
            # YouTube supplies browser-playable AAC/M4A directly. Avoid the
            # MP3 postprocessor, which needs system ffmpeg/ffprobe after OS updates.
            "--ignore-config",
            "--format",
            self._media_format_selector(normalized_url),
            "--fixup",
            "never",
            "--restrict-filenames",
            "--force-overwrites",
            "--paths",
            str(preview_dir),
            "-o",
            "preview.%(ext)s",
            "--print",
            "after_move:filepath",
            normalized_url,
        ]
        result = await self._run_command(command, timeout=240, env=yt_dlp["env"])
        if result.returncode != 0:
            raise RuntimeError(
                self._command_error(result, "Failed to prepare preview audio")
            )
        output_lines = [
            line.strip() for line in (result.stdout or "").splitlines() if line.strip()
        ]
        preview_path = self._extract_downloaded_path(output_lines, preview_dir)
        if not preview_path:
            preview_path = self._find_latest_audio_file(preview_dir)
        if not preview_path:
            raise RuntimeError("Preview completed but no audio file was found")
        self._log_info(f"youtube preview prepared file={preview_path}")
        payload = await self.load_track_audio(str(preview_path))
        payload["path"] = str(preview_path)
        return payload

    async def download_youtube_audio(
        self, app_id: int, video_url: str, skip_if_existing: bool = False
    ) -> dict[str, Any]:
        async with self._storage_lock:
            return await self._download_youtube_audio(
                app_id, video_url, bool(skip_if_existing)
            )

    def _assignment_has_existing_track(self, key: str) -> bool:
        root = self._tracks.get(key)
        if not isinstance(root, dict) or not root.get("path"):
            return False
        return bool(root.get("path")) or bool(root.get("additional_tracks"))

    def _discard_unreferenced_download(self, path: Path) -> None:
        """Remove a freshly fetched auto-download file if it was not assigned."""
        try:
            resolved = path.expanduser().resolve()
            if not resolved.is_file() or not resolved.is_relative_to(self._downloads_dir.resolve()):
                return
            for track in self._tracks.values():
                for item in self._playlist_entries(track):
                    if Path(item["path"]).expanduser().resolve() == resolved:
                        return
            resolved.unlink()
        except (OSError, ValueError):
            pass

    async def _download_youtube_audio(
        self, app_id: int, video_url: str, skip_if_existing: bool = False
    ) -> dict[str, Any]:
        if app_id <= 0 and app_id not in (-1, -2):
            raise ValueError("Invalid app id")

        normalized_url = self._normalize_download_url(video_url)
        video_id = self._extract_youtube_video_id(normalized_url)
        key = self._global_track_key if app_id == -1 else self._store_track_key if app_id == -2 else str(app_id)
        if skip_if_existing and self._assignment_has_existing_track(key):
            self._log_info(f"youtube auto download skipped existing assignment app={app_id}")
            return {"tracks": self._tracks, "path": "", "filename": "", "skipped": True}
        yt_dlp = await self._require_yt_dlp_invocation()
        app_download_dir = self._downloads_dir / ("global" if app_id == -1 else "store" if app_id == -2 else str(app_id))
        app_download_dir.mkdir(parents=True, exist_ok=True)
        self._log_info(
            f"youtube download requested app={app_id} url={normalized_url} "
            f"video_id={video_id} source={yt_dlp.get('source')} path={yt_dlp.get('path')}"
        )

        command = [
            *yt_dlp["command"],
            *self._youtube_access_args(),
            "--no-warnings",
            "--no-check-certificate",
            "--no-playlist",
            # YouTube supplies browser-playable AAC/M4A directly. Avoid the
            # MP3 postprocessor, which needs system ffmpeg/ffprobe after OS updates.
            "--ignore-config",
            "--format",
            self._media_format_selector(normalized_url),
            "--fixup",
            "never",
            "--restrict-filenames",
            "--force-overwrites",
            "--paths",
            str(app_download_dir),
            "-o",
            "%(title).150B [%(id)s].%(ext)s",
            "--print",
            "after_move:filepath",
            normalized_url,
        ]
        result = await self._run_command(command, timeout=900, env=yt_dlp["env"])
        if result.returncode != 0:
            raise RuntimeError(
                self._command_error(result, "YouTube download failed")
            )

        output_lines = [
            line.strip() for line in (result.stdout or "").splitlines() if line.strip()
        ]
        downloaded_path = self._extract_downloaded_path(output_lines, app_download_dir)
        if not downloaded_path:
            downloaded_path = self._find_latest_audio_file(app_download_dir)
        if not downloaded_path:
            raise RuntimeError("Download completed but no audio file was found")

        # A manual assignment may arrive while the download is running. Never
        # let bulk auto-assignment append a second song over that choice.
        if skip_if_existing and self._assignment_has_existing_track(key):
            self._discard_unreferenced_download(downloaded_path)
            self._log_info(f"youtube auto download skipped late assignment app={app_id}")
            return {"tracks": self._tracks, "path": "", "filename": "", "skipped": True}

        if app_id == -1:
            await self.set_global_track(str(downloaded_path), downloaded_path.name)
        elif app_id == -2:
            await self.set_store_track(str(downloaded_path), downloaded_path.name)
        else:
            await self.set_track(app_id, str(downloaded_path), downloaded_path.name)
        tracks = self._tracks
        root = self._tracks[key]
        target = root if root["path"] == str(downloaded_path) else next(item for item in root.get("additional_tracks", []) if item["path"] == str(downloaded_path))
        target["youtube_id"] = video_id
        self._save_tracks()
        self._log_info(f"youtube download assigned app={app_id} file={downloaded_path}")
        return {
            "tracks": tracks,
            "path": str(downloaded_path),
            "filename": downloaded_path.name,
        }

    def _load_navidrome_settings(self) -> None:
        self._navidrome_config = None
        self._navidrome_connected = False
        if not self._navidrome_settings_file.exists():
            return
        try:
            try:
                os.chmod(self._navidrome_settings_file, 0o600)
            except OSError:
                pass
            with self._navidrome_settings_file.open("r", encoding="utf-8") as handle:
                data = json.load(handle)
            if not isinstance(data, dict):
                raise ValueError("settings root must be an object")
            allow_insecure = data.get("allow_insecure_http") is True
            info = normalize_navidrome_base_url(str(data.get("url") or ""), allow_insecure)
            username = str(data.get("username") or "").strip()
            password = data.get("password")
            if not username or len(username) > 256:
                raise ValueError("username is missing")
            if not isinstance(password, str) or not password or len(password) > 4096:
                raise ValueError("password is missing")
            self._navidrome_config = {
                "url": info["url"],
                "scheme": info["scheme"],
                "hostname": info["hostname"],
                "username": username,
                "password": password,
                "allow_insecure_http": allow_insecure,
                "insecure_http": info["insecure_http"],
                "http_warning": info["http_warning"],
            }
        except Exception:
            # Never log file contents, URLs with credentials, or passwords.
            self._log_warning(
                "Navidrome settings could not be loaded; reconfigure or clear navidrome.json"
            )
            self._navidrome_config = None

    def _save_navidrome_settings(self, config: dict[str, Any]) -> None:
        self._settings_dir.mkdir(parents=True, exist_ok=True)
        payload = {
            "url": config["url"],
            "username": config["username"],
            "password": config["password"],
            "allow_insecure_http": bool(config.get("allow_insecure_http")),
        }
        fd, temp_name = tempfile.mkstemp(
            prefix="navidrome-", suffix=".tmp", dir=str(self._settings_dir)
        )
        try:
            if hasattr(os, "fchmod"):
                try:
                    os.fchmod(fd, 0o600)
                except OSError:
                    pass
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump(payload, handle, indent=2)
                handle.flush()
                os.fsync(handle.fileno())
            try:
                os.chmod(temp_name, 0o600)
            except OSError:
                pass
            os.replace(temp_name, self._navidrome_settings_file)
            try:
                os.chmod(self._navidrome_settings_file, 0o600)
            except OSError:
                pass
        finally:
            if os.path.exists(temp_name):
                try:
                    os.unlink(temp_name)
                except OSError:
                    pass

    def _navidrome_status(self, connected: bool | None = None) -> dict[str, Any]:
        config = self._navidrome_config
        if not config:
            return {
                "configured": False,
                "url": "",
                "username": "",
                "insecure_http": False,
                "http_warning": "",
                "connected": False,
            }
        return {
            "configured": True,
            "url": config["url"],
            "username": config["username"],
            "insecure_http": bool(config.get("insecure_http")),
            "http_warning": str(config.get("http_warning") or ""),
            "connected": self._navidrome_connected if connected is None else bool(connected),
        }

    async def get_navidrome_status(self) -> dict[str, Any]:
        return self._navidrome_status()

    async def configure_navidrome(
        self,
        url: str,
        username: str,
        password: str,
        allow_insecure_http: bool = False,
    ) -> dict[str, Any]:
        allow_insecure = allow_insecure_http is True
        info = normalize_navidrome_base_url(url, allow_insecure)
        clean_username = str(username or "").strip()
        if not clean_username:
            raise ValueError("Navidrome username is required")
        if len(clean_username) > 256:
            raise ValueError("Navidrome username is too long")
        if not isinstance(password, str) or not password:
            raise ValueError("Navidrome password is required")
        if len(password) > 4096:
            raise ValueError("Navidrome password is too long")
        config = {
            "url": info["url"],
            "scheme": info["scheme"],
            "hostname": info["hostname"],
            "username": clean_username,
            "password": password,
            "allow_insecure_http": allow_insecure,
            "insecure_http": info["insecure_http"],
            "http_warning": info["http_warning"],
        }
        self._save_navidrome_settings(config)
        self._navidrome_config = config
        self._navidrome_connected = False
        self._log_info(
            f"Navidrome settings saved insecure_http={info['insecure_http']}"
        )
        return self._navidrome_status(False)

    async def clear_navidrome_settings(self) -> dict[str, Any]:
        self._navidrome_config = None
        self._navidrome_connected = False
        try:
            path = self._navidrome_settings_file
            if path.exists():
                try:
                    size = min(path.stat().st_size, 1024 * 1024)
                    with path.open("wb") as handle:
                        handle.write(b"\0" * size)
                        handle.flush()
                        os.fsync(handle.fileno())
                except OSError:
                    pass
                path.unlink(missing_ok=True)
        except OSError:
            self._log_warning("Navidrome settings file could not be fully cleared")
        self._log_info("Navidrome settings cleared")
        return self._navidrome_status(False)

    def _require_navidrome_config(self) -> dict[str, Any]:
        if not self._navidrome_config:
            raise RuntimeError(
                "Navidrome is not configured. Open Navidrome settings and connect a server."
            )
        return self._navidrome_config

    @staticmethod
    def _navidrome_auth_params(
        config: dict[str, Any], secrets_sink: list[str] | None = None
    ) -> dict[str, str]:
        salt = secrets.token_hex(8)
        token = hashlib.md5((config["password"] + salt).encode("utf-8")).hexdigest()
        if secrets_sink is not None:
            secrets_sink.extend([token, salt])
        return {
            "u": config["username"],
            "t": token,
            "s": salt,
            "v": NAVIDROME_API_VERSION,
            "c": NAVIDROME_CLIENT,
            "f": "json",
        }

    def _navidrome_opener(self, base_url: str) -> urllib.request.OpenerDirector:
        # Default HTTPS handler keeps certificate verification enabled.
        return urllib.request.build_opener(
            _NavidromeSameOriginRedirectHandler(base_url)
        )

    @staticmethod
    def _redact_navidrome_secret(message: str, secret: str, placeholder: str) -> str:
        if not secret:
            return message
        variants = {secret}
        if len(secret) >= 2:
            variants.update({secret.upper(), secret.lower()})
        encoded = urllib.parse.quote(secret, safe="")
        variants.update(
            {
                encoded,
                urllib.parse.quote_plus(secret),
                urllib.parse.quote(secret, safe="/"),
                urllib.parse.quote(encoded, safe=""),
                urllib.parse.quote_plus(encoded),
            }
        )
        for variant in sorted((value for value in variants if value), key=len, reverse=True):
            if len(variant) >= 2:
                message = message.replace(variant, placeholder)
            else:
                pattern = (
                    r"(?<![A-Za-z0-9])"
                    + re.escape(variant)
                    + r"(?![A-Za-z0-9])"
                )
                message = re.sub(pattern, placeholder, message)
        if any(char.isspace() for char in secret):
            parts = [part for part in secret.split() if part]
            if len(parts) >= 2:
                pattern = r"\s+".join(re.escape(part) for part in parts)
                message = re.sub(pattern, placeholder, message)
            elif len(parts) == 1:
                part = parts[0]
                if len(part) >= 2:
                    message = message.replace(part, placeholder)
                else:
                    pattern = (
                        r"(?<![A-Za-z0-9])"
                        + re.escape(part)
                        + r"(?![A-Za-z0-9])"
                    )
                    message = re.sub(pattern, placeholder, message)
        return message

    @staticmethod
    def _sanitize_navidrome_message(
        text: Any,
        config: dict[str, Any] | None = None,
        secrets_list: list[str] | None = None,
    ) -> str:
        placeholder = "\x00THEMEDECK_REDACTED\x00"
        message = str(text or "")
        secret_values: list[str] = []
        if config:
            password = str(config.get("password") or "")
            if password:
                secret_values.append(password)
        if secrets_list:
            secret_values.extend(str(item) for item in secrets_list if item)
        for secret in sorted(set(secret_values), key=len, reverse=True):
            message = Plugin._redact_navidrome_secret(message, secret, placeholder)

        # Query strings, including percent-encoded forms.
        message = re.sub(
            r"(?i)((?:\?|&|%3[fF]|%26)(?:t|s|p|u|token|password|salt)(?:=|%3[dD]))(?:(?!%26)[^&\s])*",
            lambda match: match.group(1) + placeholder,
            message,
        )
        # Key/value and JSON-style fields.
        message = re.sub(
            r"(?i)([\"']?(?:t|s|p|u|token|password|salt)[\"']?\s*(?:[:=]|is\b)\s*[\"']?)([^\"'&\s,;}\]]+)",
            lambda match: match.group(1) + placeholder,
            message,
        )
        # Unlabelled/raw token or salt echoes after the word token/salt.
        stopwords = {
            "auth", "authentication", "expired", "invalid", "is", "missing",
            "not", "required", "support", "supported", "type", "unsupported", "was",
        }

        def redact_context(match: re.Match[str]) -> str:
            label = match.group(1)
            value = match.group(3)
            if value.lower().rstrip(".,:;!?)]}") in stopwords:
                return match.group(0)
            return f"{label} {placeholder}"

        message = re.sub(
            r"(?i)\b(token|salt)\b\s*(?:(?:is|was)\b\s*|[:=]\s*)?([\"']?)([^\s\"',;&}\]]+)\2",
            redact_context,
            message,
        )
        message = re.sub(r"(?i)(https?://)[^/\s@]+@", r"\1[redacted]@", message)
        message = " ".join(message.split())
        message = message.replace(placeholder, "[redacted]")
        return message[:300]

    @classmethod
    def _navidrome_safe_error(
        cls,
        error: Exception,
        config: dict[str, Any] | None = None,
        secrets_list: list[str] | None = None,
    ) -> str:
        if isinstance(error, urllib.error.HTTPError):
            detail = ""
            code = None
            try:
                raw = error.read(8192)
                parsed = json.loads(raw.decode("utf-8", errors="replace"))
                body = parsed.get("subsonic-response") if isinstance(parsed, dict) else None
                err = body.get("error") if isinstance(body, dict) else None
                if isinstance(err, dict):
                    code = err.get("code")
                    detail = str(err.get("message") or "")
                elif isinstance(body, dict) and body.get("status") == "failed":
                    detail = ""
            except Exception:
                pass
            if error.code in (401, 403):
                message = f"Navidrome authentication or access failed (HTTP {error.code})"
            else:
                message = f"Navidrome server returned HTTP {error.code}"
            if code in (40, 41, 42, 44):
                return cls._sanitize_navidrome_message(
                    cls._navidrome_auth_error_message(code, detail),
                    config,
                    secrets_list,
                )
            if detail:
                message = f"{message}: {detail}"
            return cls._sanitize_navidrome_message(message, config, secrets_list)
        if isinstance(error, urllib.error.URLError):
            reason = error.reason
            text = str(reason)
            lowered = text.lower()
            if isinstance(reason, ssl.SSLError) or "certificate_verify_failed" in lowered or "certificate verify failed" in lowered:
                message = "Navidrome TLS certificate verification failed"
            elif isinstance(reason, (socket.timeout, TimeoutError)):
                message = "Navidrome request timed out"
            elif "redirect" in lowered:
                message = text
            else:
                message = f"Could not reach Navidrome server: {text}"
            return cls._sanitize_navidrome_message(message, config, secrets_list)
        if isinstance(error, (socket.timeout, TimeoutError)):
            return "Navidrome request timed out"
        if isinstance(error, ssl.SSLError):
            return "Navidrome TLS connection failed"
        return cls._sanitize_navidrome_message(str(error), config, secrets_list)

    @staticmethod
    def _navidrome_auth_error_message(code: Any, detail: str = "") -> str:
        messages = {
            40: "Navidrome authentication failed. Check the username and password.",
            41: "This Navidrome server does not support token authentication.",
            42: "This Navidrome server requires a different authentication method.",
            44: "Navidrome rejected this login or it lacks permission.",
        }
        if code in messages:
            return messages[code]
        if detail:
            return f"Navidrome request failed (code {code}): {detail}"
        return f"Navidrome request failed (code {code})"

    def _navidrome_request_json(
        self,
        config: dict[str, Any],
        endpoint: str,
        params: dict[str, Any] | None = None,
        timeout: int = 20,
        secrets_sink: list[str] | None = None,
    ) -> dict[str, Any]:
        if not re.fullmatch(r"[a-z0-9]+", endpoint or ""):
            raise RuntimeError("Invalid Navidrome API endpoint")
        query = {**self._navidrome_auth_params(config, secrets_sink)}
        if params:
            query.update({str(key): str(value) for key, value in params.items()})
        url = (
            f"{config['url']}/rest/{endpoint}.view?"
            f"{urllib.parse.urlencode(query)}"
        )
        request = urllib.request.Request(
            url,
            headers={
                "User-Agent": "ThemeDeck/4 (+Decky Loader)",
                "Accept": "application/json",
            },
        )
        with self._navidrome_opener(config["url"]).open(
            request, timeout=timeout
        ) as response:
            status = getattr(response, "status", 200)
            if status != 200:
                raise RuntimeError(f"Navidrome server returned HTTP {status}")
            data = response.read(NAVIDROME_MAX_JSON_BYTES + 1)
        if len(data) > NAVIDROME_MAX_JSON_BYTES:
            raise RuntimeError("Navidrome response was too large")
        try:
            parsed = json.loads(data.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError, ValueError) as error:
            raise RuntimeError("Navidrome returned an invalid JSON response") from error
        body = parsed.get("subsonic-response") if isinstance(parsed, dict) else None
        if not isinstance(body, dict):
            raise RuntimeError("Navidrome returned an unexpected response")
        if body.get("status") == "ok":
            return body
        error_info = body.get("error") if isinstance(body.get("error"), dict) else {}
        code = error_info.get("code")
        detail = self._sanitize_navidrome_message(
            error_info.get("message") or "", config, secrets_sink
        )
        if code in (40, 41, 42, 44) or code == 43:
            message = self._navidrome_auth_error_message(code, detail)
            if code == 43:
                message = f"Navidrome trial expired (code 43){': ' + detail if detail else ''}"
            raise RuntimeError(message)
        if code is not None:
            raise RuntimeError(
                f"Navidrome request failed (code {code}){': ' + detail if detail else ''}"
            )
        raise RuntimeError(
            f"Navidrome request failed{': ' + detail if detail else ''}"
        )

    async def _navidrome_call_json(
        self,
        config: dict[str, Any],
        endpoint: str,
        params: dict[str, Any] | None = None,
        timeout: int = 20,
    ) -> dict[str, Any]:
        request_secrets: list[str] = []
        try:
            body = await asyncio.to_thread(
                self._navidrome_request_json,
                config,
                endpoint,
                params,
                timeout,
                request_secrets,
            )
            if self._navidrome_config is config:
                self._navidrome_connected = True
            return body
        except Exception as error:
            if self._navidrome_config is config:
                self._navidrome_connected = False
            message = self._navidrome_safe_error(error, config, request_secrets)
            self._log_warning(f"Navidrome {endpoint} failed: {message}")
            raise RuntimeError(message) from None

    async def test_navidrome_connection(self) -> dict[str, Any]:
        config = self._require_navidrome_config()
        body = await self._navidrome_call_json(config, "ping", {}, timeout=15)
        if self._navidrome_config is not config:
            raise RuntimeError(
                "Navidrome settings changed during the connection test. Try again."
            )
        status = self._navidrome_status(True)
        status["ok"] = True
        status["server_version"] = str(body.get("version") or "")[:64]
        status["server_type"] = str(body.get("type") or "")[:64]
        self._log_info(
            f"Navidrome connection test succeeded server_version={status['server_version'] or 'unknown'}"
        )
        return status

    @staticmethod
    def _normalize_navidrome_song(raw: Any) -> dict[str, Any] | None:
        if not isinstance(raw, dict):
            return None
        song_id = raw.get("id")
        if isinstance(song_id, bool) or not isinstance(song_id, (str, int)):
            return None
        clean_id = str(song_id).strip()
        if not clean_id or len(clean_id) > 512 or any(ord(c) < 32 for c in clean_id):
            return None

        def text(name: str, limit: int = 300) -> str:
            value = raw.get(name)
            if not isinstance(value, (str, int, float)):
                return ""
            return " ".join(str(value).split())[:limit]

        def number(name: str) -> float:
            value = raw.get(name)
            if isinstance(value, bool) or value is None:
                return 0.0
            try:
                parsed = float(value)
            except (TypeError, ValueError):
                return 0.0
            if not math.isfinite(parsed) or parsed < 0:
                return 0.0
            return parsed

        size_value = number("size")
        bitrate_value = number("bitRate")
        return {
            "id": clean_id,
            "title": text("title") or text("name") or "Unknown title",
            "artist": text("artist"),
            "album": text("album"),
            "duration": int(number("duration")),
            "suffix": text("suffix", 16).lower(),
            "content_type": text("contentType", 80).lower(),
            "size": int(size_value) if size_value else 0,
            "bit_rate": int(bitrate_value) if bitrate_value else 0,
        }

    async def search_navidrome(
        self, query: str, limit: int = 20, offset: int = 0
    ) -> dict[str, Any]:
        config = self._require_navidrome_config()
        clean_query = " ".join(str(query or "").split())[:200]
        if not clean_query:
            raise ValueError("Search query is required")
        try:
            safe_limit = int(limit)
            safe_offset = int(offset)
        except (TypeError, ValueError) as error:
            raise ValueError("Invalid search limit or offset") from error
        safe_limit = max(1, min(safe_limit, 50))
        safe_offset = max(0, min(safe_offset, 1_000_000))
        body = await self._navidrome_call_json(
            config,
            "search3",
            {
                "query": clean_query,
                "songCount": str(safe_limit),
                "songOffset": str(safe_offset),
                "artistCount": "0",
                "albumCount": "0",
            },
            timeout=20,
        )
        result = body.get("searchResult3")
        raw_songs: Any = []
        if isinstance(result, dict):
            raw_songs = result.get("song")
            if isinstance(raw_songs, dict):
                raw_songs = [raw_songs]
            elif not isinstance(raw_songs, list):
                raw_songs = []
        results = [
            normalized
            for normalized in (
                self._normalize_navidrome_song(item) for item in raw_songs[:safe_limit]
            )
            if normalized is not None
        ]
        self._log_info(
            f"navidrome search query={clean_query[:120]!r} results={len(results)} "
            f"limit={safe_limit} offset={safe_offset}"
        )
        return {
            "results": results,
            "limit": safe_limit,
            "offset": safe_offset,
            "has_more": len(results) >= safe_limit,
        }

    @staticmethod
    def _navidrome_audio_extension(content_type: str, disposition: str) -> str:
        normalized_type = (content_type or "").split(";", 1)[0].strip().lower()
        disposition_text = disposition or ""
        ext = ""
        for pattern in (
            r'filename\*\s*=\s*(?:UTF-8\'\')?"?([^";]+)"?',
            r'filename\s*=\s*"?([^";]+)"?',
        ):
            match = re.search(pattern, disposition_text, re.IGNORECASE)
            if match:
                name = urllib.parse.unquote(match.group(1).strip())
                base = name.replace("\\", "/").rsplit("/", 1)[-1]
                candidate = Path(base).suffix.lower().lstrip(".")
                if candidate in SUPPORTED_AUDIO_EXTENSIONS:
                    ext = candidate
                break
        forbidden_prefixes = (
            "text/",
            "image/",
            "video/",
            "application/json",
            "application/xhtml",
            "application/xml",
            "application/zip",
        )
        if any(normalized_type.startswith(prefix) for prefix in forbidden_prefixes):
            return ""
        if normalized_type.startswith("audio/") or normalized_type == "application/ogg":
            mapped = NAVIDROME_AUDIO_CONTENT_TYPES.get(normalized_type)
            if mapped:
                return mapped
            if ext:
                return ext
            subtype = normalized_type.split("/", 1)[1]
            if subtype.startswith("x-"):
                subtype = subtype[2:]
            return subtype if subtype in SUPPORTED_AUDIO_EXTENSIONS else ""
        if normalized_type in {"", "application/octet-stream", "binary/octet-stream"}:
            return ext
        return ""

    @staticmethod
    def _find_navidrome_cached_file(server_dir: Path, stem: str) -> Path | None:
        try:
            if not server_dir.is_dir() or server_dir.is_symlink():
                return None
            for entry in sorted(server_dir.iterdir(), key=lambda item: item.name):
                if entry.is_symlink() or not entry.is_file():
                    continue
                ext = entry.suffix.lower().lstrip(".")
                if entry.stem == stem and ext in SUPPORTED_AUDIO_EXTENSIONS:
                    return entry.resolve()
        except OSError:
            return None
        return None

    def _fetch_navidrome_song(
        self,
        config: dict[str, Any],
        song_id: str,
        server_dir: Path,
        stem: str,
        secrets_sink: list[str] | None = None,
    ) -> Path:
        if server_dir.exists() and server_dir.is_symlink():
            raise RuntimeError("Navidrome download directory is a symbolic link")
        server_dir.mkdir(parents=True, exist_ok=True)
        query = {**self._navidrome_auth_params(config, secrets_sink), "id": song_id}
        url = (
            f"{config['url']}/rest/download.view?"
            f"{urllib.parse.urlencode(query)}"
        )
        request = urllib.request.Request(
            url,
            headers={
                "User-Agent": "ThemeDeck/4 (+Decky Loader)",
                "Accept": "audio/*, application/octet-stream",
            },
        )
        with self._navidrome_opener(config["url"]).open(
            request, timeout=120
        ) as response:
            status = getattr(response, "status", 200)
            if status != 200:
                raise RuntimeError(f"Navidrome server returned HTTP {status}")
            headers = response.headers
            ext = self._navidrome_audio_extension(
                str(headers.get("Content-Type") or ""),
                str(headers.get("Content-Disposition") or ""),
            )
            if not ext:
                raise RuntimeError(
                    "Navidrome returned a non-audio file or unsupported audio format"
                )
            expected_length: int | None = None
            content_length = headers.get("Content-Length")
            if content_length:
                try:
                    expected_length = int(content_length)
                except ValueError:
                    expected_length = None
            if expected_length is not None:
                if expected_length < 0:
                    raise RuntimeError("Navidrome returned an invalid file size")
                if expected_length > NAVIDROME_MAX_DOWNLOAD_BYTES:
                    raise RuntimeError("Navidrome audio file is too large")
            fd, temp_name = tempfile.mkstemp(
                prefix=".navidrome-", suffix=".part", dir=str(server_dir)
            )
            temp_path = Path(temp_name)
            try:
                total = 0
                with os.fdopen(fd, "wb") as handle:
                    while True:
                        chunk = response.read(65536)
                        if not chunk:
                            break
                        total += len(chunk)
                        if total > NAVIDROME_MAX_DOWNLOAD_BYTES:
                            raise RuntimeError("Navidrome audio file is too large")
                        handle.write(chunk)
                    handle.flush()
                    os.fsync(handle.fileno())
                if total <= 0:
                    raise RuntimeError("Navidrome returned an empty audio file")
                if expected_length is not None and total != expected_length:
                    raise RuntimeError("Navidrome returned an incomplete audio file")
                final_path = server_dir / f"{stem}.{ext}"
                if final_path.resolve().parent != server_dir.resolve():
                    raise RuntimeError("Invalid Navidrome download path")
                os.replace(temp_path, final_path)
                return final_path.resolve()
            finally:
                if temp_path.exists():
                    try:
                        temp_path.unlink()
                    except OSError:
                        pass

    async def download_navidrome_song(
        self, app_id: int, song_id: str
    ) -> dict[str, Any]:
        async with self._storage_lock:
            return await self._download_navidrome_song(app_id, song_id)

    async def _download_navidrome_song(
        self, app_id: int, song_id: str
    ) -> dict[str, Any]:
        if app_id <= 0 and app_id not in (-1, -2):
            raise ValueError("Invalid app id")
        config = self._require_navidrome_config()
        clean_song_id = str(song_id or "").strip()
        if (
            not clean_song_id
            or len(clean_song_id) > 512
            or any(ord(char) < 32 for char in clean_song_id)
        ):
            raise ValueError("Invalid Navidrome song id")
        server_hash = hashlib.sha256(config["url"].encode("utf-8")).hexdigest()[:16]
        server_dir = self._downloads_dir / "navidrome" / server_hash
        safe_id = re.sub(r"[^A-Za-z0-9_-]+", "_", clean_song_id)[:80] or "song"
        id_hash = hashlib.sha256(clean_song_id.encode("utf-8")).hexdigest()[:8]
        stem = f"{safe_id}-{id_hash}"
        cached_path = self._find_navidrome_cached_file(server_dir, stem)
        if cached_path is not None:
            resolved = cached_path
            cached = True
            self._log_info(f"navidrome download using cached file={resolved.name}")
        else:
            request_secrets: list[str] = []
            try:
                resolved = await asyncio.to_thread(
                    self._fetch_navidrome_song,
                    config,
                    clean_song_id,
                    server_dir,
                    stem,
                    request_secrets,
                )
            except Exception as error:
                if self._navidrome_config is config:
                    self._navidrome_connected = False
                message = self._navidrome_safe_error(error, config, request_secrets)
                self._log_warning(f"Navidrome download failed: {message}")
                raise RuntimeError(message) from None
            if self._navidrome_config is not config:
                raise RuntimeError(
                    "Navidrome settings changed during download. Try again."
                )
            self._navidrome_connected = True
            cached = False
            self._log_info(
                f"navidrome download saved file={resolved.name} bytes={resolved.stat().st_size}"
            )
        await self._assign_navidrome_download(
            app_id, resolved, resolved.name, clean_song_id
        )
        self._log_info(f"navidrome download assigned app={app_id} file={resolved.name}")
        return {
            "tracks": self._tracks,
            "path": str(resolved),
            "filename": resolved.name,
            "song_id": clean_song_id,
            "cached": cached,
        }

    async def _assign_navidrome_download(
        self, app_id: int, path: Path, filename: str, song_id: str
    ) -> None:
        resolved = path.expanduser().resolve()
        if app_id == -1:
            await self.set_global_track(str(resolved), filename)
            key = self._global_track_key
        elif app_id == -2:
            await self.set_store_track(str(resolved), filename)
            key = self._store_track_key
        else:
            await self.set_track(app_id, str(resolved), filename)
            key = str(app_id)
        root = self._tracks[key]
        target = root if Path(root["path"]).expanduser().resolve() == resolved else next(
            (
                item
                for item in root.get("additional_tracks", [])
                if Path(item["path"]).expanduser().resolve() == resolved
            ),
            None,
        )
        if target is None:
            raise RuntimeError("Unable to locate assigned Navidrome track")
        target["navidrome_id"] = song_id
        self._save_tracks()

    @staticmethod
    def _file_creation_timestamp(path: Path) -> float | None:
        """Read birth time; never substitute modified/change times for creation."""
        try:
            info = path.stat()
            if not path.is_file():
                return None
            created = getattr(info, "st_birthtime", None)
            if created is None and os.name == "nt":
                # On Windows st_ctime is the file creation timestamp.
                created = getattr(info, "st_ctime", None)
            if created is None and sys.platform.startswith("linux"):
                # Python's Linux stat omits birth time; GNU stat reads it via statx.
                result = subprocess.run(
                    ["stat", "--format=%W", "--", str(path)],
                    capture_output=True, text=True, timeout=2, check=False,
                )
                if result.returncode == 0:
                    created = float(result.stdout.strip())
            if isinstance(created, (int, float)) and math.isfinite(created) and created > 0:
                return float(created)
        except (OSError, ValueError, subprocess.SubprocessError):
            pass
        return None

    def _recover_assignment_date(self, key: str, track: dict[str, Any]) -> bool:
        saved = track.get("assigned_at")
        if isinstance(saved, (int, float)) and math.isfinite(saved) and saved > 0:
            return False
        if not key.isdigit() or int(key) <= 0 or not track.get("path"):
            return False
        path = Path(track["path"]).expanduser()
        try:
            # Older downloads may lack youtube_id, but their per-game download
            # directory still identifies them as ThemeDeck downloads.
            downloaded = path.resolve().is_relative_to(
                (self._downloads_dir / key).resolve()
            )
        except (OSError, ValueError):
            downloaded = False
        if not track.get("youtube_id") and not downloaded:
            return False
        created = self._file_creation_timestamp(path)
        if created is None:
            return False
        track["assigned_at"] = created
        track["assigned_at_estimated"] = True
        track["assigned_at_source"] = "file_creation"
        return True

    def _load_tracks(self) -> None:
        if not self._tracks_file.exists():
            self._tracks = {}
            return

        try:
            with self._tracks_file.open("r", encoding="utf-8") as handle:
                self._tracks = json.load(handle)
            changed = False
            for key, track in list(self._tracks.items()):
                if not isinstance(track, dict):
                    continue
                if self._recover_assignment_date(key, track):
                    changed = True
                if "loop" not in track:
                    track["loop"] = True
                    changed = True
            if changed:
                self._save_tracks()
        except Exception as error:
            decky.logger.error(f"Failed to read tracks.json: {error}")

    def _load_youtube_support_settings(self) -> None:
        self._use_firefox_cookies = False
        self._preferred_yt_dlp_source = "venv"
        if not self._youtube_support_settings_file.exists():
            return

        try:
            with self._youtube_support_settings_file.open(
                "r", encoding="utf-8"
            ) as handle:
                settings = json.load(handle)
            if not isinstance(settings, dict):
                raise ValueError("settings root must be an object")
            self._use_firefox_cookies = settings.get("use_firefox_cookies") is True
            preferred_source = settings.get("preferred_yt_dlp_source")
            if preferred_source in {"venv", "local", "system"}:
                self._preferred_yt_dlp_source = preferred_source
        except Exception as error:
            decky.logger.error(f"Failed to read youtube-support.json: {error}")

    def _resolve_audio_player(self) -> str | None:
        if self._find_command_path("ffplay"):
            return "ffplay"
        if self._find_command_path("ffmpeg"):
            return "ffmpeg"
        if self._find_command_path("mpv"):
            return "mpv"
        if self._find_command_path("mpg123"):
            return "mpg123"
        return None

    def _find_command_path(self, command: str) -> str | None:
        resolved = shutil.which(command)
        if resolved:
            return resolved
        direct = Path("/usr/bin") / command
        if direct.exists() and os.access(direct, os.X_OK):
            return str(direct)
        return None

    def _build_backend_audio_env(self) -> dict[str, str]:
        env = dict(os.environ)
        if self._is_windows:
            return env
        uid = os.getuid()
        runtime_dir = env.get("XDG_RUNTIME_DIR") or f"/run/user/{uid}"
        env["XDG_RUNTIME_DIR"] = runtime_dir
        pulse_native = Path(runtime_dir) / "pulse" / "native"
        if pulse_native.exists():
            env["PULSE_SERVER"] = f"unix:{pulse_native}"
        return env

    def _stop_playback_process(self) -> bool:
        process = self._playback_process
        self._playback_process = None
        self._playback_player = None
        if not process:
            return False
        try:
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=1.0)
                except Exception:
                    process.kill()
                    process.wait(timeout=1.0)
            else:
                # Reap exited child to avoid zombies.
                process.wait(timeout=0.1)
            return True
        except Exception as error:
            decky.logger.error(f"Failed stopping backend playback process: {error}")
            return False

    def _monitor_playback_process(
        self,
        process: subprocess.Popen[bytes],
        player: str,
        path: str,
        log_handle: Any,
    ) -> None:
        try:
            return_code = process.wait()
            decky.logger.info(
                f"backend playback exited player={player} rc={return_code} path={path}"
            )
            try:
                log_handle.write(
                    f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] exit rc={return_code}\n".encode(
                        "utf-8", errors="ignore"
                    )
                )
                log_handle.flush()
            except Exception:
                pass
        except Exception as error:
            decky.logger.error(f"backend playback monitor failed: {error}")
        finally:
            try:
                log_handle.close()
            except Exception:
                pass
            if self._playback_process is process:
                self._playback_process = None
                self._playback_player = None

    def _save_tracks(self) -> None:
        # Storage deletion must not proceed after a silent/partial settings write.
        descriptor, temp_name = tempfile.mkstemp(prefix="tracks-", suffix=".tmp", dir=self._tracks_file.parent)
        try:
            with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
                json.dump(self._tracks, handle, indent=2, ensure_ascii=False)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temp_name, self._tracks_file)
        except Exception as error:
            decky.logger.error(f"Failed to save tracks.json: {error}")
            raise
        finally:
            if os.path.exists(temp_name):
                os.unlink(temp_name)

    def _save_youtube_support_settings(self) -> None:
        self._settings_dir.mkdir(parents=True, exist_ok=True)
        settings = {
            "use_firefox_cookies": self._use_firefox_cookies,
            "preferred_yt_dlp_source": self._preferred_yt_dlp_source,
        }
        fd, name = tempfile.mkstemp(prefix="youtube-support-", dir=str(self._settings_dir))
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump(settings, handle, indent=2)
            Path(name).replace(self._youtube_support_settings_file)
        finally:
            Path(name).unlink(missing_ok=True)

    def _set_preferred_yt_dlp_source(self, source: str) -> None:
        if source not in {"venv", "local", "system"}:
            raise ValueError(f"Unsupported yt-dlp source: {source}")
        self._preferred_yt_dlp_source = source
        self._save_youtube_support_settings()

    def _write_debug_log(self, level: str, message: str) -> None:
        try:
            self._debug_log_file.parent.mkdir(parents=True, exist_ok=True)
            timestamp = time.strftime("%Y-%m-%d %H:%M:%S")
            with self._debug_log_file.open("a", encoding="utf-8") as handle:
                handle.write(f"[{timestamp}] [{level.upper()}] {message}\n")
        except Exception:
            pass

    def _log_info(self, message: str) -> None:
        decky.logger.info(message)
        self._write_debug_log("info", message)

    def _log_warning(self, message: str) -> None:
        decky.logger.warning(message)
        self._write_debug_log("warning", message)

    def _log_error(self, message: str) -> None:
        decky.logger.error(message)
        self._write_debug_log("error", message)

    @staticmethod
    def _diagnostic_value(value: Any, limit: int = 2000) -> str:
        try:
            if value is None or isinstance(value, (bool, int, float, list, tuple, dict)):
                text = json.dumps(value, ensure_ascii=True, sort_keys=True)
            else:
                text = str(value)
        except Exception:
            text = repr(value)
        cleaned = " ".join(text.split())
        return cleaned[:limit]

    def _error_log_export_dir(self) -> Path:
        home = Path.home()
        for candidate in (
            home / "Desktop",
            home / "OneDrive" / "Desktop",
            home / "Downloads",
        ):
            try:
                if candidate.is_dir():
                    return candidate
            except OSError:
                continue
        return home

    async def get_error_log(
        self, meta: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        generated_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        log_exists = False
        log_bytes = 0
        log_lines = 0
        log_text = ""
        try:
            if self._debug_log_file.is_file():
                log_exists = True
                raw = self._debug_log_file.read_bytes()
                log_bytes = len(raw)
                log_text = raw.decode("utf-8", errors="replace")
                log_lines = len(log_text.splitlines())
        except OSError as error:
            log_text = f"<unable to read debug log: {error}>"

        def exists(path: Path) -> bool:
            try:
                return path.is_file()
            except OSError:
                return False

        lines = [
            "==== ThemeDeck Error Log ====",
            f"Generated: {generated_at}",
            f"Platform: {platform.platform()}",
            f"OS: {platform.system()} {platform.release()} ({platform.machine()})",
            f"Python: {sys.version.splitlines()[0]}",
            f"Python executable: {sys.executable}",
            f"Settings directory: {self._settings_dir}",
            f"Debug log file: {self._debug_log_file}",
            f"Debug log stats: exists={log_exists} bytes={log_bytes} lines={log_lines}",
            f"yt-dlp local: {self._yt_dlp_path} (exists={exists(self._yt_dlp_path)})",
            f"yt-dlp venv: {self._yt_venv_yt_dlp} (exists={exists(self._yt_venv_yt_dlp)})",
            f"yt-dlp venv python: {self._yt_venv_python} (exists={exists(self._yt_venv_python)})",
            f"Deno: {self._deno_path} (exists={exists(self._deno_path)})",
            f"Preferred yt-dlp source: {self._preferred_yt_dlp_source}",
            f"Firefox cookies enabled: {self._use_firefox_cookies}",
            f"Navidrome configured: {self._navidrome_config is not None} "
            f"(navidrome.json is excluded from diagnostics)",
        ]
        if isinstance(meta, dict):
            for key in sorted(meta):
                lines.append(f"Client {key}: {self._diagnostic_value(meta[key])}")
        lines.extend(
            [
                "",
                "==== Debug log contents ====",
                log_text.rstrip("\n")
                if log_text
                else "(debug log is empty or does not exist)",
                "",
            ]
        )
        return {
            "content": "\n".join(lines),
            "path": str(self._debug_log_file),
            "exists": log_exists,
            "bytes": log_bytes,
            "lines": log_lines,
            "generated_at": generated_at,
        }

    async def export_error_log(
        self, meta: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        report = await self.get_error_log(meta)
        timestamp = time.strftime("%Y%m%d-%H%M%S")
        filename = f"ThemeDeck-error-log-{timestamp}.txt"
        target = self._error_log_export_dir() / filename
        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(report["content"], encoding="utf-8")
        except OSError:
            target = self._settings_dir / filename
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(report["content"], encoding="utf-8")
        report["exported_path"] = str(target)
        self._log_info(f"Error log exported to {target}")
        return report

    def _read_localconfig_app_ids(self) -> list[int]:
        candidates: list[Path] = []
        for steam_root in self._get_steam_roots():
            userdata = steam_root / "userdata"
            if userdata not in candidates:
                candidates.append(userdata)
        for fallback in (
            Path.home() / ".local" / "share" / "Steam" / "userdata",
            Path.home() / ".steam" / "steam" / "userdata",
        ):
            if fallback not in candidates:
                candidates.append(fallback)
        app_ids: set[int] = set()
        for base in candidates:
            if not base.exists():
                continue
            try:
                for user_dir in base.iterdir():
                    if not user_dir.is_dir():
                        continue
                    localconfig = user_dir / "config" / "localconfig.vdf"
                    if not localconfig.exists() or not localconfig.is_file():
                        continue
                    app_ids.update(self._extract_app_ids_from_localconfig(localconfig))
            except Exception as error:
                decky.logger.error(
                    f"Failed scanning localconfig under {base}: {error}"
                )
        return sorted(app_ids)

    def _read_steam_library_games(self) -> tuple[list[dict[str, Any]], set[int]]:
        by_id: dict[int, dict[str, Any]] = {}
        installed_app_ids: set[int] = set()

        def add_game(app_id: int, name: str | None = None, installed: bool = False) -> None:
            if app_id <= 0:
                return
            existing = by_id.get(app_id)
            clean_name = self._trim_message(str(name or "").strip(), 180)
            if not clean_name:
                clean_name = f"App {app_id}"
            if existing is None:
                by_id[app_id] = {"appid": app_id, "name": clean_name}
            elif existing["name"].startswith("App ") and not clean_name.startswith("App "):
                existing["name"] = clean_name
            if installed:
                installed_app_ids.add(app_id)

        for app_id in self._read_localconfig_app_ids():
            add_game(app_id)

        for steam_root in self._get_steam_roots():
            for library_path in self._read_steam_library_paths(steam_root):
                manifest_dir = library_path / "steamapps"
                if not manifest_dir.exists():
                    continue
                try:
                    manifests = list(manifest_dir.glob("appmanifest_*.acf"))
                except Exception as error:
                    decky.logger.error(
                        f"Failed listing Steam app manifests under {manifest_dir}: {error}"
                    )
                    continue
                for manifest in manifests:
                    app_id, name = self._read_appmanifest_summary(manifest)
                    if app_id > 0:
                        add_game(app_id, name, installed=True)

        games = sorted(by_id.values(), key=lambda game: str(game["name"]).lower())
        self._log_info(
            f"Steam library filesystem scan found games={len(games)} installed={len(installed_app_ids)}"
        )
        return games, installed_app_ids

    def _read_non_steam_shortcuts(self) -> list[dict[str, Any]]:
        by_id: dict[int, dict[str, Any]] = {}
        for steam_root in self._get_steam_roots():
            userdata = steam_root / "userdata"
            if not userdata.exists():
                continue
            try:
                shortcut_files = list(userdata.glob("*/config/shortcuts.vdf"))
            except Exception as error:
                decky.logger.error(f"Failed listing shortcuts.vdf under {userdata}: {error}")
                continue
            for shortcut_file in shortcut_files:
                try:
                    entries = extract_non_steam_shortcuts(shortcut_file.read_bytes())
                except Exception as error:
                    decky.logger.error(f"Failed reading non-Steam shortcuts {shortcut_file}: {error}")
                    continue
                for entry in entries:
                    app_id = int(entry["appid"])
                    if app_id <= 0 or app_id in by_id:
                        continue
                    name = self._trim_message(entry["name"], 180)
                    by_id[app_id] = {
                        "appid": app_id,
                        "name": name,
                        "search_name": clean_game_search_name(name),
                        "launcher": is_launcher_shortcut_name(name),
                    }

        shortcuts = sorted(by_id.values(), key=lambda item: str(item["name"]).lower())
        self._log_info(
            "Non-Steam shortcut scan found "
            f"shortcuts={len(shortcuts)} launchers={sum(1 for item in shortcuts if item['launcher'])}"
        )
        return shortcuts

    def _get_steam_roots(self) -> list[Path]:
        candidates = [
            Path.home() / ".local" / "share" / "Steam",
            Path.home() / ".steam" / "steam",
        ]
        if self._is_windows:
            try:
                import winreg

                registry_locations = (
                    (winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam"),
                    (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Valve\Steam"),
                    (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Valve\Steam"),
                )
                for hive, key_path in registry_locations:
                    try:
                        with winreg.OpenKey(hive, key_path) as key:
                            for value_name in ("SteamPath", "InstallPath"):
                                try:
                                    value, _ = winreg.QueryValueEx(key, value_name)
                                except OSError:
                                    continue
                                if isinstance(value, str) and value.strip():
                                    candidates.append(Path(value))
                    except OSError:
                        continue
            except ImportError:
                pass
            for env_name in ("PROGRAMFILES(X86)", "PROGRAMFILES"):
                program_files = os.environ.get(env_name)
                if program_files:
                    candidates.append(Path(program_files) / "Steam")
        seen: set[Path] = set()
        roots: list[Path] = []
        for candidate in candidates:
            try:
                resolved = candidate.expanduser().resolve()
            except Exception:
                resolved = candidate
            if resolved in seen or not resolved.exists():
                continue
            seen.add(resolved)
            roots.append(resolved)
        return roots

    def _read_steam_library_paths(self, steam_root: Path) -> list[Path]:
        paths: list[Path] = [steam_root]
        libraryfolders = steam_root / "steamapps" / "libraryfolders.vdf"
        try:
            text = libraryfolders.read_text(encoding="utf-8", errors="ignore")
        except FileNotFoundError:
            return paths
        except Exception as error:
            decky.logger.error(f"Failed reading Steam libraryfolders {libraryfolders}: {error}")
            return paths

        for match in re.finditer(r'"path"\s+"([^"]+)"', text, flags=re.IGNORECASE):
            raw_path = match.group(1).replace("\\\\", "\\")
            path = Path(raw_path).expanduser()
            if not path.is_absolute():
                path = steam_root / path
            try:
                resolved = path.resolve()
            except Exception:
                resolved = path
            if resolved not in paths:
                paths.append(resolved)
        return paths

    def _read_appmanifest_summary(self, path: Path) -> tuple[int, str | None]:
        try:
            text = path.read_text(encoding="utf-8", errors="ignore")
        except Exception as error:
            decky.logger.error(f"Failed reading app manifest {path}: {error}")
            return 0, None

        app_id = 0
        name: str | None = None
        app_id_match = re.search(r'"appid"\s+"(\d+)"', text, flags=re.IGNORECASE)
        name_match = re.search(r'"name"\s+"([^"]*)"', text, flags=re.IGNORECASE)
        if app_id_match:
            try:
                app_id = int(app_id_match.group(1))
            except ValueError:
                app_id = 0
        if name_match:
            name = name_match.group(1).strip()
        return app_id, name

    def _extract_app_ids_from_localconfig(self, path: Path) -> set[int]:
        app_ids: set[int] = set()
        try:
            lines = path.read_text(encoding="utf-8", errors="ignore").splitlines()
        except Exception as error:
            decky.logger.error(f"Failed reading localconfig {path}: {error}")
            return app_ids

        current_section: str | None = None
        pending_section: str | None = None
        depth = 0
        for raw_line in lines:
            line = raw_line.strip()
            if not line:
                continue

            if current_section is None:
                section_match = re.fullmatch(r'"([^"]+)"', line)
                # Only trust the localconfig "apps" section. "apptickets" includes
                # alias/internal ticket ids that can map to the same canonical app.
                if section_match and section_match.group(1).lower() in {"apps"}:
                    pending_section = section_match.group(1).lower()
                    continue
                if pending_section and line == "{":
                    current_section = pending_section
                    pending_section = None
                    depth = 1
                    continue
                pending_section = None
                continue

            if line == "{":
                depth += 1
                continue
            if line == "}":
                depth -= 1
                if depth <= 0:
                    current_section = None
                    depth = 0
                continue

            if depth == 1:
                match = re.match(r'^"(\d{1,7})"', line)
                if match:
                    try:
                        app_id = int(match.group(1))
                    except ValueError:
                        continue
                    if app_id > 0:
                        app_ids.add(app_id)

        return app_ids

    def _resolve_store_app_names_chunk(self, app_ids: list[int]) -> dict[str, str]:
        if not app_ids:
            return {}
        resolved: dict[str, str] = {}
        for app_id in app_ids:
            if app_id <= 0:
                continue
            name = self._resolve_store_app_name_single(app_id)
            if name:
                resolved[str(app_id)] = name
        return resolved

    def _resolve_store_app_name_single(self, app_id: int) -> str | None:
        if app_id <= 0:
            return None
        context = ssl._create_unverified_context()
        url = (
            "https://store.steampowered.com/api/appdetails"
            f"?appids={app_id}&filters=basic&l=english"
        )
        request = urllib.request.Request(
            url,
            headers={"User-Agent": "ThemeDeck/2.5.0 (+Decky Loader)"},
        )
        try:
            with urllib.request.urlopen(request, timeout=10, context=context) as response:
                payload = json.loads(response.read().decode("utf-8", errors="ignore"))
        except Exception:
            return None

        if not isinstance(payload, dict):
            return None
        value = payload.get(str(app_id))
        if not isinstance(value, dict) or not value.get("success"):
            return None
        data = value.get("data")
        if not isinstance(data, dict):
            return None
        name = data.get("name")
        if isinstance(name, str) and name.strip():
            return name.strip()
        return None

    def _resolve_steamcommunity_app_name(self, app_id: int) -> str | None:
        if app_id <= 0:
            return None

        url = f"https://steamcommunity.com/app/{app_id}/?l=english"
        request = urllib.request.Request(
            url,
            headers={
                "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) ThemeDeck/2.5.0",
                "Accept-Language": "en-US,en;q=0.9",
            },
        )
        context = ssl._create_unverified_context()
        try:
            with urllib.request.urlopen(request, timeout=10, context=context) as response:
                final_url = response.geturl()
                payload = response.read().decode("utf-8", errors="ignore")
        except urllib.error.HTTPError as error:
            # Steam Community rate-limits occasionally; skip quietly.
            if error.code == 429:
                return None
            raise

        canonical_match = re.search(r"/app/(\d+)", final_url or "", re.IGNORECASE)
        if canonical_match:
            canonical_app_id = int(canonical_match.group(1))
            if canonical_app_id > 0:
                # Secondary safety: normalize redirect/alias ids to canonical app id.
                canonical_name = self._resolve_store_app_name_single(canonical_app_id)
                if canonical_name:
                    return canonical_name

        title_match = re.search(
            r'<meta[^>]+property=["\']og:title["\'][^>]+content=["\']([^"\']+)["\']',
            payload,
            re.IGNORECASE,
        )
        if not title_match:
            title_match = re.search(
                r"<title>(.*?)</title>", payload, re.IGNORECASE | re.DOTALL
            )
        if not title_match:
            return None

        raw_title = html_lib.unescape(title_match.group(1)).strip()
        if not raw_title:
            return None

        cleaned = re.sub(r"^\s*Steam Community\s*::\s*", "", raw_title, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s+on\s+Steam\s*$", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s*::\s*Steam Community\s*$", "", cleaned, flags=re.IGNORECASE)
        if cleaned.lower() in {"steam community", "error", "access denied"}:
            return None
        cleaned = cleaned.strip()
        if not cleaned:
            return None
        return cleaned

    def _is_executable_path(self, path: str | Path) -> bool:
        try:
            candidate = Path(path)
            if not candidate.is_file():
                return False
            if self._is_windows:
                # Windows executes by extension; os.access(X_OK) is not meaningful.
                return candidate.suffix.lower() in {".exe", ".com", ".bat", ".cmd"}
            return os.access(candidate, os.X_OK)
        except OSError:
            return False

    def _resolve_yt_dlp_invocation(
        self, excluded: set[str] | None = None
    ) -> dict[str, Any] | None:
        excluded = excluded or set()
        system_paths: list[str] = []
        system_yt_dlp = shutil.which("yt-dlp")
        if system_yt_dlp:
            system_paths.append(system_yt_dlp)
        try:
            import sysconfig

            user_scheme = sysconfig.get_preferred_scheme("user")
            user_scripts = sysconfig.get_path("scripts", user_scheme)
            if user_scripts:
                system_paths.append(str(Path(user_scripts) / self._yt_dlp_path.name))
        except Exception:
            pass
        if not self._is_windows:
            system_paths.append(str(Path.home() / ".local" / "bin" / "yt-dlp"))
        candidates = {
            "venv": [str(self._yt_venv_yt_dlp)],
            "local": [str(self._yt_dlp_path)],
            "system": system_paths,
        }
        order = ["venv", "system", "local"]
        preferred = self._preferred_yt_dlp_source
        if preferred in order:
            order.remove(preferred)
            order.insert(0, preferred)
        for source in order:
            for path in candidates[source]:
                if path and path not in excluded and self._is_executable_path(path):
                    return {"command": [path], "env": None, "source": source, "path": path}
        return None

    def _resolve_deno_path(self) -> Path | None:
        executable_name = self._deno_path.name
        candidates: list[Path] = [self._deno_path]
        for name in (executable_name, "deno", "deno.exe"):
            system_deno = shutil.which(name)
            if system_deno:
                candidates.append(Path(system_deno))
        candidates.extend(
            [
                Path.home() / ".deno" / "bin" / "deno.exe",
                Path.home() / ".deno" / "bin" / "deno",
            ]
        )
        if not self._is_windows:
            candidates.append(Path("/home/deck/.deno/bin/deno"))

        seen: set[str] = set()
        for candidate in candidates:
            candidate_text = str(candidate)
            if candidate_text in seen:
                continue
            seen.add(candidate_text)
            if self._is_executable_path(candidate):
                return candidate
        return None

    def _youtube_access_args(self) -> list[str]:
        args: list[str] = []
        if self._use_firefox_cookies:
            args.extend(["--cookies-from-browser", "firefox"])
        deno_path = self._resolve_deno_path()
        if deno_path:
            args.extend(["--js-runtimes", f"deno:{deno_path}"])
        return args

    async def _working_yt_dlp_invocation(self) -> dict[str, Any] | None:
        # Executable permission does not prove that a script's Python still works.
        excluded: set[str] = set()
        while invocation := self._resolve_yt_dlp_invocation(excluded):
            if await self._get_yt_dlp_version(invocation):
                return invocation
            excluded.add(invocation["path"])
            self._log_warning(f"Skipping broken yt-dlp: {invocation['path']}")
        return None

    async def _require_yt_dlp_invocation(self) -> dict[str, Any]:
        invocation = await self._working_yt_dlp_invocation()
        if invocation:
            return invocation
        # Concurrent previews/downloads share one repair attempt.
        async with self._yt_dlp_repair_lock:
            invocation = await self._working_yt_dlp_invocation()
            if not invocation:
                self._log_warning("Repairing unavailable yt-dlp runtime")
                await self.update_yt_dlp()
                invocation = await self._working_yt_dlp_invocation()
        if not invocation:
            raise RuntimeError(
                "ThemeDeck could not repair its YouTube downloader. "
                "Use Update yt-dlp and check themedeck-debug.log for details."
            )
        return invocation

    async def _get_yt_dlp_version(self, invocation: dict[str, Any]) -> str | None:
        command = [*invocation["command"], "--version"]
        try:
            result = await self._run_command(command, timeout=20, env=invocation["env"])
        except (OSError, subprocess.TimeoutExpired) as error:
            self._log_warning(f"yt-dlp runtime check failed: {error}")
            return None
        if result.returncode != 0:
            return None
        version = (result.stdout or "").strip()
        if not version:
            return None
        return version.splitlines()[0]

    async def _get_deno_version(self, deno_path: Path) -> str | None:
        try:
            result = await self._run_command([str(deno_path), "--version"], timeout=20)
        except (OSError, subprocess.TimeoutExpired):
            return None
        if result.returncode != 0:
            return None
        first_line = (result.stdout or "").strip().splitlines()
        if not first_line:
            return None
        match = re.search(r"\bdeno\s+(\d+(?:\.\d+){1,3})", first_line[0])
        return match.group(1) if match else None

    def _is_supported_deno_version(self, version: str | None) -> bool:
        if not version:
            return False
        parts = [int(value) for value in re.findall(r"\d+", version)[:3]]
        parts.extend([0] * (3 - len(parts)))
        return tuple(parts) >= DENO_MINIMUM_VERSION

    async def _run_command(
        self, command: list[str], timeout: int = 120, env: dict[str, str] | None = None
    ) -> subprocess.CompletedProcess[str]:
        command_text = " ".join(command)
        self._log_info(f"Executing command: {command_text}")
        run_env = os.environ.copy()
        # Decky loader can inject PyInstaller/OpenSSL paths that break Python tools.
        run_env.pop("LD_LIBRARY_PATH", None)
        run_env.pop("PYTHONHOME", None)
        run_env.pop("PYTHONPATH", None)
        if env:
            run_env.update(env)
        run_options: dict[str, Any] = {
            "capture_output": True,
            "text": True,
            "check": False,
            "timeout": timeout,
            "env": run_env,
        }
        if self._is_windows and hasattr(subprocess, "CREATE_NO_WINDOW"):
            run_options["creationflags"] = subprocess.CREATE_NO_WINDOW
        result = await asyncio.to_thread(subprocess.run, command, **run_options)
        if result.returncode != 0:
            self._log_error(f"Command failed rc={result.returncode}: {command_text}")
            if result.stderr:
                self._log_error(f"stderr: {self._trim_message(result.stderr, 1200)}")
            if result.stdout:
                self._log_error(f"stdout: {self._trim_message(result.stdout, 1200)}")
        else:
            self._log_info(f"Command completed rc=0: {command_text}")
        return result

    def _command_error(
        self, result: subprocess.CompletedProcess[str], fallback: str
    ) -> str:
        stderr = (result.stderr or "").strip()
        stdout = (result.stdout or "").strip()
        details = f"{stderr} {stdout}".lower()
        if "not a bot" in details or "sign in to confirm" in details:
            return ("YouTube requires sign-in verification. Sign into YouTube in Firefox, "
                    "then enable Use Firefox cookies for YouTube in ThemeDeck. "
                    "If already enabled, refresh your Firefox sign-in and retry.")
        if any(text in details for text in ("403", "signature solving failed", "n challenge", "page needs to be reloaded")):
            return ("YouTube rejected the audio request. Use Update YouTube support in ThemeDeck "
                    "to update yt-dlp and Deno, then retry. If it persists, try the optional "
                    "Firefox cookies setting after signing into YouTube in Firefox. "
                    "See themedeck-debug.log for the original error.")
        if stderr and stdout:
            return self._trim_message(
                f"{stderr.splitlines()[-1]} | {stdout.splitlines()[-1]}", 220
            )
        if stderr:
            return self._trim_message(stderr.splitlines()[-1], 220)
        if stdout:
            return self._trim_message(stdout.splitlines()[-1], 220)
        return fallback

    def _normalize_youtube_url(self, value: str) -> str:
        candidate = (value or "").strip()
        if not candidate:
            raise ValueError("YouTube URL is required")

        if "://" not in candidate and candidate.startswith(
            ("youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be")
        ):
            candidate = f"https://{candidate}"
        elif "://" not in candidate and "/" not in candidate and " " not in candidate:
            candidate = f"https://www.youtube.com/watch?v={candidate}"

        parsed = urllib.parse.urlparse(candidate)
        host = parsed.netloc.lower()
        if host.startswith("www."):
            host = host[4:]
        if host not in {"youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"}:
            raise ValueError("Only YouTube links are supported")
        return candidate

    def _validate_public_host(self, hostname: str) -> None:
        hostname = hostname.rstrip(".").lower()
        if (hostname == "localhost" or hostname.endswith((".localhost", ".local", ".localdomain", ".internal"))):
            raise ValueError("Local network URLs are not supported")
        try:
            packed = socket.inet_aton(hostname)
            addresses = [ipaddress.ip_address(socket.inet_ntoa(packed))]
        except OSError:
            try:
                address = ipaddress.ip_address(hostname)
                addresses = [address]
            except ValueError:
                try:
                    addresses = [
                        ipaddress.ip_address(info[4][0])
                        for info in socket.getaddrinfo(hostname, None, type=socket.SOCK_STREAM)
                    ]
                except (OSError, UnicodeError) as error:
                    raise ValueError("Could not resolve the media host safely") from error
        if not addresses:
            raise ValueError("Could not resolve the media host safely")
        for address in addresses:
            if (address.is_private or address.is_loopback or address.is_link_local
                    or address.is_reserved or address.is_multicast or address.is_unspecified
                    or (address.version == 4 and address in ipaddress.ip_network("100.64.0.0/10"))):
                raise ValueError("Local or private network URLs are not supported")

    def _normalize_download_url(self, value: str) -> str:
        """Allow YouTube and public http(s) media URLs; never local files/schemes."""
        candidate = (value or "").strip()
        if not candidate:
            raise ValueError("Media URL is required")
        parsed = urllib.parse.urlparse(candidate)
        if candidate.startswith("//") or not parsed.scheme:
            # Bare YouTube domain/ID forms remain supported only without a foreign scheme.
            try:
                youtube_candidate = self._normalize_youtube_url(candidate)
            except ValueError as error:
                raise ValueError("Enter a public http(s) media URL") from error
            parsed = urllib.parse.urlparse(youtube_candidate)
            candidate = youtube_candidate
        if parsed.scheme.lower() not in {"http", "https"} or not parsed.hostname:
            raise ValueError("Enter a public http(s) media URL")
        if parsed.username or parsed.password:
            raise ValueError("URLs with embedded credentials are not supported")
        self._validate_public_host(parsed.hostname)
        return candidate

    @staticmethod
    def _is_youtube_url(value: str) -> bool:
        host = (urllib.parse.urlparse(value).netloc or "").lower().split("@")[-1].split(":")[0]
        return host.removeprefix("www.") in {"youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"}

    def _media_format_selector(self, normalized_url: str) -> str:
        if self._is_youtube_url(normalized_url):
            return "bestaudio[ext=m4a]"
        # Bandcamp and similar supported sites may offer mp3/ogg/flac instead
        # of m4a. Prefer browser-playable audio without invoking ffmpeg.
        return "bestaudio[ext=m4a]/bestaudio[ext=mp3]/bestaudio[ext=ogg]/bestaudio[ext=flac]/bestaudio[ext=wav]/bestaudio[ext=aac]"

    def _extract_youtube_video_id(self, value: str) -> str:
        if not self._is_youtube_url(value):
            return hashlib.sha256(value.encode("utf-8")).hexdigest()[:32]
        parsed = urllib.parse.urlparse(value)
        host = parsed.netloc.lower()
        if host.startswith("www."):
            host = host[4:]
        if host == "youtu.be":
            video_id = parsed.path.strip("/").split("/")[0]
            if video_id:
                return video_id
        query = urllib.parse.parse_qs(parsed.query)
        video_ids = query.get("v") or []
        if video_ids and video_ids[0]:
            return video_ids[0]
        parts = [part for part in parsed.path.split("/") if part]
        for marker in ("shorts", "embed", "live"):
            if marker in parts:
                index = parts.index(marker)
                if index + 1 < len(parts):
                    return parts[index + 1]
        return re.sub(r"[^A-Za-z0-9_-]+", "_", value)[-80:]

    def _simplify_youtube_query(self, value: str) -> str:
        normalized = unicodedata.normalize("NFKD", value or "")
        ascii_text = normalized.encode("ascii", "ignore").decode("ascii")
        cleaned = re.sub(r"[^\w\s:'&+.-]+", " ", ascii_text)
        cleaned = re.sub(r"\s+", " ", cleaned).strip()
        return cleaned

    def _youtube_search_candidates(self, query: str) -> list[str]:
        candidates: list[str] = []

        def add(value: str) -> None:
            cleaned = re.sub(r"\s+", " ", (value or "").strip())
            if cleaned and cleaned not in candidates:
                candidates.append(cleaned)

        add(query)
        simplified = self._simplify_youtube_query(query)
        add(simplified)
        if simplified:
            add(re.sub(r"\btheme\s+music\b", "soundtrack", simplified, flags=re.IGNORECASE))
            add(re.sub(r"\btheme\s+music\b", "ost", simplified, flags=re.IGNORECASE))
        return candidates[:4]

    def _parse_youtube_search_json_lines(self, stdout: str) -> list[dict[str, Any]]:
        results: list[dict[str, Any]] = []
        seen_ids: set[str] = set()
        for raw_line in (stdout or "").splitlines():
            line = raw_line.strip()
            if not line:
                continue
            try:
                item = json.loads(line)
            except Exception:
                self._log_warning(
                    f"youtube search skipped non-json line={self._trim_message(line, 240)!r}"
                )
                continue
            if not isinstance(item, dict):
                continue

            video_id = str(item.get("id") or "").strip()
            if not video_id or video_id in seen_ids:
                continue
            title = str(item.get("title") or video_id).strip()
            uploader = str(
                item.get("uploader") or item.get("channel") or item.get("creator") or ""
            ).strip()
            duration_raw = item.get("duration")
            duration: int | None = None
            if duration_raw not in {None, "", "NA"}:
                try:
                    duration = int(float(duration_raw))
                except (TypeError, ValueError):
                    duration = None
            if duration is not None and duration > 15 * 60:
                continue

            url_raw = str(
                item.get("webpage_url")
                or item.get("original_url")
                or item.get("url")
                or ""
            ).strip()
            if url_raw.startswith("http://") or url_raw.startswith("https://"):
                webpage_url = url_raw
            else:
                webpage_url = f"https://www.youtube.com/watch?v={video_id}"

            seen_ids.add(video_id)
            results.append(
                {
                    "id": video_id,
                    "title": title,
                    "uploader": uploader,
                    "duration": duration,
                    "webpage_url": webpage_url,
                }
            )
        return results

    def _extract_downloaded_path(
        self, lines: list[str], base_dir: Path
    ) -> Path | None:
        for line in reversed(lines):
            raw = line.strip()
            if not raw:
                continue
            candidate = Path(raw).expanduser()
            if not candidate.is_absolute():
                candidate = (base_dir / candidate).expanduser()
            resolved = candidate.resolve()
            if (
                resolved.exists()
                and resolved.is_file()
                and resolved.suffix.lower().lstrip(".") in SUPPORTED_AUDIO_EXTENSIONS
            ):
                return resolved
        return None

    def _find_latest_audio_file(self, directory: Path) -> Path | None:
        if not directory.exists():
            return None
        audio_files = [
            path
            for path in directory.iterdir()
            if path.is_file()
            and path.suffix.lower().lstrip(".") in SUPPORTED_AUDIO_EXTENSIONS
        ]
        if not audio_files:
            return None
        return max(audio_files, key=lambda path: path.stat().st_mtime)

    async def _ensure_deno(self) -> str | None:
        existing_path = self._resolve_deno_path()
        if existing_path:
            existing_version = await self._get_deno_version(existing_path)
            if self._is_supported_deno_version(existing_version):
                self._log_info(
                    f"Using Deno {existing_version} at {existing_path} for yt-dlp"
                )
                return None
            self._log_warning(
                f"Deno at {existing_path} is unsupported "
                f"({existing_version or 'unknown version'}); installing a managed copy"
            )

        try:
            await self._install_deno()
        except Exception as error:
            self._log_error(f"Failed to install Deno: {error}")
            return self._trim_message(str(error), 220)

        installed_version = await self._get_deno_version(self._deno_path)
        if not self._is_supported_deno_version(installed_version):
            return (
                f"installed Deno version is unsupported: "
                f"{installed_version or 'unknown'}"
            )
        self._log_info(
            f"Deno {installed_version} installed successfully at {self._deno_path}"
        )
        return None

    async def _install_deno(self) -> None:
        platform_key = (platform.system().lower(), platform.machine().lower())
        asset_name = DENO_RELEASE_ASSETS.get(platform_key)
        if not asset_name:
            raise RuntimeError(
                "automatic Deno installation is not supported on "
                f"{platform_key[0] or 'unknown OS'}/{platform_key[1] or 'unknown architecture'}"
            )

        self._settings_dir.mkdir(parents=True, exist_ok=True)
        self._deno_path.parent.mkdir(parents=True, exist_ok=True)
        asset_url = f"{DENO_RELEASE_BASE_URL}/{asset_name}"
        checksum_url = f"{asset_url}.sha256sum"

        with tempfile.TemporaryDirectory(
            prefix="deno-install-", dir=str(self._settings_dir)
        ) as temp_dir_name:
            temp_dir = Path(temp_dir_name)
            archive_path = temp_dir / asset_name
            checksum_path = temp_dir / f"{asset_name}.sha256sum"
            executable_name = self._deno_path.name
            extracted_path = temp_dir / executable_name

            await self._download_file(asset_url, archive_path, timeout=300)
            await self._download_file(checksum_url, checksum_path, timeout=60)

            checksum_match = re.search(
                r"\b([0-9a-fA-F]{64})\b",
                checksum_path.read_text(encoding="utf-8", errors="replace"),
            )
            if not checksum_match:
                raise RuntimeError("Deno release checksum was missing or invalid")

            digest = hashlib.sha256()
            with archive_path.open("rb") as archive_handle:
                for chunk in iter(lambda: archive_handle.read(1024 * 1024), b""):
                    digest.update(chunk)
            expected_digest = checksum_match.group(1).lower()
            if digest.hexdigest().lower() != expected_digest:
                raise RuntimeError("Deno release checksum verification failed")

            with zipfile.ZipFile(archive_path) as archive:
                deno_member = next(
                    (
                        member
                        for member in archive.infolist()
                        if not member.is_dir()
                        and Path(member.filename.replace("\\", "/")).name == executable_name
                    ),
                    None,
                )
                if deno_member is None:
                    raise RuntimeError("Deno release archive did not contain the executable")
                with archive.open(deno_member) as source, extracted_path.open("wb") as target:
                    shutil.copyfileobj(source, target)

            extracted_path.chmod(0o755)
            extracted_path.replace(self._deno_path)

    async def _download_file(
        self, url: str, target_path: Path, timeout: int = 220
    ) -> None:
        errors: list[str] = []

        def clear_target() -> None:
            try:
                if target_path.exists():
                    target_path.unlink()
            except OSError:
                pass

        curl_path = shutil.which("curl")
        if curl_path:
            clear_target()
            try:
                result = await self._run_command(
                    [
                        curl_path,
                        "-fsSL",
                        "--retry",
                        "3",
                        "--retry-delay",
                        "1",
                        "--connect-timeout",
                        "20",
                        "--max-time",
                        str(timeout),
                        "-A",
                        "ThemeDeck/3 (+Decky Loader)",
                        "-o",
                        str(target_path),
                        url,
                    ],
                    timeout=timeout + 20,
                )
                if (
                    result.returncode == 0
                    and target_path.exists()
                    and target_path.stat().st_size > 0
                ):
                    return
                errors.append(
                    f"curl: {self._command_error(result, 'download failed')}"
                )
            except Exception as error:
                errors.append(f"curl: {error}")

        wget_path = shutil.which("wget")
        if wget_path:
            clear_target()
            try:
                result = await self._run_command(
                    [
                        wget_path,
                        "--quiet",
                        "--tries=3",
                        "--timeout=20",
                        "-O",
                        str(target_path),
                        url,
                    ],
                    timeout=timeout + 20,
                )
                if (
                    result.returncode == 0
                    and target_path.exists()
                    and target_path.stat().st_size > 0
                ):
                    return
                errors.append(
                    f"wget: {self._command_error(result, 'download failed')}"
                )
            except Exception as error:
                errors.append(f"wget: {error}")

        clear_target()
        try:
            request = urllib.request.Request(
                url, headers={"User-Agent": "ThemeDeck/3 (+Decky Loader)"}
            )

            def download_with_urllib() -> None:
                with urllib.request.urlopen(request, timeout=timeout) as response:
                    with target_path.open("wb") as target:
                        shutil.copyfileobj(response, target)

            await asyncio.to_thread(download_with_urllib)
            if target_path.exists() and target_path.stat().st_size > 0:
                return
            errors.append("urllib: download returned no data")
        except Exception as error:
            errors.append(f"urllib: {error}")

        clear_target()
        raise RuntimeError(self._trim_message("; ".join(errors), 280))

    def _yt_dlp_release_urls(self) -> tuple[str, ...]:
        return YTDLP_RELEASE_URLS_WINDOWS if self._is_windows else YTDLP_RELEASE_URLS

    async def _download_yt_dlp_binary(self, target_path: Path) -> None:
        errors: list[str] = []

        curl_path = shutil.which("curl")
        wget_path = shutil.which("wget")
        for url in self._yt_dlp_release_urls():
            if curl_path:
                result = await self._run_command(
                    [
                        curl_path,
                        "-fsSL",
                        "-k",
                        "--http1.1",
                        "--retry",
                        "3",
                        "--retry-delay",
                        "1",
                        "--connect-timeout",
                        "20",
                        "--max-time",
                        "180",
                        "-A",
                        "ThemeDeck/1.1 (+Decky Loader)",
                        "-o",
                        str(target_path),
                        url,
                    ],
                    timeout=220,
                )
                if (
                    result.returncode == 0
                    and target_path.exists()
                    and target_path.stat().st_size > 0
                    and self._is_valid_yt_dlp_binary(target_path)
                ):
                    return
                errors.append(
                    f"curl {url}: {self._command_error(result, 'download failed')}"
                )
                try:
                    if target_path.exists():
                        target_path.unlink()
                except OSError:
                    pass

            if wget_path:
                result = await self._run_command(
                    [
                        wget_path,
                        "--quiet",
                        "--tries=3",
                        "--timeout=20",
                        "--no-check-certificate",
                        "-O",
                        str(target_path),
                        url,
                    ],
                    timeout=220,
                )
                if (
                    result.returncode == 0
                    and target_path.exists()
                    and target_path.stat().st_size > 0
                    and self._is_valid_yt_dlp_binary(target_path)
                ):
                    return
                errors.append(
                    f"wget {url}: {self._command_error(result, 'download failed')}"
                )
                try:
                    if target_path.exists():
                        target_path.unlink()
                except OSError:
                    pass

            try:
                request = urllib.request.Request(
                    url,
                    headers={"User-Agent": "ThemeDeck/1.1 (+Decky Loader)"},
                )
                context = ssl._create_unverified_context()
                with urllib.request.urlopen(request, timeout=90, context=context) as response:
                    data = response.read()
                if not data:
                    raise RuntimeError("no data returned")
                target_path.write_bytes(data)
                if (
                    target_path.stat().st_size <= 0
                    or not self._is_valid_yt_dlp_binary(target_path)
                ):
                    raise RuntimeError("downloaded file was not a valid yt-dlp binary")
                return
            except Exception as error:
                errors.append(f"urllib {url}: {error}")
                try:
                    if target_path.exists():
                        target_path.unlink()
                except OSError:
                    pass

        error_summary = "; ".join(errors) if errors else "unknown download error"
        raise RuntimeError(self._trim_message(error_summary, 280))

    def _is_valid_yt_dlp_binary(self, path: Path) -> bool:
        try:
            content = path.read_bytes()
        except OSError:
            return False
        if len(content) < 64:
            return False
        head = content[:4096].lower()
        if b"<!doctype html" in head or b"<html" in head:
            return False
        if content.startswith(b"\x7fELF"):
            return True
        if content.startswith(b"#!"):
            return True
        if content.startswith(b"MZ"):
            return True
        if len(content) > 1024 * 1024:
            return True
        return False

    def _trim_message(self, message: str, limit: int = 220) -> str:
        cleaned = " ".join((message or "").split())
        if len(cleaned) <= limit:
            return cleaned
        return f"{cleaned[:limit - 3]}..."

    def _find_python_executable(self) -> str | None:
        if self._is_windows:
            candidates = [
                sys.executable,
                shutil.which("python"),
                shutil.which("py"),
                shutil.which("python3"),
            ]
        else:
            candidates = [
                shutil.which("python3"),
                shutil.which("python"),
                sys.executable,
            ]
        for candidate in candidates:
            if isinstance(candidate, str) and candidate.strip():
                return candidate
        return None

    async def _try_install_yt_dlp_with_pip(self) -> str | None:
        python3 = self._find_python_executable()
        if not python3:
            return "python3 not found"
        command = [
            python3,
            "-m",
            "pip",
            "install",
            "--upgrade",
            "--user",
            "yt-dlp[default]",
            "--trusted-host",
            "pypi.org",
            "--trusted-host",
            "files.pythonhosted.org",
        ]
        result = await self._run_command(command, timeout=300)
        if result.returncode == 0:
            return None
        return self._command_error(result, "pip install failed")

    async def _install_yt_dlp_in_venv(self) -> str | None:
        python3 = self._find_python_executable()
        if not python3:
            return "python3 not found"

        self._yt_venv_dir.parent.mkdir(parents=True, exist_ok=True)
        create_command = [python3, "-m", "venv"]
        if self._yt_venv_dir.exists():
            healthy = await self._get_yt_dlp_version({
                "command": [str(self._yt_venv_yt_dlp)], "env": None,
            })
            if not healthy:
                # A Python minor-version upgrade leaves old site-packages behind.
                # Only recreate the dedicated runtime; music/settings live elsewhere.
                create_command.append("--clear")
        create_venv_result = await self._run_command(
            [*create_command, str(self._yt_venv_dir)],
            timeout=180,
        )
        if create_venv_result.returncode != 0:
            return self._command_error(create_venv_result, "venv creation failed")

        if not self._yt_venv_python.exists():
            return f"venv python not found at {self._yt_venv_python}"

        install_result = await self._run_command(
            [
                str(self._yt_venv_python),
                "-m",
                "pip",
                "install",
                "--upgrade",
                "pip",
                "yt-dlp[default]",
                "--trusted-host",
                "pypi.org",
                "--trusted-host",
                "files.pythonhosted.org",
            ],
            timeout=300,
        )
        if install_result.returncode != 0:
            return self._command_error(install_result, "venv pip install failed")

        if not self._yt_venv_yt_dlp.exists():
            return f"yt-dlp not found at {self._yt_venv_yt_dlp}"
        return None
