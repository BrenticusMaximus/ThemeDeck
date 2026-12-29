import asyncio
import logging
import subprocess
import sys
import tempfile
import types
from pathlib import Path
from unittest.mock import AsyncMock, patch
import importlib.util

if "decky" not in sys.modules:
    sys.modules["decky"] = types.SimpleNamespace(
        logger=logging.getLogger("test"), DECKY_PLUGIN_SETTINGS_DIR=tempfile.gettempdir(),
    )
spec = importlib.util.spec_from_file_location("themedeck", Path(__file__).resolve().parents[1] / "main.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


async def check():
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        plugin = module.Plugin()
        plugin._settings_dir = root
        plugin._tracks_file = root / "tracks.json"
        plugin._downloads_dir = root / "downloads"
        plugin._downloads_dir.mkdir()
        plugin._tracks = {}

        assert plugin._normalize_download_url("https://bandcamp.com/album/theme").endswith("/theme")
        assert plugin._normalize_download_url("https://www.youtube.com/watch?v=abc").startswith("https://")
        for bad in ["file:///etc/passwd", "ftp://example.com/a", "http://localhost/a",
                    "http://127.0.0.1/a", "http://[::1]/a", "https://user:pass@example.com/a"]:
            try:
                plugin._normalize_download_url(bad)
            except ValueError:
                pass
            else:
                raise AssertionError(f"should reject {bad}")
        assert plugin._media_format_selector("https://www.youtube.com/watch?v=abc") == "bestaudio[ext=m4a]"
        assert "bestaudio[ext=mp3]" in plugin._media_format_selector("https://bandcamp.com/album/theme")

        app_dir = plugin._downloads_dir / "1"
        app_dir.mkdir(parents=True)
        downloaded = app_dir / "Song [bandcamp].mp3"

        async def fake_run(command, **kwargs):
            assert "bestaudio[ext=mp3]" in command[command.index("--format") + 1]
            assert "https://bandcamp.com/album/theme" in command
            downloaded.write_bytes(b"audio")
            return subprocess.CompletedProcess(command, 0, str(downloaded) + "\n", "")

        with patch.object(plugin, "_require_yt_dlp_invocation", AsyncMock(return_value={
            "command": ["yt-dlp"], "env": {}, "source": "venv", "path": "/nonexistent",
        })), patch.object(plugin, "_run_command", side_effect=fake_run):
            result = await plugin.download_youtube_audio(1, "https://bandcamp.com/album/theme")
        assert result["path"] == str(downloaded.resolve())
        assert plugin._tracks["1"]["path"] == str(downloaded.resolve())
        assert plugin._tracks["1"]["youtube_id"]
    print("Generic yt-dlp media URL validation and download assignment checks passed")


asyncio.run(check())
