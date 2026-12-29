"""Tests for the non-Steam shortcut helpers in main.py.

Run with: python3 -m unittest discover -s tests
"""

from __future__ import annotations

import asyncio
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import patch

# main.py imports the `decky` module that only exists inside Decky Loader.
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
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import main  # noqa: E402


def _string(key: str, value: str) -> bytes:
    return b"\x01" + key.encode() + b"\x00" + value.encode() + b"\x00"


def _int32(key: str, value: int) -> bytes:
    return b"\x02" + key.encode() + b"\x00" + value.to_bytes(4, "little", signed=True)


def _map(key: str, body: bytes) -> bytes:
    return b"\x00" + key.encode() + b"\x00" + body + b"\x08"


def _shortcut(index: int, app_id: int, name: str, key_case: str = "appid") -> bytes:
    body = (
        _int32(key_case, app_id)
        + _string("AppName", name)
        + _string("Exe", '"/usr/bin/true"')
        + _int32("IsHidden", 0)
        + _map("tags", _string("0", "favorite"))
    )
    return _map(str(index), body)


def _shortcuts_vdf(*entries: bytes) -> bytes:
    return _map("shortcuts", b"".join(entries)) + b"\x08"


class ExtractShortcutsTest(unittest.TestCase):
    def test_reads_names_and_unsigned_app_ids(self) -> None:
        data = _shortcuts_vdf(
            # 3934190733 stored as a signed int32
            _shortcut(0, 3934190733 - 2**32, "Battle.net"),
            _shortcut(1, -1234567890, "Diablo IV", key_case="appID"),
        )
        self.assertEqual(
            main.extract_non_steam_shortcuts(data),
            [
                {"appid": 3934190733, "name": "Battle.net"},
                {"appid": 3060399406, "name": "Diablo IV"},
            ],
        )

    def test_skips_entries_without_name_or_app_id(self) -> None:
        data = _shortcuts_vdf(
            _map("0", _string("AppName", "No ID")),
            _shortcut(1, -5, ""),
            _shortcut(2, -6, "Hades"),
        )
        self.assertEqual(
            main.extract_non_steam_shortcuts(data),
            [{"appid": 2**32 - 6, "name": "Hades"}],
        )

    def test_empty_file(self) -> None:
        self.assertEqual(main.extract_non_steam_shortcuts(_shortcuts_vdf()), [])

    def test_rejects_unknown_types(self) -> None:
        with self.assertRaises(ValueError):
            main.parse_binary_vdf(b"\x09bad\x00")

    def test_rejects_truncated_values_and_missing_terminators(self) -> None:
        cases = {
            "unterminated key": b"\x01short",
            "unterminated string value": b"\x01key\x00value",
            "truncated int32": b"\x02key\x00\x01\x02",
            "truncated uint64": b"\x07key\x00\x01\x02\x03",
            "truncated map key": b"\x00key",
            "missing map terminator": b"\x01key\x00value\x00",
        }
        for label, data in cases.items():
            with self.subTest(label=label):
                with self.assertRaises(ValueError):
                    main.parse_binary_vdf(data)

    def test_rejects_excessive_nesting(self) -> None:
        depth = main.MAX_BINARY_VDF_DEPTH + 2
        data = b"\x00k\x00" * depth + b"\x08" * depth
        with self.assertRaises(ValueError):
            main.parse_binary_vdf(data)

    def test_rejects_shortcuts_file_truncated_mid_entry(self) -> None:
        valid = _shortcuts_vdf(_shortcut(0, 3934190733 - 2**32, "Battle.net"))
        for cut in range(1, len(valid)):
            with self.subTest(cut=cut):
                try:
                    main.extract_non_steam_shortcuts(valid[:cut])
                except ValueError:
                    pass


class CleanSearchNameTest(unittest.TestCase):
    def test_strips_tags_and_trademarks(self) -> None:
        cases = {
            "Super Mario World (USA)": "Super Mario World",
            "Chrono Trigger (USA) [!]": "Chrono Trigger",
            "The Witcher 3 [GOG]": "The Witcher 3",
            "Assassin's Creed® Valhalla™": "Assassin's Creed Valhalla",
            "  Hades  -  ": "Hades",
            "(Untitled)": "(Untitled)",
            "Batman: Arkham Knight": "Batman: Arkham Knight",
        }
        for raw, expected in cases.items():
            with self.subTest(raw=raw):
                self.assertEqual(main.clean_game_search_name(raw), expected)


