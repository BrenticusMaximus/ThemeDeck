# ThemeDeck

> [!TIP]
> **v4.5.3 highlight: improved <a href='https://github.com/santojon/Deck-Shelves' target='_blank' rel='noopener noreferrer'>Deck Shelves</a> integration!** **Games without music** now reads Steam's `appStore.allApps`, so it includes the full library and non-Steam shortcuts on current Steam clients. A failed first assignments read is reported so <a href='https://github.com/santojon/Deck-Shelves' target='_blank' rel='noopener noreferrer'>Deck Shelves</a> retries, duplicate `ThemeDeck:` field labels and duplicate filter entries are fixed, and Brazilian Portuguese labels are included. Existing sources, filters, sort options, and IDs are preserved. [See the v4.5.3 release notes](https://github.com/BrenticusMaximus/ThemeDeck/releases/tag/v4.5.3).

ThemeDeck is a Decky Loader plugin that gives each game in your Steam library its own soundtrack. Play a playlist when you open a game page, hear a theme as you browse game tiles, or give the Steam menus and Store their own background music. Choose local audio files or find songs from the music chooser without leaving Gaming Mode.

<p align='center'><a href='https://ko-fi.com/U6U516PSAI' target='_blank' rel='noopener noreferrer'><img height='40' alt='Tip me on Ko-fi!' src='assets/ko-fi-tip-button.png' /></a></p>

<p align='center'><img src='assets/themedeck-hover-now-playing.png' alt='ThemeDeck on Steam Deck showing a compact Now Playing strip on the selected game tile' /></p>

