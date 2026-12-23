"""Windows runtime, file browser, and Steam discovery regression checks."""
from __future__ import annotations

import asyncio
import hashlib
import importlib.util
import io
import logging
from pathlib import Path
import subprocess
import sys
import tempfile
import types
import zipfile
from unittest.mock import AsyncMock, patch

if "decky" not in sys.modules:
    decky = types.ModuleType("decky")
    decky.DECKY_PLUGIN_SETTINGS_DIR = tempfile.gettempdir()
    decky.logger = types.SimpleNamespace(
        info=lambda *_: None, warning=lambda *_: None, error=lambda *_: None
    )
    sys.modules["decky"] = decky

spec = importlib.util.spec_from_file_location(
    "themedeck", Path(__file__).resolve().parents[1] / "main.py"
)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


async def check() -> None:
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        module.decky.DECKY_PLUGIN_SETTINGS_DIR = directory
        plugin = module.Plugin()
        plugin._debug_log_file = root / "debug.log"
        plugin._is_windows = True
        plugin._bin_dir = root / "bin"
        plugin._yt_dlp_path = plugin._bin_dir / "yt-dlp.exe"
        plugin._yt_venv_dir = root / "ytvenv"
        plugin._yt_venv_bin = plugin._yt_venv_dir / "Scripts"
        plugin._yt_venv_python = plugin._yt_venv_bin / "python.exe"
        plugin._yt_venv_yt_dlp = plugin._yt_venv_bin / "yt-dlp.exe"
        plugin._deno_dir = root / "deno"
        plugin._deno_path = plugin._deno_dir / "bin" / "deno.exe"

        # Windows downloads must use the official standalone .exe, not the POSIX script.
        release_urls = plugin._yt_dlp_release_urls()
        assert release_urls and all(url.endswith("yt-dlp.exe") for url in release_urls)
        assert release_urls != module.YTDLP_RELEASE_URLS

        # A downloaded .exe at the local path is recognized even without POSIX x bits.
        plugin._bin_dir.mkdir(parents=True, exist_ok=True)
        plugin._yt_dlp_path.write_bytes(b"MZ" + b"\0" * 128)
        plugin._preferred_yt_dlp_source = "local"
        with patch.object(module.shutil, "which", return_value=None):
            invocation = plugin._resolve_yt_dlp_invocation()
        assert invocation and invocation["source"] == "local"
        assert invocation["path"] == str(plugin._yt_dlp_path)

        # The venv layout on Windows uses Scripts\python.exe and Scripts\yt-dlp.exe.
        commands: list[list[str]] = []

        async def fake_run(command: list[str], **_kwargs: object) -> subprocess.CompletedProcess[str]:
            commands.append(command)
            if "--version" in command:
                return subprocess.CompletedProcess(command, 1, "", "missing")
            if "venv" in command:
                plugin._yt_venv_bin.mkdir(parents=True, exist_ok=True)
                plugin._yt_venv_python.write_bytes(b"python")
                return subprocess.CompletedProcess(command, 0, "", "")
            if "pip" in command:
                plugin._yt_venv_yt_dlp.write_bytes(b"yt-dlp")
                return subprocess.CompletedProcess(command, 0, "", "")
            return subprocess.CompletedProcess(command, 0, "", "")

        with patch.object(plugin, "_find_python_executable", return_value=r"C:\Python\python.exe"):
            with patch.object(plugin, "_run_command", side_effect=fake_run):
                assert await plugin._install_yt_dlp_in_venv() is None
        assert commands[0][0] == r"C:\Python\python.exe"
        pip_command = next(command for command in commands if "pip" in command)
        assert pip_command[0] == str(plugin._yt_venv_python)
        assert str(plugin._yt_venv_python).endswith("Scripts/python.exe")
        assert "yt-dlp[default]" in pip_command

        # Windows Deno installation uses the MSVC zip and extracts deno.exe.
        archive_buffer = io.BytesIO()
        with zipfile.ZipFile(archive_buffer, "w") as archive:
            archive.writestr("deno.exe", b"windows-deno-binary")
        archive_bytes = archive_buffer.getvalue()
        checksum = hashlib.sha256(archive_bytes).hexdigest()
        requested_urls: list[str] = []

        async def fake_download(url: str, target: Path, timeout: int = 220) -> None:
            del timeout
            requested_urls.append(url)
            if url.endswith(".sha256sum"):
                target.write_text(f"{checksum}  deno.zip\n", encoding="utf-8")
            else:
                target.write_bytes(archive_bytes)

        with patch.object(module.platform, "system", return_value="Windows"):
            with patch.object(module.platform, "machine", return_value="AMD64"):
                with patch.object(plugin, "_download_file", side_effect=fake_download):
                    await plugin._install_deno()
        assert any(url.endswith("/deno-x86_64-pc-windows-msvc.zip") for url in requested_urls)
        assert plugin._deno_path.name == "deno.exe"
        assert plugin._deno_path.read_bytes() == b"windows-deno-binary"

        # Local file browser starts from the real home directory and exposes parents.
        roots = await plugin.get_local_file_roots()
        assert roots["home"] == str(Path.home())
        assert roots["separator"] == module.os.sep
        labels = [item["label"] for item in roots["shortcuts"]]
        assert labels[0] == "Home" and labels[-1] == "Root"
        sample = root / "music sample" / "nested"
        sample.mkdir(parents=True)
        (sample / "song.mp3").write_bytes(b"audio")
        listing = await plugin.list_directory(str(sample.parent))
        assert listing["path"] == str(sample.parent.resolve())
        assert listing["parent"] == str(sample.parent.resolve().parent)
        assert listing["dirs"] == ["nested"]
        assert await plugin.list_directory(str(root / "does-not-exist")) is not None

        # Storage file IDs stay POSIX-like so cleanup routing works on Windows too.
        download_dir = root / "downloads" / "42"
        download_dir.mkdir(parents=True)
        audio = download_dir / "song.m4a"
        audio.write_bytes(b"audio")
        plugin._downloads_dir = root / "downloads"
        plugin._preview_dir = root / "previews"
        plugin._tracks_file = root / "tracks.json"
        plugin._tracks = {"42": {"path": str(audio), "filename": audio.name}}
        storage = await plugin.get_song_storage()
        assert [item["id"] for item in storage["files"]] == ["downloads/42/song.m4a"]

        # Windows Steam roots include the configured Program Files install path.
        steam_root = root / "Steam"
        (steam_root / "steamapps").mkdir(parents=True)
        with patch.dict(module.os.environ, {"PROGRAMFILES(X86)": str(root)}):
            found_roots = plugin._get_steam_roots()
        assert steam_root.resolve() in found_roots

        # Error log report includes full debug log, environment, and client metadata.
        plugin._debug_log_file.write_text(
            "[2026-12-22 12:00:00] [ERROR] first failure\n"
            "[2026-12-22 12:00:01] [client] second line\n",
            encoding="utf-8",
        )
        report = await plugin.get_error_log(
            {"build_id": "test-build", "user_agent": "Windows Test Agent"}
        )
        assert "==== ThemeDeck Error Log ====" in report["content"]
        assert "Client build_id: test-build" in report["content"]
        assert "Client user_agent: Windows Test Agent" in report["content"]
        assert "first failure" in report["content"]
        assert "second line" in report["content"]
        assert report["exists"] is True
        assert report["lines"] == 2
        assert report["path"] == str(plugin._debug_log_file)

        desktop = root / "Desktop"
        desktop.mkdir()
        with patch.object(module.Path, "home", return_value=root):
            exported = await plugin.export_error_log({"build_id": "test-build"})
        exported_path = Path(exported["exported_path"])
        assert exported_path.parent == desktop
        assert exported_path.name.startswith("ThemeDeck-error-log-")
        assert exported_path.suffix == ".txt"
        assert exported_path.read_text(encoding="utf-8") == exported["content"]
        assert "first failure" in exported_path.read_text(encoding="utf-8")

        print("Windows runtime, file browser, storage IDs, error log, and Steam discovery checks passed")


asyncio.run(check())