class LauncherDetectionTest(unittest.TestCase):
    def test_launchers_are_detected(self) -> None:
        for name in (
            "Battle.net",
            "EA App",
            "Repair EA App",
            "Ubisoft Connect",
            "Rockstar Games Launcher",
            "Epic Games",
            "GOG Galaxy",
            "itch.io",
            "STOVE Client",
            "Some New Launcher",
            "Google Chrome",
            "Heroic Games Launcher",
            # Spaceless names written by shortcut tools (NonSteamLaunchers).
            "EAapp",
            "RockstarGamesLauncher",
            "UbisoftConnectx",
            "NonSteamLaunchers",
        ):
            with self.subTest(name=name):
                self.assertTrue(main.is_launcher_shortcut_name(name))

    def test_games_are_not_launchers(self) -> None:
        for name in (
            "Diablo IV",
            "Assassin's Creed Valhalla",
            "Red Dead Redemption 2",
            "Hollow Knight",
            "Cyberpunk 2077 (GOG)",
            "Anno117",
            "Anno 117 - Pax Romana",
            "Disney's Hercules",
            "Mafia Classic",
            "Metro Exodus Enhanced Edition",
            "Prehistorik 2",
            "Prince of Persia The Lost Crown",
            "Red Dead Redemption II",
            "Starcraft II",
            "Worms World Party Remastered",
            "Origins of Madness",
            "Battlefield 6",
            "EA Sports FC 26",
        ):
            with self.subTest(name=name):
                self.assertFalse(main.is_launcher_shortcut_name(name))


class ShortcutDiscoveryTest(unittest.TestCase):
    def _plugin(self, root: Path) -> main.Plugin:
        plugin = main.Plugin.__new__(main.Plugin)
        plugin._debug_log_file = root / "debug.log"
        plugin._is_windows = False
        return plugin

    def test_discovers_valid_userdata_shortcuts_and_skips_bad_files(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            first = root / "userdata" / "111" / "config"
            second = root / "userdata" / "222" / "config"
            first.mkdir(parents=True)
            second.mkdir(parents=True)
            (first / "shortcuts.vdf").write_bytes(
                _shortcuts_vdf(
                    _shortcut(0, 3934190733 - 2**32, "Battle.net"),
                    _shortcut(1, -1234567890, "The Witcher 3 [GOG]"),
                    _shortcut(2, 0, "Ignored zero id"),
                )
            )
            (second / "shortcuts.vdf").write_bytes(
                _shortcuts_vdf(
                    # Duplicate shortcut ID across profiles: keep the first.
                    _shortcut(0, -1234567890, "Duplicate"),
                    _shortcut(1, 42, "Hollow Knight"),
                )
            )
            (root / "userdata" / "333" / "config").mkdir(parents=True)
            (root / "userdata" / "333" / "config" / "shortcuts.vdf").write_bytes(
                b"\x02AppID\x00\x01\x02"
            )

            plugin = self._plugin(root)
            with patch.object(plugin, "_get_steam_roots", return_value=[root]):
                shortcuts = plugin._read_non_steam_shortcuts()
                async_shortcuts = asyncio.run(plugin.get_non_steam_shortcuts())

            self.assertEqual(async_shortcuts, {"shortcuts": shortcuts})
            self.assertEqual(
                shortcuts,
                [
                    {
                        "appid": 3934190733,
                        "name": "Battle.net",
                        "search_name": "Battle.net",
                        "launcher": True,
                    },
                    {
                        "appid": 42,
                        "name": "Hollow Knight",
                        "search_name": "Hollow Knight",
                        "launcher": False,
                    },
                    {
                        "appid": 2**32 - 1234567890,
                        "name": "The Witcher 3 [GOG]",
                        "search_name": "The Witcher 3",
                        "launcher": False,
                    },
                ],
            )

    def test_linux_default_steam_roots_find_shortcuts(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            config = (
                home / ".local" / "share" / "Steam" / "userdata" / "111" / "config"
            )
            config.mkdir(parents=True)
            (config / "shortcuts.vdf").write_bytes(
                _shortcuts_vdf(_shortcut(0, 42, "Hades"))
            )
            plugin = self._plugin(home)
            with patch.object(main.Path, "home", return_value=home):
                shortcuts = plugin._read_non_steam_shortcuts()
            self.assertEqual([item["name"] for item in shortcuts], ["Hades"])

    def test_windows_program_files_steam_root_finds_shortcuts(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            home = root / "home"
            home.mkdir()
            config = (
                root
                / "Program Files (x86)"
                / "Steam"
                / "userdata"
                / "111"
                / "config"
            )
            config.mkdir(parents=True)
            (config / "shortcuts.vdf").write_bytes(
                _shortcuts_vdf(_shortcut(0, -5, "Celeste"))
            )
            plugin = self._plugin(root)
            plugin._is_windows = True
            with patch.object(main.Path, "home", return_value=home):
                with patch.dict(
                    main.os.environ,
                    {"PROGRAMFILES(X86)": str(root / "Program Files (x86)")},
                    clear=False,
                ):
                    shortcuts = plugin._read_non_steam_shortcuts()
            self.assertEqual(
                shortcuts,
                [
                    {
                        "appid": 2**32 - 5,
                        "name": "Celeste",
                        "search_name": "Celeste",
                        "launcher": False,
                    }
                ],
            )


if __name__ == "__main__":
    unittest.main()
