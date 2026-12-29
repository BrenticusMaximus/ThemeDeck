"""Fractional offsets persist for all scopes; no media playback or download."""
import asyncio
import importlib.util
import json
import logging
from pathlib import Path
import sys
import tempfile
import types

sys.modules["decky"] = types.SimpleNamespace(logger=logging.getLogger("test"))
spec = importlib.util.spec_from_file_location("themedeck", Path(__file__).resolve().parents[1] / "main.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


async def check():
    with tempfile.TemporaryDirectory() as directory:
        plugin = module.Plugin.__new__(module.Plugin)
        plugin._tracks_file = Path(directory) / "tracks.json"
        plugin._tracks = {"1": {}, "__global__": {}, "__store__": {}}
        plugin._global_track_key = "__global__"
        plugin._store_track_key = "__store__"
        for seconds in (0, 0.25, 0.5, 0.75, 1, 12.25, 29.75, 30):
            await plugin.set_start_offset(1, seconds)
            await plugin.set_global_start_offset(seconds)
            await plugin.set_store_start_offset(seconds)
            saved = json.loads(plugin._tracks_file.read_text())
            for key in ("1", "__global__", "__store__"):
                assert saved[key]["start_offset"] == seconds, (key, seconds)
        assert module.clamp_seconds(-0.25) == 0
        assert module.clamp_seconds(30.25) == 30
    print("Quarter-second and integer offsets persist for game, ambient, and store")


asyncio.run(check())
