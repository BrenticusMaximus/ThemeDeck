"""Navidrome/Subsonic backend checks using a local mocked HTTP server only."""
import asyncio
import hashlib
import importlib.util
import inspect
import io
import re
import json
import logging
import stat
import sys
import tempfile
import threading
import types
import urllib.error
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, quote_plus, urlsplit

logging.getLogger('test').setLevel(logging.ERROR)
sys.modules['decky'] = types.SimpleNamespace(logger=logging.getLogger('test'))
spec = importlib.util.spec_from_file_location(
    'themedeck', Path(__file__).resolve().parents[1] / 'main.py'
)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

server_state = {
    'username': 'alice',
    'password': 's3cret-pass',
    'downloads': 0,
    'requests': [],
    'search_requests': [],
}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send_json(self, value, status=200):
        data = json.dumps(value).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def send_raw(self, data, content_type, status=200, headers=None):
        self.send_response(status)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(data)))
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        parts = urlsplit(self.path)
        if not (parts.path.startswith('/rest/') and parts.path.endswith('.view')):
            self.send_json({'error': 'not found'}, 404)
            return
        query = {key: values[0] for key, values in parse_qs(parts.query).items()}
        server_state['requests'].append({'path': parts.path, 'query': query})
        salt = query.get('s', '')
        expected_token = hashlib.md5(
            (server_state['password'] + salt).encode('utf-8')
        ).hexdigest()
        auth_ok = (
            query.get('u') == server_state['username']
            and query.get('t') == expected_token
            and query.get('v') == '1.16.1'
            and query.get('c') == 'ThemeDeck'
            and query.get('f') == 'json'
        )
        if not auth_ok:
            self.send_json({
                'subsonic-response': {
                    'status': 'failed',
                    'error': {'code': 40, 'message': 'Wrong username or password'},
                }
            })
            return
        endpoint = parts.path[len('/rest/'):-len('.view')]
        if endpoint == 'ping':
            self.send_json({
                'subsonic-response': {
                    'status': 'ok', 'version': '1.16.1', 'type': 'navidrome',
                }
            })
            return
        if endpoint == 'search3':
            query_text = query.get('query', '')
            server_state['search_requests'].append(dict(query))
            if query_text == 'malformed':
                self.send_raw(b'{not valid json', 'application/json')
                return
            if query_text == 'failure':
                self.send_json({
                    'subsonic-response': {
                        'status': 'failed',
                        'error': {'code': 70, 'message': 'Requested data was not found'},
                    }
                })
                return
            if query_text == 'redirect':
                self.send_response(302)
                self.send_header('Location', 'http://127.0.0.1:1/blocked')
                self.send_header('Content-Length', '0')
                self.end_headers()
                return
            if query_text == 'echo-secrets':
                self.send_json({
                    'subsonic-response': {
                        'status': 'failed',
                        'error': {
                            'code': 70,
                            'message': (
                                f"invalid token {query.get('t', '')} "
                                f"salt {query.get('s', '')}"
                            ),
                        },
                    }
                }, 500)
                return
            if query_text == 'echo-password':
                self.send_json({
                    'subsonic-response': {
                        'status': 'failed',
                        'error': {
                            'code': 70,
                            'message': (
                                f"server saw password {server_state['password']} "
                                f"token {query.get('t', '')} salt {query.get('s', '')}"
                            ),
                        },
                    }
                }, 500)
                return
            songs = [
                {
                    'id': 'song-1', 'title': 'Hero Theme', 'artist': 'Band One',
                    'album': 'Album One', 'duration': '123.4', 'suffix': 'mp3',
                    'contentType': 'audio/mpeg', 'size': '2048', 'bitRate': '320',
                },
                {
                    'id': 'song-2', 'title': 'Second Song', 'artist': 'Band Two',
                    'album': 'Album Two', 'duration': 42, 'suffix': 'flac',
                    'contentType': 'audio/flac', 'size': 4096, 'bitRate': 900,
                },
                {'id': '', 'title': 'Missing ID'},
            ]
            limit = int(query.get('songCount', '20'))
            self.send_json({
                'subsonic-response': {
                    'status': 'ok',
                    'searchResult3': {'song': songs[:limit]},
                }
            })
            return
        if endpoint == 'download':
            server_state['downloads'] += 1
            song_id = query.get('id', '')
            if song_id == 'html':
                self.send_raw(b'<html>not music</html>', 'text/html')
                return
            if song_id == 'json':
                self.send_raw(b'{}', 'application/json')
                return
            if song_id == 'fail':
                self.send_json({
                    'subsonic-response': {
                        'status': 'failed',
                        'error': {'code': 70, 'message': 'Song not found'},
                    }
                }, 500)
                return
            if song_id == 'oversize':
                self.send_raw(b'x' * 512, 'audio/mpeg')
                return
            body = b'ID3' + song_id.encode('utf-8') + b'-audio'
            self.send_raw(
                body,
                'audio/mpeg',
                headers={
                    'Content-Disposition': 'attachment; filename="10 Track Name.mp3"',
                },
            )
            return
        if endpoint == 'malformed':
            self.send_raw(b'not json', 'application/json')
            return
        self.send_json({
            'subsonic-response': {
                'status': 'failed',
                'error': {'code': 0, 'message': 'Generic error'},
            }
        })