[Install](#install-on-steam-deck) · [Assign music](#assign-music-to-a-game) · [Playback settings](#choose-when-music-plays) · [Manage your library](#assign-music-across-your-library) · [Backups](#back-up-and-restore-your-songs) · [Help](#troubleshooting-and-support)

## Install on Steam Deck

1. Have [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader) installed. From [ThemeDeck’s latest release](https://github.com/BrenticusMaximus/ThemeDeck/releases/latest), download the **ThemeDeck ZIP** under **Assets**. Choose the plugin package, not GitHub’s **Source code** archive. Leave it zipped and save it somewhere easy to find, such as **Downloads**.
2. In Gaming Mode, open the **Quick Access** menu (`…`), select the Decky plug icon, and open **Decky Settings → General**. Enable **Developer Mode** to reveal the ZIP installer.
3. In **Decky Settings → Developer**, select **Install Plugin from ZIP File** and choose the downloaded package.
4. Open **ThemeDeck** from the Decky panel to configure playback, or go straight to a game to assign your first song. Local files work without setting up YouTube. To upgrade, install the new release ZIP the same way; existing assignments and settings are preserved.

## Settings navigation

The opening Decky panel starts with a permanent **ThemeDeck version** panel showing your installed version, build date, and whether a newer version is available. Up to date, it offers **Check for updates**; when a newer version exists, its **Update to vX…** button opens the expanded settings directly on **Updates** to perform the update.

Below that it contains **Master volume**, **Game-page autoplay**, **Hover music**, ambient/Store enable switches and music shortcuts, and **Open Settings…**.

**Open Settings…** opens a full-page, controller-friendly screen:

<p align='center'><img src='assets/themedeck-settings.png' alt='Expanded ThemeDeck settings page on Steam Deck with Playback, Appearance, Volume, Music & library, Backup & restore, and Support & about categories' /></p>

| Category | Controls |
| --- | --- |
| Playback | Autoplay, hover playback, launch stop timing, background music, ambient/Store enable switches, and interruption behavior |
| Appearance | Game-page card and hover strip visibility; card anchor, offsets, and width when the card is enabled |
| Volume | Volume mode, master volume, and game/ambient/Store scope levels |
| Music & library | Ambient/Store playlist shortcuts, downloaded-song cleanup, and bulk auto-assignment |
| Backup & restore | Back up assigned songs and automatically restore a ThemeDeck backup ZIP |
| Updates | ThemeDeck version/build/update check, YouTube support status, yt-dlp update, and Firefox cookies |
| Support & about | Build details, assignment help, and diagnostics |

An available ThemeDeck update appears at the top of both the quick-access panel and the full settings page, with a one-click **Update to vX** button. ThemeDeck downloads the release ZIP from GitHub, verifies its checksum and plugin files, backs up the installed plugin, then hands the validated ZIP to Decky Loader’s installer, which replaces ThemeDeck and reloads it. If the update check cannot reach GitHub, it stays quiet and the current version keeps working.

Single-choice settings use Steam dropdowns instead of text-based radio markers. Choose a bulk-assignment scope and then **Start auto-assign**; **STOP** appears while running. Playlist volume, start skip, looping, and song removal remain in the existing music chooser rather than being repeated in the quick panel. Advanced explanations are available under **More info**. Existing preferences and assignments are retained.

## Assign music to a game

<p align='center'><img src='https://images.steamusercontent.com/ugc/10246844756434218824/5BE3695A090A9AD263F22EE5F73C7CDA3B84CEB0/?imw=5000&imh=5000&ima=fit&impolicy=Letterbox&imcolor=%23000000&letterbox=false' alt='ThemeDeck music search and assignment screen on Steam Deck' /></p>

1. Highlight a game on **Home** or in the **Library** and press **Start/Menu**, or open the gear on its game page. Select **Choose ThemeDeck music...** below **Manage**. The game does not have to be installed.
2. Choose **Browse local files** to assign your own audio, or search YouTube. The search starts with the game’s name; edit it if you want a different soundtrack. Results show the uploader and duration when available, and highlight a result that is already assigned. Results with a known duration over 15 minutes are filtered out. You can also paste a public YouTube, Bandcamp, or other yt-dlp-supported media URL into the direct URL field and choose **Download URL**; local and private-network URLs are rejected.
3. Use **Play Preview** to listen before choosing. **Download** assigns the first song; **Download & Add** appends another without replacing the existing playlist. With a controller, use left/right to move between results, up/down to pick an action, **A** to activate it, and **B** to go back.

In **Local files**, **Reuse downloaded music** lists existing ThemeDeck audio downloads for quick assignment to a game, ambient, or Store playlist without downloading again. Each item shows its storage ID. The local browser remembers the last resolved folder across chooser pages; unavailable folders use the backend's normal fallback. Selecting a download adds it to the playlist and keeps existing songs.

### Set up YouTube search, previews, and downloads

Use **Install YouTube support**, **Set up YouTube support**, or **Update YouTube support** in ThemeDeck, depending on what the chooser shows. ThemeDeck checks the downloader (`yt-dlp`) and its JavaScript runtime (Deno), installs missing support, and reports their status. Setup also supports Windows. Previews are cached locally; YouTube downloads prefer M4A without requiring an MP3 conversion, while other supported media sites use compatible audio formats such as MP3, Ogg, FLAC, WAV, AAC, or M4A. Existing MP3 assignments still work.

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
- **Choose how a playlist plays.** Songs advance in order. Enable **Loop playlist** to start again after the last song, or disable it to play through once. **Start skip** skips the first 0–30 seconds of each song in 0.25-second steps, useful for quiet intros. Bulk automatic assignment skips a game as soon as it has an existing assignment and prevents a manual choice made during a download from being replaced or duplicated; manual **Download & Add** still appends intentionally. The legacy mpg123 backend fallback does not support start skip; browser playback and seek-capable backend players do.
- **Loop part of a song.** Open **Loop points** for any song under **Assigned songs** or Playlist settings, enable **Loop section**, and set **Loop start** and **Loop end** in 0.25-second steps. With **Loop playlist** on, playback starts at the song’s start skip, plays the intro once, and then repeats only the selected section without advancing to the next playlist song; use **Previous** or **Next** to move manually. With **Loop playlist** off, loop points never repeat and the song plays through once. Loop points are stored per song in game, global/ambient, and Store playlists; values must be finite, nonnegative, and under 24 hours with start before end. Invalid or out-of-range intervals are ignored or clamped safely once the song length is known. Loop points use the browser playback path; the experimental backend player does not support them.
- **Balance volume.** Set **Volume** on each game, ambient playlist, or Store playlist, and use the separate **Game music level**, **Ambient music level**, and **Store music level** multipliers in **ThemeDeck volume** (each defaults to 100%, so existing assignments keep their levels). Choose a **Volume mode**:
  - **Master override (legacy, default):** at master 100%, playlist volume is used; below 100%, master replaces playlist volume.
  - **Multiply:** master × scope level × playlist volume.
  - **Playlist priority:** a playlist volume below 100% replaces master; at 100%, master is used.
  Scope level multiplies the result of the selected mode. All ThemeDeck volume levels are capped at 100%; boosting above 100% is not included pending a separate decision. A scope level of 0 always mutes that music. Playlist volume 0 mutes in Multiply and Playlist priority modes; in legacy mode, master below 100% still overrides playlist volume.

## Choose when music plays

| Where you are | What you can control |
| --- | --- |
| **Game page** | Enable **Auto play on game page** to start the assigned playlist when you open that game. A game theme takes priority over ambient music. |
| **Home, Library, or <a href='https://github.com/santojon/Deck-Shelves' target='_blank' rel='noopener noreferrer'>Deck Shelves</a> tiles** | Enable **Play music when hovering over a game** to hear a theme when you highlight a tile with a controller or hover with a mouse. This is off by default and independent of game-page autoplay. A short delay avoids changing songs with every tile as you scroll. Hover music also works on <a href='https://github.com/santojon/Deck-Shelves' target='_blank' rel='noopener noreferrer'>Deck Shelves</a> game tiles when music is assigned. |
| **Steam menus** | Enable the **global/ambient track** and assign a playlist for non-game pages and games without their own music. Choose whether interrupted ambient music stops, pauses, or stays muted until you return. |
| **Steam Store** | Enable a separate **store track** to give the Store its own playlist. You can also disable global/ambient music in the Store without disabling it elsewhere. |
| **Other audio or video in Steam** | **Pause or mute music for other media** is off by default. Choose **Pause music** or **Mute music** to interrupt only global/ambient and Store music while audible video or audio plays in the Steam UI or Store. ThemeDeck’s own audio and paused, muted, silent, or ended media are ignored. Music resumes at its saved position, but stopped, changed, or user-paused tracks are not restarted. ThemeDeck watches Steam documents it can access; cross-origin Store pages or embedded webviews that block access may not be visible to it. |
| **Launching or running a game** | Choose when ThemeDeck stops: at launch start or launch finish. Launch-start detection polls more frequently and stops immediately without a fade, so fast-loading games do not leave music trailing for a second or more. **Allow music while games/apps run in the background** lets music play when you return to the full Steam menu. It is off by default; returning to gameplay stops the music, and opening a side overlay does not restart it. |
| **Desktop Mode or sleep** | ThemeDeck stays silent in Desktop Mode and releases its audio resources during sleep so playback can resume after wake. |

### Now Playing card and visualizer

<p align='center'><img src='assets/themedeck-game-page-now-playing.png' alt='ThemeDeck Now Playing card on the Balatro game page in Steam Big Picture Mode' /></p>

The card shows the current song, its playlist position, remaining time, and a visualizer that reacts to the playing audio. Use **Previous**, **Play/Pause**, or **Next** with the controller; the music-settings icon opens the chooser for the playlist you’re hearing.

Use **Show game-page now playing card** to show or hide the overlay. Adjust its anchor, horizontal and vertical offset, and maximum width to fit your screen. Hover playback uses a compact, blue-outlined two-line Now Playing strip inside the top of the selected game poster, with the song title, playing/paused status, and animated equalizer. It follows the poster while browsing and leaves tile navigation unobstructed; full playback controls remain on the game page. **Show Now Playing card for hover music** is a separate setting: turn it off to hear music while browsing tiles without the strip. Game-page position and width settings do not affect the hover strip.

## Assign music across your library

- **Find gaps.** Open **Show games without music** to see which titles still need a theme. ThemeDeck scans the Steam library for installed and uninstalled games and shows progress as it resolves their names.
- **Fill gaps automatically.** In **Auto-assign missing game tracks**, choose all games, installed games only, or uninstalled games only. ThemeDeck uses a YouTube result for each game that lacks an assignment. Existing playlists are skipped. Watch live progress and stop the job at any time. For a specific recording, use that game’s chooser to preview and select it yourself.
- **Include non-Steam shortcuts.** Turn on **Include non-Steam shortcuts** (on by default) to also auto-assign games added to Steam as shortcuts, such as entries from NonSteamLaunchers, Heroic, or Lutris. Shortcut names are cleaned before searching (for example, tags like “(USA)” or “[GOG]” and trademark symbols are dropped). Leave **Skip launcher and app shortcuts** on (the default) to exclude entries such as Battle.net, EA App, or Ubisoft Connect; turn it off if you want those queued too.
- **Organize <a href='https://github.com/santojon/Deck-Shelves' target='_blank' rel='noopener noreferrer'>Deck Shelves</a>.** If you use <a href='https://github.com/santojon/Deck-Shelves' target='_blank' rel='noopener noreferrer'>Deck Shelves</a>, select **ThemeDeck: Games with music**, **ThemeDeck: Games without music**, or **ThemeDeck: Recently assigned music** in the shelf editor. Combine **Has music assigned** or **Has no music assigned** with other filters, or sort by **Most recently assigned music**. <a href='https://github.com/santojon/Deck-Shelves' target='_blank' rel='noopener noreferrer'>Deck Shelves</a> refresh when assignments change. Only per-game assignments count. Older YouTube assignments can use an estimated date from the downloaded file’s creation time; undated assignments follow dated ones.

## Manage song storage

Open **Open Settings… → Music & library → Manage downloaded songs and preview cache**, or select **Song storage** in the music chooser. See total download and preview usage, view the largest files first, or filter for downloads, previews, and unused files.

| Action | What happens |
| --- | --- |
| **Unassign music** | Removes the playlist entry but keeps the file. Use this to change a soundtrack without losing the song. |
| **Delete from disk** | Shows affected assignments and asks for confirmation. Deleting a ThemeDeck download clears references to it, including in other playlists. These controls do not delete local music outside ThemeDeck’s download and cache folders. |
| **Clear cached previews** | Reclaims preview space. A preview can be downloaded again the next time you play it. |
| **Delete all unused files** | Cleans up unused files while keeping songs that are still assigned. |
| **Clear missing-file assignments** | Removes broken references if files were moved or deleted outside ThemeDeck. |

### Back up and restore your songs

Open **Open Settings… → Backup & restore** and select **Back up all assigned songs**. ThemeDeck saves a timestamped ZIP in `~/Music/ThemeDeck-backups` and shows its full path, size, and file and assignment counts.

- **Included:** assigned local files and downloads from every game, ambient, and Store playlist. A shared file is stored once. `songs.txt` lists games and songs; `tracks.json` records assignments and playback settings; `manifest.json` maps original paths to archived files.
- **Excluded:** unused downloads, cached previews, frontend preferences, and downloader credentials. Missing audio files are reported on screen and listed in the backup.
- **Restore:** In **Backup & restore**, choose a backup from the **Restore from backup** list, select **Restore this backup**, and confirm. ThemeDeck validates the ZIP, copies its audio into ThemeDeck’s managed downloads storage, restores playlist order and playback settings, and replaces the current ThemeDeck assignments with the backup. Shared songs are restored once. Missing audio entries are skipped with a warning, existing audio files are not deleted, and a safety copy of the previous assignments is written to `tracks-before-restore.json` in ThemeDeck’s settings folder.

## Troubleshooting and support

- **A game is silent:** open its chooser and preview an assigned song. Check playlist volume, master and scope levels, and the selected volume mode, then check the setting for where you expect playback: game-page autoplay, tile hover, and background-app playback are independent.
- **YouTube previews or downloads fail:** check YouTube support status in the chooser and run setup or update if a dependency is missing. For sign-in prompts, see the Firefox option above.
- **Collect diagnostics:** open **Error log & diagnostics** to view, copy, or save the log with build, platform, YouTube support, and hover-selection details. Review it before sharing: it may contain usernames, paths, or search queries.
- [Report an issue on GitHub](https://github.com/BrenticusMaximus/ThemeDeck/issues) · [Get help or suggest a feature on Discord](https://discord.gg/qVsuGK6wm8) · [Release notes and downloads](https://github.com/BrenticusMaximus/ThemeDeck/releases)

<p align='center'><a href='https://ko-fi.com/U6U516PSAI' target='_blank' rel='noopener noreferrer'><img height='40' alt='Tip me on Ko-fi!' src='assets/ko-fi-tip-button.png' /></a></p>
