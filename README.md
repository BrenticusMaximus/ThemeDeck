# ThemeDeck

ThemeDeck is a Decky Loader plugin that gives each game in your Steam library its own soundtrack. Play a playlist when you open a game page, hear a theme as you browse game tiles, or give the Steam menus and Store their own background music. Choose local audio files or find songs from the music chooser without leaving Gaming Mode.

![ThemeDeck in Steam Gaming Mode](https://images.steamusercontent.com/ugc/10246844756434218824/5BE3695A090A9AD263F22EE5F73C7CDA3B84CEB0/?imw=5000&imh=5000&ima=fit&impolicy=Letterbox&imcolor=%23000000&letterbox=false)

[Install](#install-on-steam-deck) · [Assign music](#assign-music-to-a-game) · [Playback settings](#choose-when-music-plays) · [Manage your library](#assign-music-across-your-library) · [Backups](#back-up-your-songs) · [Help](#troubleshooting-and-support)

## Install on Steam Deck

1. Have [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader) installed. From [ThemeDeck’s latest release](https://github.com/BrenticusMaximus/ThemeDeck/releases/latest), download the **ThemeDeck ZIP** under **Assets**. Choose the plugin package, not GitHub’s **Source code** archive. Leave it zipped and save it somewhere easy to find, such as **Downloads**.
2. In Gaming Mode, open the **Quick Access** menu (`…`), select the Decky plug icon, and open **Decky Settings → General**. Enable **Developer Mode** to reveal the ZIP installer.
3. In **Decky Settings → Developer**, select **Install Plugin from ZIP File** and choose the downloaded package.
4. Open **ThemeDeck** from the Decky panel to configure playback, or go straight to a game to assign your first song. Local files work without setting up YouTube. To upgrade, install the new release ZIP the same way; existing assignments and settings are preserved.

## Assign music to a game

1. Highlight a game on **Home** or in the **Library** and press **Start/Menu**, or open the gear on its game page. Select **Choose ThemeDeck music...** below **Manage**. The game does not have to be installed.
2. Choose **Browse local files** to assign your own audio, or search YouTube. The search starts with the game’s name; edit it if you want a different soundtrack. Results show the uploader and duration when available, and highlight a result that is already assigned. Results with a known duration over 15 minutes are filtered out.
3. Use **Play Preview** to listen before choosing. **Download** assigns the first song; **Download & Add** appends another without replacing the existing playlist. With a controller, use left/right to move between results, up/down to pick an action, **A** to activate it, and **B** to go back.

### Set up YouTube search, previews, and downloads

Use **Install YouTube support**, **Set up YouTube support**, or **Update YouTube support** in ThemeDeck, depending on what the chooser shows. ThemeDeck checks the downloader (`yt-dlp`) and its JavaScript runtime (Deno), installs missing support, and reports their status. Setup also supports Windows. Previews are cached locally; new downloads use M4A without requiring an MP3 conversion. Existing MP3 assignments still work.

If YouTube asks for sign-in or verification, sign in to YouTube in Firefox on the same device, then enable **Use Firefox cookies for YouTube** in ThemeDeck. This option is off by default and does not modify your global downloader configuration. YouTube can still reject individual videos.

### Use a Navidrome or Subsonic music library

1. In the game, ambient, or Store music chooser, open **Navidrome settings**.
2. Enter your server URL, username, and password, then select **Connect & save**. Use **Test connection** to check the saved login, or **Disconnect & remove credentials** to clear it.
3. Once connected, search for a song, artist, or album. Results show the title, artist, album, and duration. Select **Download** or **Download & Add** to save the song locally and add it to the current playlist without replacing existing songs or playback settings. **Load more results** fetches the next page.

**Setup and security**
- ThemeDeck uses the Subsonic API with token authentication. It defaults to HTTPS and verifies TLS certificates. Unencrypted HTTP is allowed for localhost/LAN servers with a warning, and for other servers only when you explicitly enable **Allow insecure HTTP**.
- Credentials are stored only in ThemeDeck's settings file (`navidrome.json`, mode `600`) on the device. The password is never sent to browser storage, returned in status responses, included in backups, or written to diagnostics and logs. Each request derives a fresh salted token from the saved password.
- Requests are limited to the configured server, with a same-origin redirect policy, timeouts, bounded response sizes, and audio content-type/extension checks. ThemeDeck does not fetch arbitrary URLs.

**Cache and limits**
- Downloaded songs are cached under ThemeDeck's downloads folder in `downloads/navidrome/`. The path is deterministic for the server URL and song ID, so the same song is reused instead of downloaded again, while different IDs and servers do not overwrite each other. Cached downloads appear in **Song storage** and are removed with the usual unused-file cleanup.
- Search supports paging up to 50 songs per request (the UI requests 20 per page). Downloads are capped at 512 MiB per file with a 120-second transfer timeout and 20-second search request timeout.
- This integration is specifically for Navidrome/Subsonic libraries, not a general-purpose web downloader. Live-server behavior can vary by Navidrome/Subsonic version; test with your own server.

## Build and adjust playlists

- **Add, reorder, or remove songs.** Games, global ambient music, and Store music each support playlists with no fixed song limit. Use the arrows beside a song to change its position. Removing an assignment keeps its file.
- **Choose how a playlist plays.** Songs advance in order. Enable **Loop playlist** to start again after the last song, or disable it to play through once. **Start skip** skips the first 0–30 seconds of each song, useful for quiet intros.
- **Balance volume.** Set volume per game, ambient playlist, or Store playlist. At 100%, **Master volume override** respects those individual levels; below 100%, it plays all ThemeDeck music at the selected master level.

## Choose when music plays

| Where you are | What you can control |
| --- | --- |
| **Game page** | Enable **Auto play on game page** to start the assigned playlist when you open that game. A game theme takes priority over ambient music. |
| **Home or Library tiles** | Enable **Play music when hovering over a game** to hear a theme when you highlight a tile with a controller or hover with a mouse. This is off by default and independent of game-page autoplay. A short delay avoids changing songs with every tile as you scroll. Hover detection covers Steam’s own rows, not Deck Shelves rows. |
| **Steam menus** | Enable the **global/ambient track** and assign a playlist for non-game pages and games without their own music. Choose whether interrupted ambient music stops, pauses, or stays muted until you return. |
| **Steam Store** | Enable a separate **store track** to give the Store its own playlist. You can also disable global/ambient music in the Store without disabling it elsewhere. |
| **Launching or running a game** | Choose when ThemeDeck stops: at launch start or launch finish. **Allow music while games/apps run in the background** lets music play when you return to the full Steam menu. It is off by default; returning to gameplay stops the music, and opening a side overlay does not restart it. |
| **Desktop Mode or sleep** | ThemeDeck stays silent in Desktop Mode and releases its audio resources during sleep so playback can resume after wake. |

### Now Playing card and visualizer

The card shows the current song, its playlist position, remaining time, and a visualizer that reacts to the playing audio. Use **Previous**, **Play/Pause**, or **Next** with the controller; the music-settings icon opens the chooser for the playlist you’re hearing.

Use **Show game-page now playing card** to show or hide the overlay. Adjust its anchor, horizontal and vertical offset, and maximum width to fit your screen. **Show Now Playing card for hover music** is a separate setting: turn it off to hear music while browsing tiles without putting a card over the library.

## Assign music across your library

- **Find gaps.** Open **Show games without music** to see which titles still need a theme. ThemeDeck scans the Steam library for installed and uninstalled games and shows progress as it resolves their names.
- **Fill gaps automatically.** In **Auto-assign missing game tracks**, choose all games, installed games only, or uninstalled games only. ThemeDeck uses a YouTube result for each game that lacks an assignment. Existing playlists are skipped. Watch live progress and stop the job at any time. For a specific recording, use that game’s chooser to preview and select it yourself.
- **Organize Deck Shelves.** If you use Deck Shelves, select **ThemeDeck: Games with music**, **ThemeDeck: Games without music**, or **ThemeDeck: Recently assigned music** in the shelf editor. Combine **Has music assigned** or **Has no music assigned** with other filters, or sort by **Most recently assigned music**. Shelves refresh when assignments change. Only per-game assignments count. Older YouTube assignments can use an estimated date from the downloaded file’s creation time; undated assignments follow dated ones.

## Manage song storage

Open **Song storage → Manage songs, backups, and preview cache** from ThemeDeck or the music chooser. See total download and preview usage, view the largest files first, or filter for downloads, previews, and unused files.

| Action | What happens |
| --- | --- |
| **Unassign music** | Removes the playlist entry but keeps the file. Use this to change a soundtrack without losing the song. |
| **Delete from disk** | Shows affected assignments and asks for confirmation. Deleting a ThemeDeck download clears references to it, including in other playlists. These controls do not delete local music outside ThemeDeck’s download and cache folders. |
| **Clear cached previews** | Reclaims preview space. A preview can be downloaded again the next time you play it. |
| **Delete all unused files** | Cleans up unused files while keeping songs that are still assigned. |
| **Clear missing-file assignments** | Removes broken references if files were moved or deleted outside ThemeDeck. |

### Back up your songs

Select **Back up all assigned songs** in Song storage. ThemeDeck saves a timestamped ZIP in `~/Music/ThemeDeck-backups` and shows its full path, size, and file and assignment counts.

- **Included:** assigned local files and downloads from every game, ambient, and Store playlist. A shared file is stored once. `songs.txt` lists games and songs; `tracks.json` records assignments and playback settings; `manifest.json` maps original paths to archived files.
- **Excluded:** unused downloads, cached previews, frontend preferences, and downloader credentials. Missing audio files are reported on screen and listed in the backup.
- **Recovery:** extract the ZIP and reassign the audio files in ThemeDeck. Recovery is manual; the paths in `tracks.json` refer to the original locations.

## Troubleshooting and support

- **A game is silent:** open its chooser and preview an assigned song. Check playlist and master volume, then check the setting for where you expect playback: game-page autoplay, tile hover, and background-app playback are independent.
- **YouTube previews or downloads fail:** check YouTube support status in the chooser and run setup or update if a dependency is missing. For sign-in prompts, see the Firefox option above.
- **Collect diagnostics:** open **Error log & diagnostics** to view, copy, or save the log with build, platform, YouTube support, and hover-selection details. Review it before sharing: it may contain usernames, paths, or search queries.
- [Report an issue on GitHub](https://github.com/BrenticusMaximus/ThemeDeck/issues) · [Get help or suggest a feature on Discord](https://discord.gg/qVsuGK6wm8) · [Release notes and downloads](https://github.com/BrenticusMaximus/ThemeDeck/releases)

<a href='https://ko-fi.com/U6U516PSAI' target='_blank'><img height='36' style='border:0px;height:36px;' src='https://storage.ko-fi.com/cdn/kofi5.png?v=6' border='0' alt='Buy Me a Coffee at ko-fi.com' /></a>