def assert_secret_absent(text, secret, label):
    if len(secret) == 1:
        pattern = r"(?<![A-Za-z0-9])" + re.escape(secret) + r"(?![A-Za-z0-9])"
        assert not re.search(pattern, text), f"{label} leaked single-char secret"
    else:
        assert secret not in text, f"{label} leaked secret"


def make_http_error(message):
    body = json.dumps({
        'subsonic-response': {
            'status': 'failed',
            'error': {'code': 70, 'message': message},
        }
    }).encode('utf-8')
    return urllib.error.HTTPError(
        'http://127.0.0.1/rest/test.view',
        500,
        'Server Error',
        {},
        io.BytesIO(body),
    )


async def expect_value_error(coro, label):
    try:
        await coro
    except ValueError:
        return
    raise AssertionError(f'Expected ValueError for {label}')


async def check():
    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    base_url = f'http://127.0.0.1:{port}'
    try:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            module.decky.DECKY_PLUGIN_SETTINGS_DIR = str(root)
            plugin = module.Plugin()
            plugin._debug_log_file = root / 'debug.log'
            password = server_state['password']

            # Base URL normalization and insecure HTTP policy.
            info = module.normalize_navidrome_base_url('music.example.com/')
            assert info['url'] == 'https://music.example.com'
            assert info['insecure_http'] is False and info['http_warning'] == ''
            info = module.normalize_navidrome_base_url('https://host.example/music/')
            assert info['url'] == 'https://host.example/music'
            for bad in (
                'https://user:pass@host.example',
                'https://host.example?x=1',
                'https://host.example#frag',
                'ftp://host.example',
                'https://host.example:99999',
                'https://host.example/a/../b',
                'http://music.example.com',
            ):
                try:
                    module.normalize_navidrome_base_url(bad)
                except ValueError:
                    pass
                else:
                    raise AssertionError(f'Accepted unsafe URL: {bad}')
            remote = module.normalize_navidrome_base_url(
                'http://music.example.com', allow_insecure_http=True
            )
            assert remote['insecure_http'] is True and remote['http_warning']
            for local in (
                'http://localhost:4533', 'http://127.0.0.1:4533',
                'http://192.168.1.25:4533', 'http://192.168.1.25',
                'http://music.local', 'http://[::1]:4533',
            ):
                local_info = module.normalize_navidrome_base_url(local)
                assert local_info['insecure_http'] is True
                assert local_info['http_warning']

            # Unconfigured status and configure/status/clear storage.
            status = await plugin.get_navidrome_status()
            assert status['configured'] is False and status['connected'] is False
            config_status = await plugin.configure_navidrome(
                base_url + '/', 'alice', password
            )
            assert config_status['configured'] is True
            assert config_status['url'] == base_url
            assert config_status['username'] == 'alice'
            assert config_status['insecure_http'] is True
            assert config_status['http_warning']
            assert config_status['connected'] is False
            status = await plugin.get_navidrome_status()
            serialized = json.dumps(status)
            assert password not in serialized
            assert 'password' not in status
            settings_file = plugin._navidrome_settings_file
            assert settings_file.is_file()
            assert stat.S_IMODE(settings_file.stat().st_mode) == 0o600
            saved = json.loads(settings_file.read_text())
            assert saved['url'] == base_url and saved['username'] == 'alice'
            assert saved['password'] == password and saved['allow_insecure_http'] is False
            await expect_value_error(
                plugin.configure_navidrome(base_url, '', password), 'missing username'
            )
            await expect_value_error(
                plugin.configure_navidrome(base_url, 'alice', ''), 'missing password'
            )
            await expect_value_error(
                plugin.configure_navidrome('http://music.example.com', 'alice', password),
                'remote http without flag',
            )
            cleared = await plugin.clear_navidrome_settings()
            assert cleared['configured'] is False
            assert not settings_file.exists()
            await plugin.configure_navidrome(base_url, 'alice', password)

            # Connection test and auth failure redaction.
            tested = await plugin.test_navidrome_connection()
            assert tested['ok'] is True and tested['configured'] is True
            assert tested['server_version'] == '1.16.1'
            assert tested['server_type'] == 'navidrome'
            assert password not in json.dumps(tested)
            assert (await plugin.get_navidrome_status())['connected'] is True
            await plugin.configure_navidrome(base_url, 'alice', 'wrong-password')
            try:
                await plugin.test_navidrome_connection()
            except RuntimeError as error:
                message = str(error)
                assert 'authentication failed' in message.lower()
                assert 'wrong-password' not in message
                assert 't=' not in message and 's=' not in message
            else:
                raise AssertionError('Wrong password unexpectedly connected')
            assert (await plugin.get_navidrome_status())['connected'] is False
            await plugin.configure_navidrome(base_url, 'alice', password)

            # Search parsing, auth params, errors, malformed JSON, redirects.
            server_state['search_requests'].clear()
            response = await plugin.search_navidrome('hero', 2, 5)
            assert response['limit'] == 2 and response['offset'] == 5
            assert response['has_more'] is True and len(response['results']) == 2
            first = response['results'][0]
            assert first['id'] == 'song-1' and first['title'] == 'Hero Theme'
            assert first['artist'] == 'Band One' and first['album'] == 'Album One'
            assert first['duration'] == 123 and first['suffix'] == 'mp3'
            assert response['results'][1]['id'] == 'song-2'
            assert password not in json.dumps(response)
            request = server_state['search_requests'][-1]
            assert request['query'] == 'hero'
            assert request['songCount'] == '2' and request['songOffset'] == '5'
            assert request['u'] == 'alice' and request['v'] == '1.16.1'
            assert request['c'] == 'ThemeDeck' and request['f'] == 'json'
            expected = hashlib.md5((password + request['s']).encode()).hexdigest()
            assert request['t'] == expected
            await plugin.search_navidrome('hero', 1, 0)
            assert server_state['search_requests'][-1]['s'] != request['s']
            await expect_value_error(plugin.search_navidrome('   '), 'empty search')
            for query, substring in (
                ('malformed', 'invalid json'),
                ('failure', 'code 70'),
                ('redirect', 'redirect'),
            ):
                try:
                    await plugin.search_navidrome(query)
                except RuntimeError as error:
                    assert substring in str(error).lower()
                    assert password not in str(error)
                else:
                    raise AssertionError(f'Search should fail: {query}')
            await plugin.configure_navidrome(base_url, 'alice', password)

            # Redaction regressions: short, whitespace, encoded, raw token/salt forms.
            for short_password in ('a', 'ab', 'abc'):
                short_config = {'password': short_password, 'username': 'alice', 'url': base_url}
                cleaned = module.Plugin._sanitize_navidrome_message(
                    f'server says {short_password}', short_config
                )
                assert_secret_absent(cleaned, short_password, f'short password {short_password}')
                assert '[redacted]' in cleaned
                error_message = module.Plugin._navidrome_safe_error(
                    make_http_error(f'server bad password {short_password}'),
                    short_config,
                )
                assert_secret_absent(
                    error_message, short_password, f'HTTP short password {short_password}'
                )
            whitespace_passwords = ('ab  cd', 'line1\nline2')
            for whitespace_password in whitespace_passwords:
                ws_config = {'password': whitespace_password, 'username': 'alice', 'url': base_url}
                parts = [part for part in whitespace_password.split() if part]
                echoes = [
                    f'server bad password {whitespace_password}',
                    f'server bad password {" ".join(parts)}',
                    f'server bad password {"  ".join(parts)}',
                    f'server got {quote(whitespace_password, safe="")}',
                    f'server got {quote_plus(whitespace_password)}',
                ]
                for echo in echoes:
                    cleaned = module.Plugin._sanitize_navidrome_message(echo, ws_config)
                    for part in parts:
                        assert part not in cleaned, (
                            f'whitespace password {whitespace_password!r} leaked via {echo!r}'
                        )
                error_message = module.Plugin._navidrome_safe_error(
                    make_http_error(f'server bad password {whitespace_password}'),
                    ws_config,
                )
                for part in parts:
                    assert part not in error_message
            base_config = {'password': 's3cret-pass', 'username': 'alice', 'url': base_url}
            raw_secret_echoes = (
                'invalid token deadbeef salt 1234',
                'token deadbeef salt 1234',
                '?t=deadbeef&s=1234',
                't=deadbeef&s=1234',
                '%3Ft%3Ddeadbeef%26s%3D1234',
                'token: "deadbeef" salt: "1234"',
                '{"t":"deadbeef","s":"1234"}',
                'invalid token zzzz salt qqqq',
            )
            for echo in raw_secret_echoes:
                cleaned = module.Plugin._sanitize_navidrome_message(echo, base_config)
                for secret in ('deadbeef', '1234', 'zzzz', 'qqqq'):
                    if secret in echo:
                        assert secret not in cleaned, f'token/salt leaked via {echo!r}'
                assert '[redacted]' in cleaned
            error_message = module.Plugin._navidrome_safe_error(
                make_http_error('invalid token deadbeef salt 1234'), base_config
            )
            assert 'deadbeef' not in error_message and '1234' not in error_message
            static_error = module.Plugin._sanitize_navidrome_message(
                'This Navidrome server does not support token authentication.', base_config
            )
            assert 'token authentication' in static_error, 'Static auth messaging must stay readable'

            # Actual request token/salt and password echoes never reach callers or logs.
            await plugin.configure_navidrome(base_url, 'alice', password)
            try:
                await plugin.search_navidrome('echo-secrets')
            except RuntimeError as error:
                request = server_state['search_requests'][-1]
                assert request['query'] == 'echo-secrets'
                assert request['t'] not in str(error)
                assert request['s'] not in str(error)
                assert '[redacted]' in str(error)
            else:
                raise AssertionError('echo-secrets search should fail')
            debug_text = plugin._debug_log_file.read_text()
            assert request['t'] not in debug_text
            assert request['s'] not in debug_text
            for special_password in ('a', 'ab', 'abc', 'ab  cd', 'line1\nline2'):
                server_state['password'] = special_password
                before_log = (
                    plugin._debug_log_file.read_text()
                    if plugin._debug_log_file.exists()
                    else ''
                )
                await plugin.configure_navidrome(base_url, 'alice', special_password)
                try:
                    await plugin.search_navidrome('echo-password')
                except RuntimeError as error:
                    assert_secret_absent(
                        str(error), special_password,
                        f'integration password {special_password!r}',
                    )
                else:
                    raise AssertionError('echo-password search should fail')
                debug_text = plugin._debug_log_file.read_text()[len(before_log):]
                assert_secret_absent(
                    debug_text, special_password,
                    f'debug log password {special_password!r}',
                )
            server_state['password'] = password
            await plugin.configure_navidrome(base_url, 'alice', password)

            # Download, cache reuse, playlists/metadata, scopes, cleanup.
            existing = root / 'existing.mp3'
            existing.write_bytes(b'existing audio')
            await plugin.set_track(123, str(existing), existing.name)
            await plugin.set_volume(123, 0.4)
            await plugin.set_start_offset(123, 7)
            await plugin.set_loop(123, False)
            server_state['downloads'] = 0
            first_download = await plugin.download_navidrome_song(123, 'song-1')
            assert server_state['downloads'] == 1
            assert first_download['cached'] is False
            audio_path = Path(first_download['path'])
            assert audio_path.is_file()
            assert audio_path.read_bytes() == b'ID3song-1-audio'
            server_hash = hashlib.sha256(base_url.encode()).hexdigest()[:16]
            assert audio_path.parent.name == server_hash
            assert audio_path.parent.parent.name == 'navidrome'
            assert audio_path.suffix == '.mp3'
            assert not list(audio_path.parent.glob('*.part'))
            assert not list(audio_path.parent.glob('.navidrome-*'))
            track = plugin._tracks['123']
            assert track['volume'] == 0.4 and track['start_offset'] == 7
            assert track['loop'] is False
            assert len(track['additional_tracks']) == 1
            entry = track['additional_tracks'][0]
            assert entry['path'] == str(audio_path)
            assert entry['navidrome_id'] == 'song-1'
            server_state['downloads'] = 0
            reuse = await plugin.download_navidrome_song(123, 'song-1')
            assert reuse['cached'] is True and server_state['downloads'] == 0
            assert reuse['path'] == first_download['path']
            assert len(plugin._tracks['123']['additional_tracks']) == 1
            second_download = await plugin.download_navidrome_song(123, 'song-2')
            assert server_state['downloads'] == 1
            assert second_download['path'] != first_download['path']
            assert len(plugin._tracks['123']['additional_tracks']) == 2

            for app_id, key, scope in (
                (-1, '__global__', 'global'), (-2, '__store__', 'store'),
            ):
                if app_id == -1:
                    await plugin.set_global_track(str(existing), existing.name)
                    await plugin.set_global_volume(0.5)
                    await plugin.set_global_start_offset(3)
                    await plugin.set_global_loop(False)
                else:
                    await plugin.set_store_track(str(existing), existing.name)
                    await plugin.set_store_volume(0.5)
                    await plugin.set_store_start_offset(3)
                    await plugin.set_store_loop(False)
                result = await plugin.download_navidrome_song(app_id, 'song-1')
                root_track = plugin._tracks[key]
                assert root_track['scope'] == scope
                assert root_track['volume'] == 0.5
                assert root_track['start_offset'] == 3
                assert root_track['loop'] is False
                assigned = [
                    item for item in [root_track, *root_track.get('additional_tracks', [])]
                    if item['path'] == result['path']
                ]
                assert len(assigned) == 1
                assert assigned[0]['navidrome_id'] == 'song-1'
                assert str(app_id) not in plugin._tracks

            for bad_app in (0, -3):
                await expect_value_error(
                    plugin.download_navidrome_song(bad_app, 'song-1'),
                    f'invalid app {bad_app}',
                )
            for bad_song in ('', '   ', 'bad\nid'):
                await expect_value_error(
                    plugin.download_navidrome_song(123, bad_song),
                    f'invalid song {bad_song!r}',
                )
            traversal = await plugin.download_navidrome_song(999, '../../evil/../track')
            traversal_path = Path(traversal['path'])
            navidrome_dir = (plugin._downloads_dir / 'navidrome').resolve()
            assert traversal_path.resolve().is_relative_to(navidrome_dir)
            assert '..' not in traversal_path.parts
            assert traversal_path.is_file()

            try:
                await plugin.download_navidrome_song(555, 'html')
            except RuntimeError as error:
                assert 'non-audio' in str(error).lower() or 'unsupported' in str(error).lower()
            else:
                raise AssertionError('HTML download should be rejected')
            old_max = module.NAVIDROME_MAX_DOWNLOAD_BYTES
            module.NAVIDROME_MAX_DOWNLOAD_BYTES = 64
            try:
                try:
                    await plugin.download_navidrome_song(556, 'oversize')
                except RuntimeError as error:
                    assert 'too large' in str(error).lower()
                else:
                    raise AssertionError('Oversized download should be rejected')
            finally:
                module.NAVIDROME_MAX_DOWNLOAD_BYTES = old_max
            server_dir = plugin._downloads_dir / 'navidrome' / server_hash
            assert not any('.part' in item.name for item in server_dir.iterdir())
            assert not any(item.name.startswith('oversize-') for item in server_dir.iterdir())
            try:
                await plugin.download_navidrome_song(557, 'fail')
            except RuntimeError as error:
                assert 'HTTP 500' in str(error)
                assert password not in str(error)
            else:
                raise AssertionError('HTTP 500 download should fail')

            # Storage lock is held during download and blocks backup.
            entered = threading.Event()
            release = threading.Event()
            original_fetch = plugin._fetch_navidrome_song

            def fake_fetch(config, song_id, target_dir, stem, secrets_sink=None):
                target_dir.mkdir(parents=True, exist_ok=True)
                path = target_dir / f'{stem}.mp3'
                path.write_bytes(b'lock-audio')
                entered.set()
                if not release.wait(3):
                    raise RuntimeError('test timeout')
                return path.resolve()

            plugin._fetch_navidrome_song = fake_fetch
            try:
                task = asyncio.create_task(
                    plugin.download_navidrome_song(600, 'lock-song')
                )
                assert await asyncio.to_thread(entered.wait, 2)
                assert plugin._storage_lock.locked()
                try:
                    await plugin.backup_songs()
                except RuntimeError as error:
                    assert 'in progress' in str(error).lower()
                else:
                    raise AssertionError('Backup must be blocked by storage lock')
                release.set()
                locked_result = await task
                assert Path(locked_result['path']).read_bytes() == b'lock-audio'
                assert not plugin._storage_lock.locked()
            finally:
                release.set()
                plugin._fetch_navidrome_song = original_fetch

            # Secrets stay out of diagnostics and debug logs.
            await plugin.configure_navidrome(base_url, 'alice', password)
            await plugin.test_navidrome_connection()
            report = await plugin.get_error_log({'test': 'navidrome'})
            assert 'Navidrome configured: True' in report['content']
            assert password not in report['content']
            assert '"password":' not in report['content']
            log_text = plugin._debug_log_file.read_text() if plugin._debug_log_file.exists() else ''
            assert password not in log_text
            assert 'token=' not in log_text.lower()

            # Clearing settings during an in-flight request must not mark connected.
            entered_clear = threading.Event()
            release_clear = threading.Event()
            original_request = plugin._navidrome_request_json

            def slow_request(config, endpoint, params=None, timeout=20, secrets_sink=None):
                entered_clear.set()
                if not release_clear.wait(3):
                    raise RuntimeError('test timeout')
                return {'status': 'ok', 'version': '1.16.1', 'type': 'navidrome'}

            plugin._navidrome_request_json = slow_request
            try:
                await plugin.configure_navidrome(base_url, 'alice', password)
                task = asyncio.create_task(plugin.test_navidrome_connection())
                assert await asyncio.to_thread(entered_clear.wait, 2)
                await plugin.clear_navidrome_settings()
                release_clear.set()
                try:
                    await task
                except RuntimeError as error:
                    assert 'settings changed' in str(error).lower()
                else:
                    raise AssertionError('Stale connection test should be rejected')
                status_after_clear = await plugin.get_navidrome_status()
                assert status_after_clear['configured'] is False
                assert status_after_clear['connected'] is False
            finally:
                release_clear.set()
                plugin._navidrome_request_json = original_request
                await plugin.configure_navidrome(base_url, 'alice', password)

            # Invalid stored settings are ignored without logging secrets.
            settings_file.write_text(json.dumps({
                'url': 'http://music.example.com',
                'username': 'alice',
                'password': 'load-secret-password',
            }))
            plugin._load_navidrome_settings()
            assert plugin._navidrome_config is None
            log_text = plugin._debug_log_file.read_text()
            assert 'load-secret-password' not in log_text

        opener_source = inspect.getsource(module.Plugin._navidrome_opener)
        assert 'CERT_NONE' not in opener_source
        assert '_create_unverified_context' not in opener_source
        assert 'check_hostname = False' not in opener_source
        assert 'build_opener' in opener_source
        print(
            'Navidrome URL policy, config storage, token auth, search, download, '
            'cache, assignment, redaction, and cleanup checks passed'
        )
    finally:
        server.shutdown()
        server.server_close()


asyncio.run(check())
