"""Song backup integration tests use only temporary music/settings directories."""
import asyncio
import importlib.util
import json
import logging
from pathlib import Path
import sys
import tempfile
import types
from unittest.mock import patch
import zipfile

sys.modules["decky"] = types.SimpleNamespace(logger=logging.getLogger("test"))
spec = importlib.util.spec_from_file_location("themedeck", Path(__file__).resolve().parents[1] / "main.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


async def check():
    with tempfile.TemporaryDirectory() as directory:
        home = Path(directory).resolve()
        module.decky.DECKY_PLUGIN_SETTINGS_DIR = str(home / "settings")
        plugin = module.Plugin()
        local = home / "local" / "same.mp3"
        downloaded = plugin._downloads_dir / "same.mp3"
        preview = plugin._preview_dir / "preview.m4a"
        unused = plugin._downloads_dir / "unused.mp3"
        for path, data in ((local, b"local audio"), (downloaded, b"downloaded audio"),
                           (preview, b"assigned preview"), (unused, b"do not include")):
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
        missing = home / "missing.mp3"
        plugin._tracks = {
            "1": {"path": str(local), "filename": "Custom title ♫", "volume": .5,
                  "additional_tracks": [{"path": str(downloaded), "filename": "YouTube title"},
                                        {"path": str(missing), "filename": "Lost song"}]},
            "__global__": {"path": str(local), "filename": local.name},
            "__store__": {"path": str(preview), "filename": preview.name},
        }
        before = json.loads(json.dumps(plugin._tracks))
        with patch.object(module.Path, "home", return_value=home), patch.object(
            plugin, "_read_steam_library_games", return_value=([{"appid": 1, "name": "Test game"}], set())
        ):
            result = await plugin.backup_songs()
            output = Path(result["path"])
            assert output.parent == home / "Music" / "ThemeDeck-backups"
            assert result["file_count"] == 3 and result["assignment_count"] == 3
            assert result["missing_files"] == [{"assignment": "1", "path": str(missing)}]
            with zipfile.ZipFile(output) as archive:
                assert archive.testzip() is None
                assert json.loads(archive.read("tracks.json")) == before
                manifest = json.loads(archive.read("manifest.json"))
                songs = manifest["assignments"]["1"]["songs"]
                assert [song["track"]["filename"] for song in songs] == ["Custom title ♫", "YouTube title", "Lost song"]
                assert songs[2]["archive_path"] is None
                assert archive.read(songs[0]["archive_path"]) == local.read_bytes()
                assert archive.read(songs[1]["archive_path"]) == downloaded.read_bytes()
                assert manifest["assignments"]["__global__"]["songs"][0]["archive_path"] == songs[0]["archive_path"]
                assert len([name for name in archive.namelist() if name.startswith("audio/")]) == 3
                listing = archive.read("songs.txt").decode()
                assert "Test game [1]" in listing and "MISSING" in listing and "YouTube title" in listing
            second = await plugin.backup_songs()
            assert plugin._tracks == before
            assert second["path"] != result["path"] and output.exists()
            # A failed read/write leaves neither a completed ZIP nor partial debris.
            existing = set(output.parent.iterdir())
            with patch.object(module.zipfile.ZipFile, "write", side_effect=PermissionError("unreadable")):
                try:
                    await plugin.backup_songs()
                    raise AssertionError("Failure was hidden")
                except PermissionError:
                    pass
            assert set(output.parent.iterdir()) == existing
            async with plugin._storage_lock:
                try:
                    await plugin.backup_songs()
                    raise AssertionError("Transfer lock ignored")
                except RuntimeError:
                    pass
            # Empty backups still export a usable assignment list.
            plugin._tracks = {}
            empty = await plugin.backup_songs()
            assert empty["file_count"] == 0 and not empty["missing_files"]
        assert local.exists() and downloaded.exists() and unused.exists()
        assert before["1"]["additional_tracks"][0]["path"] == str(downloaded)
        print("Song backup contents, playlists, deduplication, missing files, unique paths, failure cleanup, and locking passed")


asyncio.run(check())
