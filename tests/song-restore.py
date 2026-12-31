"""Automatic Backup & Restore tests use temporary fixture directories only."""
import asyncio
import importlib.util
import json
import logging
import os
from pathlib import Path
import sys
import tempfile
import types
from unittest.mock import patch
import zipfile

sys.modules['decky'] = types.SimpleNamespace(logger=logging.getLogger('test'))
spec = importlib.util.spec_from_file_location('themedeck', Path(__file__).resolve().parents[1] / 'main.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

async def must_fail(awaitable):
    try:
        await awaitable
    except (ValueError, RuntimeError, OSError, FileNotFoundError):
        return
    raise AssertionError('Unsafe restore unexpectedly succeeded')

async def check():
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        home = root / 'home'
        home.mkdir()
        old_home = os.environ.get('HOME')
        os.environ['HOME'] = str(home)
        module.decky.DECKY_PLUGIN_SETTINGS_DIR = str(root / 'settings')
        try:
            plugin = module.Plugin()
            plugin._settings_dir.mkdir(parents=True)
            plugin._downloads_dir.mkdir(parents=True)
            plugin._preview_dir.mkdir(parents=True)
            audio_a = plugin._downloads_dir / '1' / 'first.mp3'
            audio_b = plugin._downloads_dir / '2' / 'second.m4a'
            audio_a.parent.mkdir(parents=True)
            audio_b.parent.mkdir(parents=True)
            audio_a.write_bytes(b'first audio bytes')
            audio_b.write_bytes(b'second audio bytes')
            plugin._tracks = {
                '10': {
                    'path': str(audio_a), 'filename': 'first.mp3', 'volume': 0.75,
                    'start_offset': 1.25, 'loop': True, 'assigned_at': 123,
                    'additional_tracks': [{'path': str(audio_b), 'filename': 'second.m4a'}],
                },
                '__global__': {'path': str(audio_a), 'filename': 'first.mp3', 'volume': 0.5, 'loop': False},
            }
            plugin._save_tracks()
            backup = await plugin.backup_songs()
            backup_name = Path(backup['path']).name
            listed = await plugin.list_song_backups()
            assert listed['directory'] == str(home / 'Music' / 'ThemeDeck-backups')
            assert [item['filename'] for item in listed['backups']] == [backup_name]
            assert listed['backups'][0]['file_count'] == 2

            # Current assignments are replaced, while old audio files stay on disk.
            plugin._tracks = {'99': {'path': str(audio_b), 'filename': 'second.m4a'}}
            plugin._save_tracks()
            restored = await plugin.restore_song_backup(backup_name)
            assert set(plugin._tracks) == {'10', '__global__'}
            assert set(restored['tracks']) == {'10', '__global__'}
            assert restored['restored_files'] == 2
            assert restored['restored_songs'] == 3
            assert restored['skipped_songs'] == 0
            game = plugin._tracks['10']
            assert game['volume'] == 0.75 and game['start_offset'] == 1.25 and game['loop'] is True
            assert len(plugin._playlist_entries(game)) == 2
            restored_a = Path(game['path'])
            restored_b = Path(game['additional_tracks'][0]['path'])
            assert restored_a.is_file() and restored_b.is_file()
            assert restored_a.read_bytes() == b'first audio bytes'
            assert restored_b.read_bytes() == b'second audio bytes'
            assert Path(plugin._tracks['__global__']['path']) == restored_a
            assert plugin._tracks['__global__']['volume'] == 0.5 and plugin._tracks['__global__']['loop'] is False
            assert audio_a.exists() and audio_b.exists()
            assert (plugin._settings_dir / 'tracks-before-restore.json').is_file()
            assert json.loads(plugin._tracks_file.read_text()) == plugin._tracks

            # Missing audio is skipped with a warning instead of restoring a broken assignment.
            missing = root / 'gone.mp3'
            plugin._tracks = {'20': {'path': str(missing), 'filename': 'gone.mp3'}}
            partial_backup = await plugin.backup_songs()
            partial_name = Path(partial_backup['path']).name
            pending = plugin._tracks
            plugin._tracks = {}
            partial = await plugin.restore_song_backup(partial_name)
            assert plugin._tracks == {} and partial['skipped_songs'] == 1
            assert partial['warnings']

            # Reject traversal filenames and malformed/unsafe archives without changing assignments.
            before = json.loads(json.dumps(plugin._tracks))
            backup_dir = plugin._song_backup_directory()
            for invalid_name in ('../outside.zip', '/tmp/outside.zip', 'not-a-zip.txt'):
                await must_fail(plugin.restore_song_backup(invalid_name))
            bad = backup_dir / 'bad-format.zip'
            with zipfile.ZipFile(bad, 'w') as archive:
                archive.writestr('manifest.json', json.dumps({'format': 'other', 'version': 1, 'assignments': {}}))
                archive.writestr('tracks.json', '{}')
            await must_fail(plugin.restore_song_backup(bad.name))
            unsafe = backup_dir / 'unsafe-path.zip'
            with zipfile.ZipFile(unsafe, 'w') as archive:
                archive.writestr('manifest.json', json.dumps({'format': 'themedeck-song-backup', 'version': 1, 'assignments': {'1': {'songs': [{'track': {'path': '/x.mp3'}, 'archive_path': 'audio/../evil.mp3'}]}}}))
                archive.writestr('tracks.json', '{}')
                archive.writestr('audio/../evil.mp3', b'evil')
            await must_fail(plugin.restore_song_backup(unsafe.name))
            assert plugin._tracks == before
            assert not (root / 'evil.mp3').exists()

            # Storage work blocks restore, and failed persistence rolls back memory and extracted files.
            real_backup = backup_dir / backup_name
            async with plugin._storage_lock:
                await must_fail(plugin.restore_song_backup(real_backup.name))
            restored_root = plugin._downloads_dir / 'restored'
            restored_before = sorted(restored_root.iterdir()) if restored_root.exists() else []
            with patch.object(plugin, '_save_tracks', side_effect=OSError('disk full')):
                await must_fail(plugin.restore_song_backup(real_backup.name))
            assert plugin._tracks == before
            restored_after = sorted(restored_root.iterdir()) if restored_root.exists() else []
            assert restored_after == restored_before
            print('Automatic backup restore: metadata, playlists, shared files, missing audio, validation, locking, rollback passed')
        finally:
            if old_home is None:
                os.environ.pop('HOME', None)
            else:
                os.environ['HOME'] = old_home

asyncio.run(check())
