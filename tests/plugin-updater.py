"""Updater tests use mocked GitHub metadata, local ZIPs and temporary plugin directories."""
import asyncio
import hashlib
import importlib.util
import io
import json
import logging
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

def update_zip(version, *, main_text='print("new")\n', extra=None):
    data = io.BytesIO()
    files = {
        'plugin.json': json.dumps({'name': 'ThemeDeck'}),
        'package.json': json.dumps({'name': 'themedeck', 'version': version}),
        'main.py': main_text,
        'dist/index.js': '// ' + 'x' * 120,
        'LICENSE': 'license',
    }
    files.update(extra or {})
    with zipfile.ZipFile(data, 'w') as archive:
        for name, content in files.items():
            archive.writestr('ThemeDeck/' + name, content)
    return data.getvalue()

async def check():
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        homebrew = root / 'homebrew'
        plugin_dir = homebrew / 'plugins' / 'ThemeDeck'
        settings_dir = homebrew / 'settings' / 'ThemeDeck'
        for folder in (plugin_dir / 'dist', settings_dir):
            folder.mkdir(parents=True)
        (plugin_dir / 'plugin.json').write_text(json.dumps({'name': 'ThemeDeck'}))
        (plugin_dir / 'package.json').write_text(json.dumps({'name': 'themedeck', 'version': '1.0.0'}))
        (plugin_dir / 'main.py').write_text('print("old")\n')
        (plugin_dir / 'dist' / 'index.js').write_text('// ' + 'o' * 120)
        module.decky.DECKY_PLUGIN_DIR = str(plugin_dir)
        module.decky.DECKY_HOME = str(homebrew)
        module.decky.DECKY_PLUGIN_SETTINGS_DIR = str(settings_dir)
        plugin = module.Plugin()

        assert module.plugin_version_key('v1.2.0') > module.plugin_version_key('1.2.0-rc.1')
        assert module.plugin_version_key('1.2.0') > module.plugin_version_key('1.1.9')
        for bad in ('', 'latest', '1.2'):
            try:
                module.parse_plugin_version(bad)
            except ValueError:
                pass
            else:
                raise AssertionError('Invalid version accepted: ' + bad)

        payload = update_zip('1.1.0')
        digest = 'sha256:' + hashlib.sha256(payload).hexdigest()
        def release(version='1.1.0', digest_value=digest):
            return {
                'tag_name': 'v' + version, 'latest_version': version,
                'release_name': 'ThemeDeck v' + version,
                'release_url': 'https://github.com/BrenticusMaximus/ThemeDeck/releases/tag/v' + version,
                'published_at': '2026-12-31T00:00:00Z', 'notes': 'Notes',
                'asset_name': 'ThemeDeck-v' + version + '.zip',
                'asset_url': 'https://github.com/BrenticusMaximus/ThemeDeck/releases/download/v' + version + '/ThemeDeck-v' + version + '.zip',
                'asset_digest': digest_value,
            }
        with patch.object(plugin, '_get_latest_plugin_release', return_value=release()):
            status = await plugin.check_plugin_update()
        assert status['current_version'] == '1.0.0'
        assert status['latest_version'] == '1.1.0' and status['update_available'] is True
        with patch.object(plugin, '_get_latest_plugin_release', return_value=release('1.0.0')):
            current = await plugin.check_plugin_update()
        assert current['update_available'] is False

        # GitHub response parsing accepts a valid asset and rejects untrusted URLs/prereleases.
        requested = {}
        class FakeResponse(io.BytesIO):
            def __enter__(self):
                return self
            def __exit__(self, *args):
                return False
        def fake_open(request, timeout=0, context=None):
            requested['url'] = request.full_url
            requested['context'] = context
            requested['ua'] = request.headers.get('User-agent')
            return FakeResponse(json.dumps({
                'tag_name': 'v1.1.0', 'name': 'ThemeDeck v1.1.0', 'html_url': 'https://github.com/BrenticusMaximus/ThemeDeck/releases/tag/v1.1.0',
                'published_at': '2026-12-31T00:00:00Z', 'body': 'Notes', 'draft': False, 'prerelease': False,
                'assets': [{'name': 'ThemeDeck-v1.1.0.zip', 'browser_download_url': 'https://github.com/BrenticusMaximus/ThemeDeck/releases/download/v1.1.0/ThemeDeck-v1.1.0.zip', 'digest': digest}],
            }).encode())
        with patch.object(module.urllib.request, 'urlopen', side_effect=fake_open):
            parsed = plugin._get_latest_plugin_release()
        assert parsed['latest_version'] == '1.1.0' and parsed['asset_digest'] == digest
        assert requested['url'].endswith('/releases/latest') and requested['ua'].startswith('ThemeDeck/')
        assert requested['context'] is not None
        bad_release = {
            'tag_name': 'v1.1.0', 'name': '', 'html_url': '', 'published_at': '', 'body': '', 'draft': False, 'prerelease': False,
            'assets': [{'name': 'ThemeDeck-v1.1.0.zip', 'browser_download_url': 'https://evil.example/ThemeDeck-v1.1.0.zip'}],
        }
        with patch.object(module.urllib.request, 'urlopen', side_effect=lambda request, timeout=0, context=None: FakeResponse(json.dumps(bad_release).encode())):
            try:
                plugin._get_latest_plugin_release()
            except RuntimeError:
                pass
            else:
                raise AssertionError('Untrusted update URL was accepted')

        async def download(url, target, timeout=0, data=payload):
            Path(target).write_bytes(data)
        restarts = []
        with patch.object(plugin, '_get_latest_plugin_release', return_value=release()), \
             patch.object(plugin, '_download_file', side_effect=download), \
             patch.object(plugin, '_schedule_plugin_loader_restart', side_effect=lambda: restarts.append(True)):
            result = await plugin.update_plugin()
        assert result['updated'] is True and result['latest_version'] == '1.1.0'
        assert json.loads((plugin_dir / 'package.json').read_text())['version'] == '1.1.0'
        assert (plugin_dir / 'main.py').read_text() == 'print("new")\n'
        assert 'new' in (plugin_dir / 'main.py').read_text()
        backup_plugin = Path(result['backup_path']) / 'ThemeDeck'
        assert json.loads((backup_plugin / 'package.json').read_text())['version'] == '1.0.0'
        assert (backup_plugin / 'main.py').read_text() == 'print("old")\n'
        assert restarts == [True]
        assert not list((settings_dir / 'updates').glob('themedeck-update-*'))

        # No update: do not download or restart.
        with patch.object(plugin, '_get_latest_plugin_release', return_value=release('1.1.0')):
            no_update = await plugin.update_plugin()
        assert no_update['updated'] is False

        # Checksum failure, invalid frontend, archive traversal and version mismatch leave installed files untouched.
        original_main = (plugin_dir / 'main.py').read_bytes()
        original_package = (plugin_dir / 'package.json').read_bytes()
        async def bad_download(url, target, timeout=0):
            Path(target).write_bytes(update_zip('1.2.0'))
        with patch.object(plugin, '_get_latest_plugin_release', return_value=release('1.2.0', 'sha256:' + '0' * 64)), \
             patch.object(plugin, '_download_file', side_effect=bad_download), \
             patch.object(plugin, '_schedule_plugin_loader_restart', side_effect=lambda: restarts.append(True)):
            try:
                await plugin.update_plugin()
            except RuntimeError:
                pass
            else:
                raise AssertionError('Checksum mismatch was accepted')
        assert (plugin_dir / 'main.py').read_bytes() == original_main
        assert (plugin_dir / 'package.json').read_bytes() == original_package
        unsafe_payload = update_zip('1.2.0', extra={'../evil.txt': 'bad'})
        unsafe_digest = 'sha256:' + hashlib.sha256(unsafe_payload).hexdigest()
        stale_payload = update_zip('9.9.9')
        stale_digest = 'sha256:' + hashlib.sha256(stale_payload).hexdigest()
        broken_payload = update_zip('1.2.0', main_text='def broken(:\n')
        broken_digest = 'sha256:' + hashlib.sha256(broken_payload).hexdigest()
        for bad_payload, bad_digest in ((unsafe_payload, unsafe_digest), (stale_payload, stale_digest), (broken_payload, broken_digest)):
            async def write_bad(url, target, timeout=0, data=bad_payload):
                Path(target).write_bytes(data)
            with patch.object(plugin, '_get_latest_plugin_release', return_value=release('1.2.0', bad_digest)), \
                 patch.object(plugin, '_download_file', side_effect=write_bad), \
                 patch.object(plugin, '_schedule_plugin_loader_restart', side_effect=lambda: restarts.append(True)):
                try:
                    await plugin.update_plugin()
                except (RuntimeError, ValueError):
                    pass
                else:
                    raise AssertionError('Invalid update archive was accepted')
        assert (plugin_dir / 'main.py').read_bytes() == original_main
        assert (plugin_dir / 'package.json').read_bytes() == original_package
        # A mid-install replacement failure rolls back every file already replaced.
        rollback_zip = root / 'rollback.zip'
        rollback_zip.write_bytes(update_zip('1.3.0'))
        staging = root / 'rollback-staging'
        staging.mkdir()
        rollback_files = plugin._extract_plugin_update(rollback_zip, staging, '1.3.0')
        rollback_backup = plugin._backup_plugin_before_update()
        real_replace = module.os.replace
        replace_calls = {'count': 0}
        def flaky_replace(source, target):
            replace_calls['count'] += 1
            if replace_calls['count'] == 2:
                raise OSError('replace failed')
            return real_replace(source, target)
        with patch.object(module.os, 'replace', side_effect=flaky_replace):
            try:
                plugin._install_staged_plugin(staging, rollback_files, rollback_backup)
            except OSError:
                pass
            else:
                raise AssertionError('Install replacement failure was not raised')
        assert (plugin_dir / 'main.py').read_bytes() == original_main
        assert (plugin_dir / 'package.json').read_bytes() == original_package
        print('Plugin updater: version comparison, GitHub parsing, download digest, ZIP validation, backup/install, rollback, restart scheduling passed')

asyncio.run(check())
