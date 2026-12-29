import asyncio
import importlib.util
import logging
import subprocess
import sys
import tempfile
import types
from pathlib import Path
from unittest.mock import patch

if "decky" not in sys.modules:
    sys.modules["decky"] = types.SimpleNamespace(
        logger=logging.getLogger("test"),
        DECKY_PLUGIN_SETTINGS_DIR=tempfile.gettempdir(),
    )
spec = importlib.util.spec_from_file_location("themedeck", Path(__file__).resolve().parents[1] / "main.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def plugin_for(root: Path):
    plugin = module.Plugin()
    plugin._settings_dir = root
    plugin._tracks_file = root / "tracks.json"
    plugin._downloads_dir = root / "downloads"
    plugin._downloads_dir.mkdir(parents=True)
    plugin._tracks = {}
    return plugin


def fake_invocation():
    return {"command": ["yt-dlp"], "env": {}, "source": "venv", "path": "/nonexistent"}


async def check():
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        plugin = plugin_for(root)
        plugin._tracks = {"1": {"path": str(root / "existing.mp3"), "loop": True}}
        with patch.object(plugin, "_require_yt_dlp_invocation", side_effect=AssertionError("must not download")), \
             patch.object(plugin, "_run_command", side_effect=AssertionError("must not run yt-dlp")):
            result = await plugin.download_youtube_audio(1, "https://www.youtube.com/watch?v=abc", True)
        assert result["skipped"] is True
        assert plugin._tracks["1"]["path"].endswith("existing.mp3")
        assert "additional_tracks" not in plugin._tracks["1"]

        # Late assignment during download: do not append or keep an unused copy.
        plugin = plugin_for(root / "late")
        app_dir = plugin._downloads_dir / "1"
        app_dir.mkdir(parents=True)
        downloaded = app_dir / "late [abc].m4a"

        async def fake_run(command, **kwargs):
            downloaded.write_bytes(b"audio")
            plugin._tracks["1"] = {"path": str(root / "late" / "manual.mp3"), "loop": True}
            return subprocess.CompletedProcess(command, 0, str(downloaded) + "\n", "")

        with patch.object(plugin, "_require_yt_dlp_invocation", return_value=fake_invocation()), \
             patch.object(plugin, "_run_command", side_effect=fake_run):
            result = await plugin.download_youtube_audio(1, "https://www.youtube.com/watch?v=abc", True)
        assert result["skipped"] is True
        assert plugin._tracks["1"]["path"].endswith("manual.mp3")
        assert "additional_tracks" not in plugin._tracks["1"]
        assert not downloaded.exists(), "unassigned automatic download must be removed"

    print("Automatic download guards: existing and late assignments are preserved without extra songs")


asyncio.run(check())
