"""Tests for persisted per-track loop points in main.py.

Run with: python3 -m unittest discover -s tests
"""

from __future__ import annotations

import sys
import tempfile
import types
import unittest
from pathlib import Path

decky = sys.modules.setdefault("decky", types.ModuleType("decky"))
decky.DECKY_PLUGIN_SETTINGS_DIR = getattr(
    decky, "DECKY_PLUGIN_SETTINGS_DIR", tempfile.gettempdir()
)
decky.logger = getattr(
    decky,
    "logger",
    types.SimpleNamespace(
        info=lambda *_: None, warning=lambda *_: None, error=lambda *_: None
    ),
)
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import main  # noqa: E402


class LoopPointValidationTest(unittest.TestCase):
    def test_accepts_finite_nonnegative_start_before_end(self) -> None:
        self.assertEqual(main.normalize_loop_points(0, 3), (0.0, 3.0))
        self.assertEqual(main.normalize_loop_points(1.125, 2.375), (1.25, 2.5))
        self.assertEqual(main.normalize_loop_points("0.25", "1.75"), (0.25, 1.75))
        self.assertEqual(main.normalize_loop_points(0.1, 0.2), (0.0, 0.25))
        self.assertEqual(
            main.normalize_loop_points(
                main.MAX_LOOP_POINT_SECONDS - 0.25, main.MAX_LOOP_POINT_SECONDS
            ),
            (main.MAX_LOOP_POINT_SECONDS - 0.25, main.MAX_LOOP_POINT_SECONDS),
        )

    def test_clear_values_return_none(self) -> None:
        self.assertIsNone(main.normalize_loop_points(None, None))

    def test_rejects_invalid_values(self) -> None:
        for start, end in (
            (-0.25, 2),
            (0, -2),
            (-1e308, 2),
            (2, 2),
            (3, 2),
            (0.1, 0.1),
            (0.2, 0.3),
            (1.0, 1.1),
            (float("nan"), 2),
            (0, float("inf")),
            (0, float("-inf")),
            (1e308, 1e307),
            (0, 1e308),
            (0, main.MAX_LOOP_POINT_SECONDS + 0.25),
            (main.MAX_LOOP_POINT_SECONDS, main.MAX_LOOP_POINT_SECONDS + 1),
            (None, 2),
            (1, None),
            ("bad", 2),
            (True, 2),
        ):
            with self.subTest(start=start, end=end):
                with self.assertRaises(ValueError):
                    main.normalize_loop_points(start, end)


class LoopPointPersistenceTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name).resolve()
        self.plugin = main.Plugin()
        self.plugin._tracks_file = self.root / "tracks.json"
        self.plugin._downloads_dir = self.root / "downloads"
        self.plugin._preview_dir = self.root / "previews"
        self.plugin._downloads_dir.mkdir()
        self.plugin._preview_dir.mkdir()
        self.a = self.plugin._downloads_dir / "a.mp3"
        self.b = self.plugin._downloads_dir / "b.m4a"
        self.a.write_bytes(b"a")
        self.b.write_bytes(b"bb")

    def tearDown(self) -> None:
        self.temp.cleanup()

    async def test_sets_and_clears_points_on_every_scope_and_playlist_entry(self) -> None:
        for key, assign, setter in (
            (
                "42",
                lambda p: self.plugin.set_track(42, str(p), p.name),
                lambda path, start, end: self.plugin.set_loop_points(
                    "42", path, start, end
                ),
            ),
            (
                "__global__",
                lambda p: self.plugin.set_global_track(str(p), p.name),
                lambda path, start, end: self.plugin.set_loop_points(
                    "__global__", path, start, end
                ),
            ),
            (
                "__store__",
                lambda p: self.plugin.set_store_track(str(p), p.name),
                lambda path, start, end: self.plugin.set_loop_points(
                    "__store__", path, start, end
                ),
            ),
        ):
            await assign(self.a)
            await assign(self.b)
            await setter(str(self.a), 0.25, 12.5)
            await setter(str(self.b), 3.125, 20.875)
            root = self.plugin._tracks[key]
            self.assertEqual((root["loop_start"], root["loop_end"]), (0.25, 12.5))
            additional = root["additional_tracks"][0]
            self.assertEqual(
                (additional["loop_start"], additional["loop_end"]), (3.25, 21.0)
            )
            # Reorder keeps points attached to each song.
            await self.plugin.move_playlist_track(key, str(self.b), -1)
            root = self.plugin._tracks[key]
            self.assertEqual(root["path"], str(self.b))
            self.assertEqual((root["loop_start"], root["loop_end"]), (3.25, 21.0))
            self.assertEqual(
                (
                    root["additional_tracks"][0]["loop_start"],
                    root["additional_tracks"][0]["loop_end"],
                ),
                (0.25, 12.5),
            )
            # Removing the primary preserves the surviving song's own points.
            await self.plugin.remove_playlist_track(key, str(self.b))
            remaining = self.plugin._tracks[key]
            self.assertEqual(remaining["path"], str(self.a))
            self.assertEqual((remaining["loop_start"], remaining["loop_end"]), (0.25, 12.5))
            # Clearing removes both fields.
            await setter(str(self.a), None, None)
            self.assertNotIn("loop_start", self.plugin._tracks[key])
            self.assertNotIn("loop_end", self.plugin._tracks[key])
            await self.plugin.remove_playlist_track(key, str(self.a))
            self.assertNotIn(key, self.plugin._tracks)

    async def test_points_survive_reload_and_additional_assignment(self) -> None:
        await self.plugin.set_track(42, str(self.a), self.a.name)
        await self.plugin.set_loop_points("42", str(self.a), 1.5, 8.75)
        await self.plugin.set_loop_points("42", None, 1.5, 8.75)
        await self.plugin.set_track(42, str(self.b), self.b.name)
        self.assertEqual(
            (
                self.plugin._tracks["42"]["loop_start"],
                self.plugin._tracks["42"]["loop_end"],
            ),
            (1.5, 8.75),
        )
        self.assertNotIn("loop_start", self.plugin._tracks["42"]["additional_tracks"][0])
        reloaded = main.Plugin()
        reloaded._tracks_file = self.plugin._tracks_file
        reloaded._load_tracks()
        self.assertEqual(reloaded._tracks["42"]["loop_start"], 1.5)
        self.assertEqual(reloaded._tracks["42"]["loop_end"], 8.75)

    async def test_rejects_invalid_points_unknown_key_and_missing_song(self) -> None:
        await self.plugin.set_track(42, str(self.a), self.a.name)
        with self.assertRaises(ValueError):
            await self.plugin.set_loop_points("99", str(self.a), 0, 2)
        with self.assertRaises(ValueError):
            await self.plugin.set_loop_points("42", str(self.b), 0, 2)
        with self.assertRaises(ValueError):
            await self.plugin.set_loop_points("42", str(self.a), 2, 1)
        self.assertNotIn("loop_start", self.plugin._tracks["42"])

    async def test_legacy_tracks_without_loop_points_are_preserved(self) -> None:
        legacy = {"42": {"app_id": 42, "path": str(self.a), "filename": "a.mp3"}}
        self.plugin._tracks_file.write_text(
            __import__("json").dumps(legacy), encoding="utf-8"
        )
        self.plugin._load_tracks()
        self.assertEqual(self.plugin._tracks["42"]["path"], str(self.a))
        self.assertNotIn("loop_start", self.plugin._tracks["42"])


if __name__ == "__main__":
    unittest.main()
