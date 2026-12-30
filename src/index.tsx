import {
  PanelSection,
  PanelSectionRow,
  SliderField,
  Spinner,
  TextField,
  ToggleField,
  staticClasses,
  Focusable,
  Router,
  ScrollPanel,
  Navigation,
  useParams,
  afterPatch,
  findInReactTree,
  createReactTreePatcher,
  appDetailsClasses,
  gamepadContextMenuClasses,
  fakeRenderComponent,
  findModuleByExport,
  findModuleDetailsByExport,
  findModuleChild,
  MenuItem,
  Patch,
  findInTree,
  Export,
  beforePatch,
  DialogButton,
  GamepadButton,
} from "@decky/ui";
import {
  callable,
  definePlugin,
  executeInTab,
  routerHook,
  toaster,
} from "@decky/api";
import {
  ReactElement,
  ReactNode,
  CSSProperties,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  FaMusic,
  FaPause,
  FaPlay,
  FaTrash,
  FaStepBackward,
  FaStepForward,
} from "react-icons/fa";
import { startDeckShelvesIntegration, updateShelfAssignments } from "./deck-shelves";
import {
  computeEffectiveVolume,
  getVolumeScopeForAppId,
  parseVolumeMode,
} from "./volume";
import type { VolumeMode, VolumeScope } from "./volume";
import { spectrumHeights, smoothHeights } from "./visualizer";
import { BUILD_ID, BUILD_LABEL } from "./build-info";
import { getErrorMessage } from "./error-message";
import {
  observeExternalMedia,
  type MediaInterruptionMode,
} from "./media-interruption";
import { SongStorage, DeleteAssignedSong } from "./song-storage";
import { readLastMusicDirectory, rememberMusicDirectory } from "./local-browser-preferences";
import { DownloadedMusicPicker } from "./downloaded-music-picker";
import { NavidromeMusic } from "./navidrome";

type BackendTrack = {
  additional_tracks?: BackendTrack[];
  assigned_at?: number;
  app_id?: number;
  path: string;
  filename?: string;
  volume?: number;
  start_offset?: number;
  loop?: boolean;
  loop_start?: number;
  loop_end?: number;
  youtube_id?: string;
  navidrome_id?: string;
};

type RawTrackMap = Record<string, BackendTrack>;

type GameTrack = {
  additionalTracks?: GameTrack[];
  appId: number;
  path: string;
  filename: string;
  volume: number;
  startOffset: number;
  loop: boolean;
  loopStart?: number;
  loopEnd?: number;
  youtubeId?: string;
  navidromeId?: string;
  resumeTime?: number;
};

type TrackMap = Record<number, GameTrack>;
type AudioPayload = {
  data: string;
  mime?: string;
  mtime?: number;
};

type PlaybackReason = "auto" | "manual";

type PlaybackState = {
  path?: string;
  paused?: boolean;
  appId: number | null;
  reason: PlaybackReason;
  status: "playing" | "stopped";
};

type GameOption = {
  appid: number;
  name: string;
};

type BulkAssignMode = "all" | "installed" | "uninstalled";
type YouTubeResultAction = "preview" | "download";

type DirectoryListing = {
  path: string;
  parent?: string;
  dirs: string[];
  files: string[];
};

type LocalFileRoots = {
  home: string;
  separator?: string;
  shortcuts: Array<{label: string; path: string}>;
};

type ErrorLogResponse = {
  content: string;
  path: string;
  exists: boolean;
  bytes: number;
  lines: number;
  generated_at: string;
  exported_path?: string;
};

type YouTubeSearchResult = {
  id: string;
  title: string;
  uploader?: string;
  duration?: number | null;
  webpage_url: string;
};

type YouTubeSearchResponse = {
  results: YouTubeSearchResult[];
};

type YouTubeDownloadResponse = {
  tracks: RawTrackMap;
  path: string;
  filename: string;
};

type SteamLibraryGamesResponse = {
  games?: GameOption[];
  installed_app_ids?: number[];
};

type NonSteamShortcut = GameOption & {
  search_name: string;
  launcher: boolean;
};

type NonSteamShortcutsResponse = {
  shortcuts?: NonSteamShortcut[];
};

type YouTubePreviewResponse = {
  stream_url?: string;
  data?: string;
  mime?: string;
  mtime?: number;
  path?: string;
};

type GlobalTrack = {
  additionalTracks?: GlobalTrack[];
  path: string;
  filename: string;
  volume: number;
  startOffset: number;
  loop: boolean;
  loopStart?: number;
  loopEnd?: number;
  navidromeId?: string;
};
type StoreTrack = GlobalTrack;
type AmbientInterruptionMode = "stop" | "pause" | "mute";
type LaunchStopMode = "launch_start" | "game_started";
type NowPlayingCardAnchor =
  | "top_left"
  | "top_right"
  | "bottom_left"
  | "bottom_right";
type NowPlayingCardSettings = {
  enabled: boolean;
  anchor: NowPlayingCardAnchor;
  offsetX: number;
  offsetY: number;
  width: number;
};

type YtDlpStatus = {
  installed: boolean;
  path?: string;
  source?: string;
  version?: string;
  ready?: boolean;
  deno_installed?: boolean;
  deno_path?: string;
  deno_version?: string;
  cookies_browser?: string;
  firefox_cookies_enabled?: boolean;
};

type BulkAssignStatus = {
  running: boolean;
  stopRequested: boolean;
  total: number;
  completed: number;
  assigned: number;
  skipped: number;
  failed: number;
  currentGame: string;
  message: string;
};

const GAME_DETAIL_ROUTES = [
  "/library/app/:appid",
  "/library/details/:appid",
  "/library/:collection/app/:appid",
];

const DETAIL_PATTERNS = GAME_DETAIL_ROUTES.map((route) => {
  const pattern = route
    .replace(/\//g, "\\/")
    .replace(":collection", "[^\\/]+")
    .replace(":appid", "(\\d+)");
  return new RegExp(`^${pattern}`);
});

const focusFirstInteractiveElement = (
  root: HTMLDivElement | null,
  selector = "button, input, textarea, select, [role='button'], [role='radio'], [tabindex]:not([tabindex='-1'])"
) => {
  if (!root) return;
  const element = root.querySelector<HTMLElement>(selector);
  element?.focus();
};

const scrollFocusedElementIntoView = (target: unknown) => {
  const element = target instanceof HTMLElement ? target : null;
  element?.scrollIntoView({
    block: "nearest",
    inline: "nearest",
    behavior: "smooth",
  });
};

const findNearestScrollableParent = (element: HTMLElement): HTMLElement | null => {
  let parent = element.parentElement;
  while (parent) {
    const style = window.getComputedStyle(parent);
    const canScrollY = /(auto|scroll|overlay)/.test(style.overflowY);
    if (canScrollY && parent.scrollHeight > parent.clientHeight + 8) {
      return parent;
    }
    parent = parent.parentElement;
  }
  parent = element.parentElement;
  while (parent) {
    if (parent.scrollHeight > parent.clientHeight + 8) {
      return parent;
    }
    parent = parent.parentElement;
  }
  return null;
};

const scrollYouTubeResultIntoView = (target: unknown) => {
  const element = target instanceof HTMLElement ? target : null;
  const resultCard =
    element?.closest<HTMLElement>("[data-themedeck-youtube-result-card='true']") ??
    element;
  if (!resultCard) return;
  const placeResult = () => {
    const scroller = findNearestScrollableParent(resultCard);
    if (!scroller) {
      resultCard.scrollIntoView({
        block: "center",
        inline: "nearest",
        behavior: "auto",
      });
      return;
    }
    const scrollerRect = scroller.getBoundingClientRect();
    const cardRect = resultCard.getBoundingClientRect();
    const desiredTop = Math.min(
      Math.max(360, scroller.clientHeight * 0.62),
      Math.max(220, scroller.clientHeight - 80)
    );
    scroller.scrollTop += cardRect.top - scrollerRect.top - desiredTop;
  };
  placeResult();
  window.requestAnimationFrame(placeResult);
  window.setTimeout(placeResult, 120);
  window.setTimeout(placeResult, 260);
};

type ControllerButtonProps = {
  children: ReactNode;
  onClick?: (event?: unknown) => void;
  disabled?: boolean;
  style?: CSSProperties;
  className?: string;
  buttonRef?: (element: HTMLElement | null) => void;
  onCancel?: () => void;
  onGamepadFocus?: (event: any) => void;
  onButtonDown?: (event: any) => void;
  onGamepadDirection?: (event: any) => void;
  [key: string]: any;
};

const ControllerDialogButton = DialogButton as any;

const ControllerButton = ({
  children,
  onClick,
  disabled,
  style,
  className,
  buttonRef,
  onCancel,
  onGamepadFocus,
  onButtonDown,
  onGamepadDirection,
  ...buttonProps
}: ControllerButtonProps) => (
  <ControllerDialogButton
    {...buttonProps}
    className={className}
    ref={buttonRef}
    disabled={disabled}
    focusable={!disabled}
    onClick={(event: unknown) => onClick?.(event)}
    onCancelButton={() => onCancel?.()}
    onButtonDown={onButtonDown}
    onGamepadDirection={onGamepadDirection}
    onGamepadFocus={(event: any) => {
      if (onGamepadFocus) {
        onGamepadFocus(event);
        return;
      }
      scrollFocusedElementIntoView(event?.target);
    }}
    style={style}
  >
    {children}
  </ControllerDialogButton>
);

const movePlaylistTrack = callable<[key: string, path: string, direction: number], RawTrackMap>("move_playlist_track");
const removePlaylistTrack = callable<[key: string, path: string], RawTrackMap>("remove_playlist_track");
const fetchTracks = callable<[], RawTrackMap>("get_tracks");
const fetchGlobalTrack = callable<[], BackendTrack | null>("get_global_track");
const fetchStoreTrack = callable<[], BackendTrack | null>("get_store_track");
const resolveStoreAppNames = callable<
  [appIds: number[]],
  Record<string, string>
>("resolve_store_app_names");
const assignTrack = callable<
  [appId: number, path: string, filename: string],
  RawTrackMap
>("set_track");
const assignGlobalTrack = callable<[path: string, filename: string], BackendTrack>(
  "set_global_track"
);
const assignStoreTrack = callable<[path: string, filename: string], BackendTrack>(
  "set_store_track"
);
const deleteTrack = callable<[appId: number], RawTrackMap>("remove_track");
const deleteGlobalTrack = callable<[], RawTrackMap>("remove_global_track");
const deleteStoreTrack = callable<[], RawTrackMap>("remove_store_track");
const updateTrackVolume = callable<[appId: number, volume: number], RawTrackMap>(
  "set_volume"
);
const updateGlobalVolume = callable<[volume: number], BackendTrack>(
  "set_global_volume"
);
const updateStoreVolume = callable<[volume: number], BackendTrack>(
  "set_store_volume"
);
const updateTrackStartOffset = callable<
  [appId: number, startOffset: number],
  RawTrackMap
>("set_start_offset");
const updateTrackLoop = callable<[appId: number, loop: boolean], RawTrackMap>(
  "set_loop"
);
const updateLoopPoints = callable<
  [
    key: string,
    path: string | null,
    loopStart: number | null,
    loopEnd: number | null
  ],
  RawTrackMap
>("set_loop_points");
const updateGlobalStartOffset = callable<[startOffset: number], BackendTrack>(
  "set_global_start_offset"
);
const updateGlobalLoop = callable<[loop: boolean], BackendTrack>(
  "set_global_loop"
);
const updateStoreStartOffset = callable<[startOffset: number], BackendTrack>(
  "set_store_start_offset"
);
const updateStoreLoop = callable<[loop: boolean], BackendTrack>(
  "set_store_loop"
);
const listDirectory = callable<[path?: string], DirectoryListing>("list_directory");
const loadTrackAudio = callable<[path: string], AudioPayload>("load_track_audio");
const searchYouTube = callable<
  [query: string, limit?: number],
  YouTubeSearchResponse
>("search_youtube");
const downloadYouTubeAudio = callable<
  [appId: number, videoUrl: string, skipIfExisting?: boolean],
  YouTubeDownloadResponse
>("download_youtube_audio");
const getYouTubePreviewStream = callable<
  [videoUrl: string],
  YouTubePreviewResponse
>("get_youtube_preview_stream");
const getYtDlpStatus = callable<[], YtDlpStatus>("get_yt_dlp_status");
const updateYtDlp = callable<[], YtDlpStatus>("update_yt_dlp");
const setYouTubeFirefoxCookies = callable<
  [enabled: boolean],
  YtDlpStatus
>("set_youtube_firefox_cookies");
const playTrackBackend = callable<
  [path: string, volume?: number, loop?: boolean, startOffset?: number],
  { ok: boolean; pid?: number; player?: string }
>("play_track_backend");
const stopBackendPlayback = callable<[], { ok: boolean; stopped?: boolean }>(
  "stop_backend_playback"
);
const logClientEvent = callable<
  [level: string, message: string, payload?: Record<string, unknown>],
  boolean
>("log_client_event");
const getSteamLibraryGames = callable<[], SteamLibraryGamesResponse>(
  "get_steam_library_games"
);
const getLocalFileRoots = callable<[], LocalFileRoots>(
  "get_local_file_roots"
);
const getErrorLog = callable<[meta?: Record<string, unknown>], ErrorLogResponse>(
  "get_error_log"
);
const exportErrorLog = callable<[meta?: Record<string, unknown>], ErrorLogResponse>(
  "export_error_log"
);
const getNonSteamShortcuts = callable<[], NonSteamShortcutsResponse>(
  "get_non_steam_shortcuts"
);

const TRACKS_UPDATED_EVENT = "themedeck:tracks-updated";
const AUDIO_EXTENSIONS = ["mp3", "aac", "flac", "ogg", "wav", "m4a"];
const HOVER_PLAY_STORAGE_KEY = "themedeck:hoverPlay";
const HOVER_PLAY_EVENT = "themedeck:hover-play-changed";
const HOVER_CARD_STORAGE_KEY = "themedeck:hoverShowNowPlaying";
const HOVER_CARD_EVENT = "themedeck:hover-card-changed";
const AUTO_PLAY_STORAGE_KEY = "themedeck:autoPlay";
const AUTO_PLAY_EVENT = "themedeck:auto-play-changed";
const GLOBAL_AMBIENT_ENABLED_STORAGE_KEY = "themedeck:globalAmbientEnabled";
const GLOBAL_AMBIENT_ENABLED_EVENT = "themedeck:global-ambient-enabled-changed";
const STORE_TRACK_ENABLED_STORAGE_KEY = "themedeck:storeTrackEnabled";
const STORE_TRACK_ENABLED_EVENT = "themedeck:store-track-enabled-changed";
const AMBIENT_DISABLE_STORE_STORAGE_KEY = "themedeck:ambientDisableStore";
const AMBIENT_DISABLE_STORE_EVENT = "themedeck:ambient-disable-store-changed";
const AMBIENT_INTERRUPTION_MODE_STORAGE_KEY =
  "themedeck:ambientInterruptionMode";
const AMBIENT_INTERRUPTION_MODE_EVENT =
  "themedeck:ambient-interruption-mode-changed";
const MEDIA_INTERRUPTION_MODE_STORAGE_KEY = "themedeck:mediaInterruptionMode";
const MEDIA_INTERRUPTION_MODE_EVENT =
  "themedeck:media-interruption-mode-changed";
const LAUNCH_STOP_MODE_STORAGE_KEY = "themedeck:launchStopMode";
const LAUNCH_STOP_MODE_EVENT = "themedeck:launch-stop-mode-changed";
const BACKGROUND_MUSIC_STORAGE_KEY = "themedeck:allowBackgroundMusic";
const BACKGROUND_MUSIC_EVENT = "themedeck:background-music-changed";
const NOW_PLAYING_CARD_ENABLED_STORAGE_KEY = "themedeck:nowPlayingCardEnabled";
const NOW_PLAYING_CARD_ENABLED_EVENT = "themedeck:now-playing-card-enabled-changed";
const NOW_PLAYING_CARD_ANCHOR_STORAGE_KEY = "themedeck:nowPlayingCardAnchor";
const NOW_PLAYING_CARD_ANCHOR_EVENT = "themedeck:now-playing-card-anchor-changed";
const NOW_PLAYING_CARD_OFFSET_X_STORAGE_KEY = "themedeck:nowPlayingCardOffsetX";
const NOW_PLAYING_CARD_OFFSET_X_EVENT = "themedeck:now-playing-card-offsetx-changed";
const NOW_PLAYING_CARD_OFFSET_Y_STORAGE_KEY = "themedeck:nowPlayingCardOffsetY";
const NOW_PLAYING_CARD_OFFSET_Y_EVENT = "themedeck:now-playing-card-offsety-changed";
const NOW_PLAYING_CARD_WIDTH_STORAGE_KEY = "themedeck:nowPlayingCardWidth";
const NOW_PLAYING_CARD_WIDTH_EVENT = "themedeck:now-playing-card-width-changed";
const MASTER_VOLUME_STORAGE_KEY = "themedeck:masterVolume";
const MASTER_VOLUME_EVENT = "themedeck:master-volume-changed";
const VOLUME_MODE_STORAGE_KEY = "themedeck:volumeMode";
const VOLUME_MODE_EVENT = "themedeck:volume-mode-changed";
const VOLUME_SCOPE_STORAGE_KEYS: Record<VolumeScope, string> = {
  game: "themedeck:gameVolume",
  ambient: "themedeck:ambientVolume",
  store: "themedeck:storeVolume",
};
const VOLUME_SCOPE_EVENTS: Record<VolumeScope, string> = {
  game: "themedeck:game-volume-changed",
  ambient: "themedeck:ambient-volume-changed",
  store: "themedeck:store-volume-changed",
};
const INCLUDE_NON_STEAM_STORAGE_KEY = "themedeck:bulkIncludeNonSteam";
const INCLUDE_NON_STEAM_EVENT = "themedeck:bulk-include-non-steam-changed";
const SKIP_LAUNCHER_SHORTCUTS_STORAGE_KEY = "themedeck:bulkSkipLauncherShortcuts";
const SKIP_LAUNCHER_SHORTCUTS_EVENT = "themedeck:bulk-skip-launcher-shortcuts-changed";
// Non-Steam shortcut app IDs always have the high bit set; Steam app IDs never do.
const NON_STEAM_APP_ID_MIN = 0x80000000;
const isNonSteamAppId = (appId: number): boolean => appId >= NON_STEAM_APP_ID_MIN;
const filterNonSteamShortcuts = (
  shortcuts: NonSteamShortcut[],
  includeNonSteam: boolean,
  skipLauncherShortcuts: boolean
): NonSteamShortcut[] =>
  includeNonSteam
    ? shortcuts.filter(
        (shortcut) => !(skipLauncherShortcuts && shortcut.launcher)
      )
    : [];
const buildNonSteamSearchNames = (
  shortcuts: NonSteamShortcut[]
): Map<number, string> => {
  const names = new Map<number, string>();
  for (const shortcut of shortcuts) {
    names.set(shortcut.appid, shortcut.search_name || shortcut.name);
  }
  return names;
};
const GLOBAL_AMBIENT_APP_ID = -1;
const STORE_TRACK_APP_ID = -2;
const UI_MODE_GAMEPAD = 4;
const UI_MODE_DESKTOP = 7;
const UI_MODE_POLL_MS = 2000;
const UI_MODE_CACHE_MS = 1000;
const RUNNING_APP_POLL_MS = 500;
const LAUNCH_FINISH_FALLBACK_MS = 8000;
// Decky's @decky/api executeInTab accepts a tab name but has no API to list
// live CEF targets. Legacy names such as SP/Steam/MainMenu/Library no longer
// exist on current Steam clients; probing them hangs until timeout and makes
// Decky log a ValueError serialization error. SharedJSContext is the stable
// target shared by Big Picture and desktop Steam.
const SP_TAB_CANDIDATES = ["SharedJSContext"] as const;
const STORE_TAB_PROBE_TIMEOUT_MS = 1000;
const LIBRARY_EXCLUDED_APP_IDS = new Set<number>([
  7, // Steam client
  760, // Steam screenshots/uploader component
  12210, // Steam Linux runtime/tool entries
  12211,
  12212,
  12213,
  12218,
  228980, // Steamworks Common Redistributables
]);

type AudioCacheEntry = {
  objectUrl: string;
  mtime: number;
};

const focusListeners = new Set<(appId: number | null) => void>();
let focusedAppId: number | null = null;
let locationInterval: number | null = null;
let steamAppRetry: number | null = null;
const steamAppSubscriptions: Array<() => void> = [];
const playbackListeners = new Set<(state: PlaybackState) => void>();
let playbackState: PlaybackState = {
  appId: null,
  reason: "auto",
  status: "stopped",
};
let sharedAudio: HTMLAudioElement | null = null;
let visualizerAudioContext: AudioContext | null = null;
let visualizerAnalyser: AnalyserNode | null = null;
let visualizerSourceNode: MediaElementAudioSourceNode | null = null;
let visualizerSourceAudio: HTMLAudioElement | null = null;
let visualizerStreamSourceNode: MediaStreamAudioSourceNode | null = null;
let visualizerOutputGain: GainNode | null = null;
let visualizerDataArray: Uint8Array | null = null;
let visualizerCapture: MediaStream | null = null;
let visualizerRetryAfterMs = 0;
let visualizerBoundSrc: string | null = null;
const audioCache = new Map<string, AudioCacheEntry>();
let latestTracksForAutoPlay: TrackMap = {};
let latestGlobalTrackForAutoPlay: GlobalTrack | null = null;
let latestStoreTrackForAutoPlay: StoreTrack | null = null;
let activeDetailRouteAppId: number | null = null;
let activeDetailBridgeCount = 0;
let contextMenuActiveAppId: number | null = null;
let autoPlaybackTick: number | null = null;
let autoPlaybackStarted = false;
let stopAutoPlaybackSubscription: (() => void) | null = null;
let autoPlaybackTrackRefreshInFlight = false;
let autoPlaybackRouteInterval: number | null = null;
let autoPlaybackStoreProbeInFlight = false;
let storeContextActive = false;
let systemSuspending = false;
let systemLifecycleGeneration = 0;
const systemLifecycleSubscriptions: Array<() => void> = [];
const systemResumeRecoveryTimeouts = new Set<number>();
let playInvocationCounter = 0;
let playInFlightSignature: string | null = null;
let desktopModeActive = false;
let desktopModeLastCheck = 0;
let desktopModeRefreshInFlight: Promise<boolean> | null = null;
let uiModePollInterval: number | null = null;
let stopUIModeSubscription: (() => void) | null = null;
let runningGameAppId: number | null = null;
let launchActivityAppId: number | null = null;
let lastGameDetailContextSeenAtMs = 0;
let runningAppPollInterval: number | null = null;
let runningAppRetry: number | null = null;
let runningAppRefreshInFlight = false;
const runningAppSubscriptions: Array<() => void> = [];
const launchingAppFirstSeenAtMs = new Map<number, number>();
let launchStopModeRuntime: LaunchStopMode = "launch_start";
let backgroundLaunchHold: {appId: number; path: string} | null = null;
let runningStateInitialized = false;
let menuContextPoll: number | null = null;
const menuContextSubscriptions: Array<() => void> = [];
let lastMenuContextSignature = "";
let globalAmbientResumeSnapshot: {
  path: string;
  seconds: number;
  capturedAtMs: number;
  durationSeconds: number | null;
  mode: AmbientInterruptionMode;
} | null = null;
let ambientInterruptionModeRuntime: AmbientInterruptionMode = "stop";
let mediaInterruptionModeRuntime: MediaInterruptionMode = "off";
let externalMediaAudible = false;
let externalMediaInterruption: {
  mode: "pause" | "mute";
  appId: number;
  path: string;
  seconds: number;
} | null = null;
let stopExternalMediaObserver: (() => void) | null = null;
let masterVolumeRuntime = 1;
let volumeModeRuntime: VolumeMode = "override";
let gameVolumeLevelRuntime = 1;
let ambientVolumeLevelRuntime = 1;
let storeVolumeLevelRuntime = 1;
let stopPlaybackFadeInterval: number | null = null;
let stopPlaybackToken = 0;
const USE_BACKEND_PLAYBACK = false;

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function logClient(
  level: "debug" | "info" | "warning" | "error",
  message: string,
  payload?: Record<string, unknown>
) {
  void logClientEvent(level, message, payload).catch(() => {
    // no-op
  });
}

const copyTextToClipboard = async (text: string): Promise<boolean> => {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_ignored) {
    // Fall through to the legacy copy path.
  }
  try {
    const helper = document.createElement("textarea");
    helper.value = text;
    helper.setAttribute("readonly", "true");
    helper.style.position = "fixed";
    helper.style.top = "0";
    helper.style.left = "-9999px";
    helper.style.opacity = "0";
    document.body.appendChild(helper);
    helper.focus();
    helper.select();
    const copied = document.execCommand("copy");
    document.body.removeChild(helper);
    return copied;
  } catch (_ignored) {
    return false;
  }
};

const readPreference = (key: string, fallback = true): boolean => {
  try {
    const raw = window.localStorage?.getItem(key);
    if (raw === null) {
      return fallback;
    }
    return raw === "true";
  } catch (error) {
    console.error("[ThemeDeck] unable to read preference", { key, error });
    return fallback;
  }
};

const persistPreference = (key: string, event: string, value: boolean) => {
  try {
    window.localStorage?.setItem(key, value ? "true" : "false");
  } catch (error) {
    console.error("[ThemeDeck] unable to store preference", { key, error });
  }
  window.dispatchEvent(new CustomEvent<boolean>(event, { detail: value }));
};

const readBackgroundMusicSetting = (): boolean =>
  readPreference(BACKGROUND_MUSIC_STORAGE_KEY, false);
const persistBackgroundMusicSetting = (value: boolean) =>
  persistPreference(BACKGROUND_MUSIC_STORAGE_KEY, BACKGROUND_MUSIC_EVENT, value);

// A mounted library route can remain behind a game. Require Steam's full main
// window AND its foreground app ID; the quick-access/Steam overlay is not enough.
const readMainMenuContext = () => {
  try {
    const steamUI = (window as any).SteamUIStore;
    const main = steamUI?.GetWindowForRunningAppNavigation?.();
    const path = main?.LocationPathName;
    return {
      visible: steamUI?.MainWindowVisible?.Value === true &&
        main?.IsMainGamepadUIWindow?.() === true &&
        typeof path === "string" && !path.startsWith("/apprunning") &&
        main?.MenuStore?.IsAnySideMenuVisible?.() === false,
      focusedAppId: Number((window as any).FocusedAppWindowStore?.GetFocusedAppID?.()),
      path: typeof path === "string" ? path : "",
    };
  } catch {
    return {visible: false, focusedAppId: NaN, path: ""};
  }
};
const isBackgroundMenuPlaybackAllowed = (): boolean => {
  if (!readBackgroundMusicSetting()) return false;
  const context = readMainMenuContext();
  return runningGameAppId !== null &&
    (launchActivityAppId === null || launchActivityAppId === runningGameAppId) &&
    context.visible && context.focusedAppId === 769 && !backgroundLaunchHold;
};
const shouldBlockRunningPlayback = (): boolean =>
  runningGameAppId !== null && !isBackgroundMenuPlaybackAllowed();

const readHoverPlaySetting = (): boolean => readPreference(HOVER_PLAY_STORAGE_KEY, false);
const persistHoverPlaySetting = (value: boolean) =>
  persistPreference(HOVER_PLAY_STORAGE_KEY, HOVER_PLAY_EVENT, value);
const readHoverCardSetting = (): boolean => readPreference(HOVER_CARD_STORAGE_KEY, true);
const persistHoverCardSetting = (value: boolean) =>
  persistPreference(HOVER_CARD_STORAGE_KEY, HOVER_CARD_EVENT, value);

const readAutoPlaySetting = (): boolean =>
  readPreference(AUTO_PLAY_STORAGE_KEY, true);

const persistAutoPlaySetting = (value: boolean) =>
  persistPreference(AUTO_PLAY_STORAGE_KEY, AUTO_PLAY_EVENT, value);

const readGlobalAmbientEnabledSetting = (): boolean =>
  readPreference(GLOBAL_AMBIENT_ENABLED_STORAGE_KEY, false);

const persistGlobalAmbientEnabledSetting = (value: boolean) =>
  persistPreference(
    GLOBAL_AMBIENT_ENABLED_STORAGE_KEY,
    GLOBAL_AMBIENT_ENABLED_EVENT,
    value
  );

const readStoreTrackEnabledSetting = (): boolean =>
  readPreference(STORE_TRACK_ENABLED_STORAGE_KEY, true);

const persistStoreTrackEnabledSetting = (value: boolean) =>
  persistPreference(
    STORE_TRACK_ENABLED_STORAGE_KEY,
    STORE_TRACK_ENABLED_EVENT,
    value
  );

const readIncludeNonSteamSetting = (): boolean =>
  readPreference(INCLUDE_NON_STEAM_STORAGE_KEY, true);

const persistIncludeNonSteamSetting = (value: boolean) =>
  persistPreference(INCLUDE_NON_STEAM_STORAGE_KEY, INCLUDE_NON_STEAM_EVENT, value);

const readSkipLauncherShortcutsSetting = (): boolean =>
  readPreference(SKIP_LAUNCHER_SHORTCUTS_STORAGE_KEY, true);

const persistSkipLauncherShortcutsSetting = (value: boolean) =>
  persistPreference(
    SKIP_LAUNCHER_SHORTCUTS_STORAGE_KEY,
    SKIP_LAUNCHER_SHORTCUTS_EVENT,
    value
  );

const readAmbientDisableStoreSetting = (): boolean =>
  readPreference(AMBIENT_DISABLE_STORE_STORAGE_KEY, true);

const persistAmbientDisableStoreSetting = (value: boolean) =>
  persistPreference(
    AMBIENT_DISABLE_STORE_STORAGE_KEY,
    AMBIENT_DISABLE_STORE_EVENT,
    value
  );

const parseAmbientInterruptionMode = (
  value: unknown
): AmbientInterruptionMode => {
  if (value === "mute" || value === "pause" || value === "stop") {
    return value;
  }
  return "stop";
};

const parseMediaInterruptionMode = (
  value: unknown
): MediaInterruptionMode => {
  if (value === "mute" || value === "pause") {
    return value;
  }
  return "off";
};

const readMediaInterruptionModeSetting = (): MediaInterruptionMode => {
  try {
    const raw = window.localStorage?.getItem(MEDIA_INTERRUPTION_MODE_STORAGE_KEY);
    const parsed = parseMediaInterruptionMode(raw);
    mediaInterruptionModeRuntime = parsed;
    return parsed;
  } catch (error) {
    console.error("[ThemeDeck] unable to read media interruption mode", error);
    return mediaInterruptionModeRuntime;
  }
};

const persistMediaInterruptionModeSetting = (value: MediaInterruptionMode) => {
  const normalized = parseMediaInterruptionMode(value);
  mediaInterruptionModeRuntime = normalized;
  try {
    window.localStorage?.setItem(
      MEDIA_INTERRUPTION_MODE_STORAGE_KEY,
      normalized
    );
  } catch (error) {
    console.error("[ThemeDeck] unable to store media interruption mode", error);
  }
  window.dispatchEvent(
    new CustomEvent<MediaInterruptionMode>(MEDIA_INTERRUPTION_MODE_EVENT, {
      detail: normalized,
    })
  );
};

const getMediaInterruptionModeRuntime = (): MediaInterruptionMode =>
  mediaInterruptionModeRuntime;

const parseLaunchStopMode = (value: unknown): LaunchStopMode => {
  if (value === "game_started" || value === "launch_start") {
    return value;
  }
  return "launch_start";
};

const readLaunchStopModeSetting = (): LaunchStopMode => {
  try {
    const raw = window.localStorage?.getItem(LAUNCH_STOP_MODE_STORAGE_KEY);
    const parsed = parseLaunchStopMode(raw);
    launchStopModeRuntime = parsed;
    return parsed;
  } catch (error) {
    console.error("[ThemeDeck] unable to read launch stop mode", error);
    return launchStopModeRuntime;
  }
};

const persistLaunchStopModeSetting = (value: LaunchStopMode) => {
  const normalized = parseLaunchStopMode(value);
  launchStopModeRuntime = normalized;
  try {
    window.localStorage?.setItem(LAUNCH_STOP_MODE_STORAGE_KEY, normalized);
  } catch (error) {
    console.error("[ThemeDeck] unable to store launch stop mode", error);
  }
  window.dispatchEvent(
    new CustomEvent<LaunchStopMode>(LAUNCH_STOP_MODE_EVENT, {
      detail: normalized,
    })
  );
};

const getLaunchStopModeRuntime = (): LaunchStopMode => launchStopModeRuntime;

const readAmbientInterruptionModeSetting = (): AmbientInterruptionMode => {
  try {
    const raw = window.localStorage?.getItem(AMBIENT_INTERRUPTION_MODE_STORAGE_KEY);
    const parsed = parseAmbientInterruptionMode(raw);
    ambientInterruptionModeRuntime = parsed;
    return parsed;
  } catch (error) {
    console.error("[ThemeDeck] unable to read ambient interruption mode", error);
    return ambientInterruptionModeRuntime;
  }
};

const persistAmbientInterruptionModeSetting = (value: AmbientInterruptionMode) => {
  const normalized = parseAmbientInterruptionMode(value);
  ambientInterruptionModeRuntime = normalized;
  try {
    window.localStorage?.setItem(AMBIENT_INTERRUPTION_MODE_STORAGE_KEY, normalized);
  } catch (error) {
    console.error("[ThemeDeck] unable to store ambient interruption mode", error);
  }
  window.dispatchEvent(
    new CustomEvent<AmbientInterruptionMode>(AMBIENT_INTERRUPTION_MODE_EVENT, {
      detail: normalized,
    })
  );
};

const getAmbientInterruptionModeRuntime = (): AmbientInterruptionMode =>
  ambientInterruptionModeRuntime;

const parseNowPlayingCardAnchor = (value: unknown): NowPlayingCardAnchor => {
  if (
    value === "top_left" ||
    value === "top_right" ||
    value === "bottom_left" ||
    value === "bottom_right"
  ) {
    return value;
  }
  return "bottom_right";
};

const readNumericPreference = (key: string, fallback: number): number => {
  try {
    const raw = window.localStorage?.getItem(key);
    if (raw === null) {
      return fallback;
    }
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  } catch (error) {
    console.error("[ThemeDeck] unable to read numeric preference", { key, error });
    return fallback;
  }
};

const persistNumericPreference = (key: string, event: string, value: number) => {
  try {
    window.localStorage?.setItem(key, String(value));
  } catch (error) {
    console.error("[ThemeDeck] unable to store numeric preference", { key, error });
  }
  window.dispatchEvent(new CustomEvent<number>(event, { detail: value }));
};

const readNowPlayingCardEnabledSetting = (): boolean =>
  readPreference(NOW_PLAYING_CARD_ENABLED_STORAGE_KEY, true);

const persistNowPlayingCardEnabledSetting = (value: boolean) =>
  persistPreference(
    NOW_PLAYING_CARD_ENABLED_STORAGE_KEY,
    NOW_PLAYING_CARD_ENABLED_EVENT,
    value
  );

const readNowPlayingCardAnchorSetting = (): NowPlayingCardAnchor => {
  try {
    const raw = window.localStorage?.getItem(NOW_PLAYING_CARD_ANCHOR_STORAGE_KEY);
    return parseNowPlayingCardAnchor(raw);
  } catch (error) {
    console.error("[ThemeDeck] unable to read now playing anchor", error);
    return "bottom_right";
  }
};

const persistNowPlayingCardAnchorSetting = (value: NowPlayingCardAnchor) => {
  const normalized = parseNowPlayingCardAnchor(value);
  try {
    window.localStorage?.setItem(NOW_PLAYING_CARD_ANCHOR_STORAGE_KEY, normalized);
  } catch (error) {
    console.error("[ThemeDeck] unable to store now playing anchor", error);
  }
  window.dispatchEvent(
    new CustomEvent<NowPlayingCardAnchor>(NOW_PLAYING_CARD_ANCHOR_EVENT, {
      detail: normalized,
    })
  );
};

const readNowPlayingCardOffsetXSetting = (): number =>
  clamp(readNumericPreference(NOW_PLAYING_CARD_OFFSET_X_STORAGE_KEY, 0), -300, 300);
const readNowPlayingCardOffsetYSetting = (): number =>
  clamp(readNumericPreference(NOW_PLAYING_CARD_OFFSET_Y_STORAGE_KEY, 0), -300, 300);
const readNowPlayingCardWidthSetting = (): number =>
  clamp(readNumericPreference(NOW_PLAYING_CARD_WIDTH_STORAGE_KEY, 340), 220, 620);

const persistNowPlayingCardOffsetXSetting = (value: number) =>
  persistNumericPreference(
    NOW_PLAYING_CARD_OFFSET_X_STORAGE_KEY,
    NOW_PLAYING_CARD_OFFSET_X_EVENT,
    clamp(value, -300, 300)
  );
const persistNowPlayingCardOffsetYSetting = (value: number) =>
  persistNumericPreference(
    NOW_PLAYING_CARD_OFFSET_Y_STORAGE_KEY,
    NOW_PLAYING_CARD_OFFSET_Y_EVENT,
    clamp(value, -300, 300)
  );
const persistNowPlayingCardWidthSetting = (value: number) =>
  persistNumericPreference(
    NOW_PLAYING_CARD_WIDTH_STORAGE_KEY,
    NOW_PLAYING_CARD_WIDTH_EVENT,
    clamp(value, 220, 620)
  );

const readMasterVolumeSetting = (): number => {
  const normalized = clamp(
    readNumericPreference(MASTER_VOLUME_STORAGE_KEY, 100),
    1,
    100
  );
  masterVolumeRuntime = normalized / 100;
  return normalized;
};

const persistMasterVolumeSetting = (value: number) => {
  const normalized = Math.round(clamp(value, 1, 100));
  masterVolumeRuntime = normalized / 100;
  persistNumericPreference(MASTER_VOLUME_STORAGE_KEY, MASTER_VOLUME_EVENT, normalized);
};

const readVolumeModeSetting = (): VolumeMode => {
  try {
    const raw = window.localStorage?.getItem(VOLUME_MODE_STORAGE_KEY);
    const parsed = parseVolumeMode(raw);
    volumeModeRuntime = parsed;
    return parsed;
  } catch (error) {
    console.error("[ThemeDeck] unable to read volume mode", error);
    return volumeModeRuntime;
  }
};

const persistVolumeModeSetting = (value: VolumeMode) => {
  const normalized = parseVolumeMode(value);
  volumeModeRuntime = normalized;
  try {
    window.localStorage?.setItem(VOLUME_MODE_STORAGE_KEY, normalized);
  } catch (error) {
    console.error("[ThemeDeck] unable to store volume mode", error);
  }
  window.dispatchEvent(
    new CustomEvent<VolumeMode>(VOLUME_MODE_EVENT, { detail: normalized })
  );
};

const setScopeVolumeLevelRuntime = (scope: VolumeScope, value: number) => {
  if (scope === "game") gameVolumeLevelRuntime = value;
  else if (scope === "ambient") ambientVolumeLevelRuntime = value;
  else storeVolumeLevelRuntime = value;
};

const getScopeVolumeLevelRuntime = (scope: VolumeScope): number => {
  if (scope === "game") return gameVolumeLevelRuntime;
  if (scope === "ambient") return ambientVolumeLevelRuntime;
  return storeVolumeLevelRuntime;
};

const readScopeVolumeLevelSetting = (scope: VolumeScope): number => {
  const normalized = Math.round(
    clamp(readNumericPreference(VOLUME_SCOPE_STORAGE_KEYS[scope], 100), 0, 100)
  );
  setScopeVolumeLevelRuntime(scope, normalized / 100);
  return normalized;
};

const persistScopeVolumeLevelSetting = (scope: VolumeScope, value: number) => {
  const normalized = Math.round(clamp(value, 0, 100));
  setScopeVolumeLevelRuntime(scope, normalized / 100);
  persistNumericPreference(
    VOLUME_SCOPE_STORAGE_KEYS[scope],
    VOLUME_SCOPE_EVENTS[scope],
    normalized
  );
};

const getEffectiveTrackVolume = (
  appId: number,
  trackVolume: number | undefined
): number => {
  const scope = getVolumeScopeForAppId(appId);
  return computeEffectiveVolume(
    volumeModeRuntime,
    masterVolumeRuntime,
    trackVolume,
    getScopeVolumeLevelRuntime(scope)
  );
};

const subscribePlayback = (listener: (state: PlaybackState) => void) => {
  playbackListeners.add(listener);
  return () => {
    playbackListeners.delete(listener);
  };
};

const notifyPlayback = (next: PlaybackState) => {
  playbackState = next;
  playbackListeners.forEach((listener) => {
    try {
      listener(next);
    } catch (error) {
      console.error("[ThemeDeck] playback listener failed", error);
    }
  });
};

const ensureAudio = () => {
  const sharedFromWindow = (window as any).__themedeckSharedAudio as
    | HTMLAudioElement
    | undefined;
  if (sharedFromWindow && sharedAudio !== sharedFromWindow) {
    sharedAudio = sharedFromWindow;
  }
  if (!sharedAudio) {
    sharedAudio = document.createElement("audio");
    sharedAudio.loop = true;
    sharedAudio.preload = "auto";
    sharedAudio.muted = false;
    sharedAudio.style.position = "fixed";
    sharedAudio.style.left = "-10000px";
    sharedAudio.style.top = "-10000px";
    sharedAudio.style.width = "1px";
    sharedAudio.style.height = "1px";
    sharedAudio.style.opacity = "0";
    sharedAudio.style.pointerEvents = "none";
    sharedAudio.setAttribute("playsinline", "true");
    sharedAudio.setAttribute("webkit-playsinline", "true");
    if (!sharedAudio.isConnected) {
      document.body?.appendChild(sharedAudio);
    }
    const eventNames: Array<keyof HTMLMediaElementEventMap> = [
      "play",
      "playing",
      "seeked",
      "pause",
      "ended",
      "stalled",
      "suspend",
      "waiting",
      "error",
    ];
    eventNames.forEach((eventName) => {
      sharedAudio?.addEventListener(eventName, () => {
        const audio = sharedAudio;
        if (!audio) return;
        if (eventName === "ended" && playbackState.status === "playing") {
          if (!handleLoopPointEnded()) {
            void movePlaylist(1, true);
          }
        }
        // Chromium can leave captureStream tracks live but silent after a loop,
        // seek or resumed playback. Rebind on media lifecycle events, not silence.
        if ((eventName === "playing" || eventName === "seeked") && visualizerCapture) {
          resetVisualizerGraph(false);
          visualizerRetryAfterMs = 0;
          logClient("debug", "visualizer_playback_rebind", { event: eventName });
        }
        logClient("info", "audio_event", {
          event: eventName,
          paused: audio.paused,
          ended: audio.ended,
          muted: audio.muted,
          volume: audio.volume,
          readyState: audio.readyState,
          networkState: audio.networkState,
          currentTime: Number.isFinite(audio.currentTime) ? audio.currentTime : null,
          src: audio.currentSrc || audio.src,
        });
      });
    });
    (window as any).__themedeckSharedAudio = sharedAudio;
  }
  if (!sharedAudio.isConnected) {
    document.body?.appendChild(sharedAudio);
  }
  try {
    sharedAudio.setAttribute("data-themedeck-audio", "shared");
  } catch (_ignored) {
    // no-op
  }
  sharedAudio.muted = false;
  return sharedAudio;
};

const resetVisualizerGraph = (closeContext = false) => {
  try {
    visualizerSourceNode?.disconnect();
  } catch {
    // ignore
  }
  try {
    visualizerStreamSourceNode?.disconnect();
  } catch {
    // ignore
  }
  try {
    visualizerAnalyser?.disconnect();
  } catch {
    // ignore
  }
  try {
    visualizerOutputGain?.disconnect();
  } catch {
    // ignore
  }
  if (closeContext && visualizerAudioContext) {
    void visualizerAudioContext.close().catch(() => {});
    visualizerAudioContext = null;
  }
  visualizerAnalyser = null;
  visualizerSourceNode = null;
  visualizerSourceAudio = null;
  visualizerStreamSourceNode = null;
  visualizerOutputGain = null;
  visualizerDataArray = null;
  visualizerCapture?.getTracks().forEach((track) => track.stop());
  visualizerCapture = null;
  visualizerBoundSrc = null;
};

const ensureVisualizerAnalyser = (audio: HTMLAudioElement) => {
  if (!audio.src) {
    return null;
  }
  const activeSrc = audio.currentSrc || audio.src;
  if (visualizerBoundSrc && activeSrc && visualizerBoundSrc !== activeSrc) {
    resetVisualizerGraph(false);
  }
  const nowMs = Date.now();
  if (nowMs < visualizerRetryAfterMs) {
    return null;
  }
  try {
    if (!visualizerAudioContext) {
      const AudioContextCtor =
        (window as typeof window & {
          webkitAudioContext?: typeof AudioContext;
        }).AudioContext ||
        (window as typeof window & {
          webkitAudioContext?: typeof AudioContext;
        }).webkitAudioContext;
      if (!AudioContextCtor) {
        return null;
      }
      visualizerAudioContext = new AudioContextCtor();
      logClient("info", "audio_context_created", {
        state: visualizerAudioContext.state,
      });
    }
    const context = visualizerAudioContext;
    if (!context) {
      return null;
    }
    if (context.state === "suspended") {
      void context.resume().catch((error) => {
        logClient("warning", "audio_context_resume_failed", {
          error: toErrorMessage(error),
        });
      });
    }
    if (context.state === "closed") {
      resetVisualizerGraph(true);
      visualizerAudioContext = null;
      return null;
    }
    // Ended capture tracks indicate a broken tap; silence alone does not.
    if (visualizerCapture && !visualizerCapture.getAudioTracks().some((track) => track.readyState === "live")) {
      resetVisualizerGraph(false);
    }
    if (!visualizerAnalyser) {
      visualizerAnalyser = context.createAnalyser();
      visualizerAnalyser.fftSize = 2048;
      visualizerAnalyser.smoothingTimeConstant = 0;
      visualizerAnalyser.minDecibels = -80;
      visualizerAnalyser.maxDecibels = -20;
    }
    if (!visualizerOutputGain) {
      visualizerOutputGain = context.createGain();
      // Process the capture silently; the original audio element supplies playback.
      visualizerOutputGain.gain.value = 0;
      visualizerAnalyser.connect(visualizerOutputGain);
      visualizerOutputGain.connect(context.destination);
    }
    if (visualizerSourceAudio && visualizerSourceAudio !== audio) {
      try {
        visualizerSourceNode?.disconnect();
      } catch {
        // ignore
      }
      try {
        visualizerStreamSourceNode?.disconnect();
      } catch {
        // ignore
      }
      visualizerSourceNode = null;
      visualizerStreamSourceNode = null;
      visualizerSourceAudio = null;
    }
    if (!visualizerSourceNode && !visualizerStreamSourceNode) {
      const capture =
        (audio as HTMLAudioElement & {
          captureStream?: () => MediaStream;
          mozCaptureStream?: () => MediaStream;
        }).captureStream?.() ??
        (audio as HTMLAudioElement & {
          captureStream?: () => MediaStream;
          mozCaptureStream?: () => MediaStream;
        }).mozCaptureStream?.();
      if (!capture) {
        logClient("warning", "visualizer_capture_unavailable", {
          src: activeSrc,
          contextState: context.state,
        });
        return null;
      }
      visualizerCapture = capture;
      visualizerStreamSourceNode = context.createMediaStreamSource(capture);
      visualizerStreamSourceNode.connect(visualizerAnalyser);
      visualizerSourceAudio = audio;
      visualizerBoundSrc = activeSrc;
      logClient("debug", "visualizer_source_bound", {
        mode: "capture-stream",
        src: activeSrc,
        contextState: context.state,
      });
    }
    if (!visualizerDataArray) {
      visualizerDataArray = new Uint8Array(visualizerAnalyser.frequencyBinCount);
    }
    return {
      context,
      analyser: visualizerAnalyser,
      data: visualizerDataArray,
    };
  } catch (error) {
    console.error("[ThemeDeck] visualizer init failed", error);
    logClient("warning", "visualizer_init_failed", {
      error: toErrorMessage(error),
    });
    visualizerRetryAfterMs = Date.now() + 1500;
    return null;
  }
};

const revokeCacheEntry = (path: string) => {
  const cached = audioCache.get(path);
  if (cached) {
    URL.revokeObjectURL(cached.objectUrl);
    audioCache.delete(path);
  }
};

const clearAudioCache = (path?: string) => {
  if (path) {
    revokeCacheEntry(path);
    return;
  }
  for (const entry of audioCache.values()) {
    URL.revokeObjectURL(entry.objectUrl);
  }
  audioCache.clear();
};

const decodePayloadToObjectUrl = (payload: AudioPayload): string => {
  let base64 = payload.data;
  let mime = payload.mime;

  if (base64.startsWith("data:")) {
    const match = base64.match(/^data:([^;]+);base64,(.+)$/);
    if (match) {
      mime = mime ?? match[1];
      base64 = match[2];
    }
  }

  const binary = window.atob(base64);
  const buffer = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    buffer[index] = binary.charCodeAt(index);
  }

  const blob = new Blob([buffer.buffer], {
    type: mime || "audio/mpeg",
  });
  return URL.createObjectURL(blob);
};

const resolveAudioUrl = async (track: { path: string }) => {
  const cached = audioCache.get(track.path);
  if (cached) {
    return cached.objectUrl;
  }
  const payload = await loadTrackAudio(track.path);
  if (!payload?.data) {
    throw new Error("No audio data returned");
  }
  const objectUrl = decodePayloadToObjectUrl(payload);
  audioCache.set(track.path, {
    objectUrl,
    mtime: payload.mtime ?? 0,
  });
  for (const [path, entry] of audioCache) {
    if (audioCache.size <= 4) break;
    if (path !== track.path && entry.objectUrl !== sharedAudio?.currentSrc) revokeCacheEntry(path);
  }
  return objectUrl;
};

const clearGlobalAmbientResumeSnapshot = () => {
  globalAmbientResumeSnapshot = null;
};

const captureGlobalAmbientResumeSnapshot = (
  modeOverride?: AmbientInterruptionMode
) => {
  const mode = modeOverride ?? getAmbientInterruptionModeRuntime();
  if (mode === "stop") {
    clearGlobalAmbientResumeSnapshot();
    return;
  }
  if (
    playbackState.appId !== GLOBAL_AMBIENT_APP_ID ||
    playbackState.status !== "playing"
  ) {
    return;
  }
  const audio = sharedAudio;
  const globalTrack = latestGlobalTrackForAutoPlay;
  if (!audio || !globalTrack) {
    return;
  }
  let seconds = 0;
  try {
    if (Number.isFinite(audio.currentTime)) {
      seconds = Math.max(0, audio.currentTime);
    }
  } catch (_ignored) {
    // no-op
  }
  const durationSeconds =
    Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : null;
  globalAmbientResumeSnapshot = {
    path: currentPlayingTrack?.path ?? globalTrack.path,
    seconds,
    capturedAtMs: Date.now(),
    durationSeconds,
    mode,
  };
};

const getGlobalAmbientResumeTime = (track: GlobalTrack): number | undefined => {
  const snapshot = globalAmbientResumeSnapshot;
  if (!snapshot) {
    return undefined;
  }
  const selectedPath = playlistSelections.get(GLOBAL_AMBIENT_APP_ID) ?? track.path;
  if (snapshot.path !== selectedPath) {
    clearGlobalAmbientResumeSnapshot();
    return undefined;
  }
  let nextSeconds = snapshot.seconds;
  if (snapshot.mode === "mute") {
    nextSeconds += Math.max(0, (Date.now() - snapshot.capturedAtMs) / 1000);
  }
  const duration = snapshot.durationSeconds;
  if (duration && Number.isFinite(duration) && duration > 0) {
    nextSeconds %= duration;
  }
  return Math.max(0, nextSeconds);
};

const seekAudioToOffset = async (
  audio: HTMLAudioElement,
  targetSeconds: number
): Promise<boolean> => {
  const resolveTargetTime = () => {
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      return targetSeconds % audio.duration;
    }
    return targetSeconds;
  };

  const tryApply = () => {
    try {
      audio.currentTime = resolveTargetTime();
      return true;
    } catch (_ignored) {
      return false;
    }
  };

  if (tryApply()) {
    return true;
  }

  return await new Promise<boolean>((resolve) => {
    let settled = false;
    let timeoutId = 0;
    const finish = (success: boolean) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timeoutId) {
        window.clearTimeout(timeoutId);
      }
      audio.removeEventListener("loadedmetadata", onReady);
      audio.removeEventListener("canplay", onReady);
      audio.removeEventListener("durationchange", onReady);
      audio.removeEventListener("error", onError);
      resolve(success);
    };

    const onReady = () => {
      finish(tryApply());
    };
    const onError = () => {
      finish(false);
    };

    timeoutId = window.setTimeout(() => {
      finish(tryApply());
    }, 1500);

    audio.addEventListener("loadedmetadata", onReady);
    audio.addEventListener("canplay", onReady);
    audio.addEventListener("durationchange", onReady);
    audio.addEventListener("error", onError);
  });
};

const stopPlayback = (fade: boolean, reason = "unspecified") => {
  const token = ++stopPlaybackToken;
  releaseExternalMediaInterruptionForEnding();
  stopLoopPointWatcher();
  if (stopPlaybackFadeInterval) {
    window.clearInterval(stopPlaybackFadeInterval);
    stopPlaybackFadeInterval = null;
  }
  const audio = sharedAudio;
  if (USE_BACKEND_PLAYBACK) {
    void stopBackendPlayback().catch((error) => {
      logClient("warning", "stop_backend_playback_failed", {
        reason,
        error: toErrorMessage(error),
      });
    });
  }
  logClient("info", "stop_playback_invoked", {
    reason,
    fade,
    hasAudio: !!audio,
    playbackAppId: playbackState.appId,
    playbackReason: playbackState.reason,
    playbackStatus: playbackState.status,
    stack: (new Error().stack || "").split("\n").slice(1, 4).join(" | "),
  });
  if (!audio) {
    notifyPlayback({
      appId: null,
      reason: "auto",
      status: "stopped",
    });
    return;
  }

  const finish = () => {
    if (token !== stopPlaybackToken) {
      return;
    }
    if (stopPlaybackFadeInterval) {
      window.clearInterval(stopPlaybackFadeInterval);
      stopPlaybackFadeInterval = null;
    }
    audio.pause();
    audio.currentTime = 0;
    audio.src = "";
    notifyPlayback({
      appId: null,
      reason: "auto",
      status: "stopped",
    });
  };

  if (!fade || audio.paused) {
    finish();
    return;
  }

  const startingVolume = audio.volume;
  let step = 0;
  const steps = 8;
  stopPlaybackFadeInterval = window.setInterval(() => {
    if (token !== stopPlaybackToken) {
      if (stopPlaybackFadeInterval) {
        window.clearInterval(stopPlaybackFadeInterval);
        stopPlaybackFadeInterval = null;
      }
      return;
    }
    step += 1;
    audio.volume = Math.max(0, startingVolume * (1 - step / steps));
    if (step >= steps) {
      if (stopPlaybackFadeInterval) {
        window.clearInterval(stopPlaybackFadeInterval);
        stopPlaybackFadeInterval = null;
      }
      audio.volume = startingVolume;
      finish();
    }
  }, 40);
};

const getPlaySignature = (track: GameTrack, reason: PlaybackReason): string =>
  `${reason}|${track.appId}|${track.path}`;

const isIgnorablePlaybackError = (error: unknown): boolean => {
  if (error instanceof DOMException) {
    if (error.name === "AbortError" || error.name === "NotAllowedError") {
      return true;
    }
  }
  const message = String(
    (error as { message?: unknown })?.message ?? error ?? ""
  ).toLowerCase();
  return (
    message.includes("interrupted") ||
    message.includes("abort") ||
    message.includes("notallowederror")
  );
};

// Do not repeatedly retry an inaccessible file on every autoplay poll.
// Assignment changes or an explicit Play action allow another attempt.
const failedAutoPlaybackPaths = new Set<string>();
const playlistSelections = new Map<number, string>();
let currentPlayingTrack: GameTrack | null = null;
let userPausedScope: number | null = null;
let playlistTransition = false;
const playlistForScope = (appId: number): GameTrack[] => {
  const root = appId === GLOBAL_AMBIENT_APP_ID ? latestGlobalTrackForAutoPlay
    : appId === STORE_TRACK_APP_ID ? latestStoreTrackForAutoPlay : latestTracksForAutoPlay[appId];
  if (!root) return [];
  return [root, ...(root.additionalTracks ?? [])].map(item => ({...item, appId,
    volume: root.volume, startOffset: root.startOffset, loop: root.loop, additionalTracks: undefined}));
};
const selectedPlaylistTrack = (track: GameTrack): GameTrack => {
  const list = playlistForScope(track.appId);
  const selected = list.find(item => item.path === playlistSelections.get(track.appId));
  return selected ? {...selected, resumeTime: track.resumeTime} : list[0] ? {...list[0], resumeTime: track.resumeTime} : track;
};
const isAmbientOrStoreScope = (appId: number | null | undefined): boolean =>
  appId === GLOBAL_AMBIENT_APP_ID || appId === STORE_TRACK_APP_ID;
const isThemeDeckOwnMedia = (media: unknown): boolean => {
  if (!media) {
    return false;
  }
  if (media === sharedAudio) {
    return true;
  }
  try {
    if (media === (window as any).__themedeckSharedAudio) {
      return true;
    }
  } catch {
    // ignore
  }
  try {
    const element = media as { getAttribute?: (name: string) => string | null };
    if (typeof element.getAttribute === "function" &&
        element.getAttribute("data-themedeck-audio") !== null) {
      return true;
    }
  } catch {
    // ignore
  }
  return false;
};
const collectSteamMediaDocuments = (): Document[] => {
  const documents: Document[] = [];
  try {
    if (typeof document !== "undefined") documents.push(document);
  } catch {
    // ignore
  }
  try {
    const focused = window.SteamUIStore?.GetFocusedWindowInstance?.()?.BrowserWindow?.document;
    if (focused) documents.push(focused);
  } catch {
    // ignore
  }
  try {
    const main = Router.WindowStore?.GamepadUIMainWindowInstance?.BrowserWindow?.document;
    if (main) documents.push(main);
  } catch {
    // ignore
  }
  try {
    const main = (window as any).SteamUIStore?.WindowStore?.GamepadUIMainWindowInstance?.BrowserWindow?.document;
    if (main) documents.push(main);
  } catch {
    // ignore
  }
  try {
    const top = window.top?.document;
    if (top) documents.push(top);
  } catch {
    // ignore cross-origin access
  }
  return documents;
};
const clearExternalMediaInterruptionState = () => {
  externalMediaInterruption = null;
};
const releaseExternalMediaInterruptionForEnding = () => {
  const state = externalMediaInterruption;
  if (state?.mode === "mute" && sharedAudio) {
    sharedAudio.muted = false;
  }
  externalMediaInterruption = null;
};
const isInterruptedTrackStillCurrent = (
  state: NonNullable<typeof externalMediaInterruption>
): boolean => {
  if (playbackState.status !== "playing" || playbackState.appId !== state.appId) {
    return false;
  }
  if (userPausedScope === state.appId) {
    return false;
  }
  const currentPath = currentPlayingTrack?.path ?? playbackState.path;
  if (currentPath !== state.path) {
    return false;
  }
  const scope = playlistForScope(state.appId);
  if (!scope.some((item) => item.path === state.path)) {
    return false;
  }
  const selectedPath =
    playlistSelections.get(state.appId) ?? scope[0]?.path ?? state.path;
  return selectedPath === state.path;
};
const handleExternalMediaPlayPromise = (
  result: unknown,
  state: { appId: number; path: string },
  reason: string
) => {
  if (result && typeof (result as Promise<void>).catch === "function") {
    (result as Promise<void>).catch((error) => {
      logClient("warning", "media_interruption_resume_failed", {
        appId: state.appId,
        path: state.path,
        reason,
        error: toErrorMessage(error),
      });
    });
  }
};
const restoreExternalMediaInterruption = (reason: string) => {
  const state = externalMediaInterruption;
  if (!state) {
    return;
  }
  clearExternalMediaInterruptionState();
  const audio = sharedAudio;
  if (!audio) {
    return;
  }
  if (state.mode === "mute") {
    audio.muted = false;
    if (
      !isInterruptedTrackStillCurrent(state) ||
      audio.ended ||
      audio.paused
    ) {
      return;
    }
    logClient("info", "media_interruption_restored", {
      appId: state.appId,
      path: state.path,
      mode: state.mode,
      reason,
    });
    return;
  }
  if (!isInterruptedTrackStillCurrent(state) || audio.ended) {
    return;
  }
  try {
    if (Number.isFinite(state.seconds) && audio.currentTime !== state.seconds) {
      audio.currentTime = state.seconds;
    }
  } catch (_ignored) {
    // no-op
  }
  const result = audio.play();
  handleExternalMediaPlayPromise(result, state, reason);
  notifyPlayback({...playbackState, paused: false});
  logClient("info", "media_interruption_restored", {
    appId: state.appId,
    path: state.path,
    mode: state.mode,
    reason,
    seconds: state.seconds,
  });
};
const applyExternalMediaInterruption = (mode: MediaInterruptionMode) => {
  if (mode === "off" || externalMediaInterruption) {
    return;
  }
  const appId = playbackState.appId;
  if (appId !== GLOBAL_AMBIENT_APP_ID && appId !== STORE_TRACK_APP_ID) {
    return;
  }
  if (
    playbackState.status !== "playing" ||
    playbackState.paused ||
    userPausedScope === appId
  ) {
    return;
  }
  const audio = sharedAudio;
  if (!audio || audio.paused || audio.ended) {
    return;
  }
  const path = currentPlayingTrack?.path ?? playbackState.path;
  if (!path) {
    return;
  }
  if (mode === "mute") {
    externalMediaInterruption = { mode, appId, path, seconds: 0 };
    audio.muted = true;
  } else {
    let seconds = 0;
    try {
      if (Number.isFinite(audio.currentTime)) {
        seconds = Math.max(0, audio.currentTime);
      }
    } catch (_ignored) {
      // no-op
    }
    externalMediaInterruption = { mode, appId, path, seconds };
    audio.pause();
    notifyPlayback({...playbackState, paused: true});
  }
  logClient("info", "media_interruption_started", {
    appId,
    path,
    mode,
  });
};
const handleExternalMediaAudibleChange = (audible: boolean) => {
  externalMediaAudible = audible;
  const mode = getMediaInterruptionModeRuntime();
  if (audible) {
    applyExternalMediaInterruption(mode);
  } else {
    restoreExternalMediaInterruption("media_ended");
  }
  scheduleAutoPlaybackFromContext();
};
const startExternalMediaObservation = () => {
  if (stopExternalMediaObserver) {
    return;
  }
  stopExternalMediaObserver = observeExternalMedia({
    getRootDocuments: collectSteamMediaDocuments,
    isOwnMedia: isThemeDeckOwnMedia,
    onChange: handleExternalMediaAudibleChange,
    pollIntervalMs: 400,
    onError: (phase, error) => {
      logClient("warning", "media_interruption_probe_failed", {
        phase,
        error: toErrorMessage(error),
      });
    },
  });
};
const stopExternalMediaObservation = () => {
  stopExternalMediaObserver?.();
  stopExternalMediaObserver = null;
  externalMediaAudible = false;
};
const handleMediaInterruptionModeChanged = () => {
  const mode = readMediaInterruptionModeSetting();
  const active = externalMediaInterruption;
  if (mode === "off") {
    stopExternalMediaObservation();
    restoreExternalMediaInterruption("mode_disabled");
  } else {
    startExternalMediaObservation();
    if (active && active.mode !== mode) {
      if (active.mode === "mute" && mode === "pause") {
        clearExternalMediaInterruptionState();
        if (sharedAudio) sharedAudio.muted = false;
        if (externalMediaAudible) applyExternalMediaInterruption("pause");
      } else if (active.mode === "pause" && mode === "mute") {
        clearExternalMediaInterruptionState();
        const audio = sharedAudio;
        if (
          audio &&
          isInterruptedTrackStillCurrent(active) &&
          !audio.ended
        ) {
          audio.muted = true;
          externalMediaInterruption = { ...active, mode: "mute" };
          try {
            if (Number.isFinite(active.seconds) &&
                audio.currentTime !== active.seconds) {
              audio.currentTime = active.seconds;
            }
          } catch (_ignored) {
            // no-op
          }
          const result = audio.play();
          handleExternalMediaPlayPromise(result, active, "mode_changed");
          notifyPlayback({...playbackState, paused: false});
        } else if (audio) {
          audio.muted = false;
        }
      }
    } else if (externalMediaAudible) {
      applyExternalMediaInterruption(mode);
    } else {
      restoreExternalMediaInterruption("mode_changed");
    }
  }
  scheduleAutoPlaybackFromContext();
};
const movePlaylist = async (direction: number, automatic = false) => {
  if (playlistTransition || playbackState.appId === null) return;
  const appId = playbackState.appId;
  const list = playlistForScope(appId);
  if (!list.length) return;
  const index = Math.max(0, list.findIndex(item => item.path === currentPlayingTrack?.path));
  if (automatic && index === list.length - 1 && !list[0].loop) {
    userPausedScope = appId;
    notifyPlayback({...playbackState, paused: true});
    return;
  }
  const next = list[(index + direction + list.length) % list.length];
  playlistSelections.set(appId, next.path);
  playlistTransition = true;
  try { await playTrack(next, playbackState.reason); }
  finally { playlistTransition = false; }
};

type LoopPointWatcher = {
  appId: number;
  path: string;
  loopStart: number;
  loopEnd: number;
  loop: boolean;
};
let loopPointWatcher: LoopPointWatcher | null = null;
let loopPointWatcherInterval: number | null = null;

const getActivePlaylistTrack = (): GameTrack | null => {
  const appId = playbackState.appId;
  if (appId === null) return null;
  const path = currentPlayingTrack?.path;
  const list = playlistForScope(appId);
  return list.find((item) => item.path === path) ?? currentPlayingTrack ?? null;
};

const shouldUseNativeAudioLoop = (
  appId: number,
  track: GameTrack | null | undefined,
  duration?: unknown
): boolean => {
  if (!track || track.loop === false) return false;
  if (playlistForScope(appId).length > 1) return false;
  const normalized = normalizeLoopPoints(track.loopStart, track.loopEnd);
  if (!normalized) return true;
  return (
    resolveLoopPointWindow(normalized.loopStart, normalized.loopEnd, duration) ===
    null
  );
};

const stopLoopPointWatcher = () => {
  if (loopPointWatcherInterval !== null) {
    window.clearInterval(loopPointWatcherInterval);
    loopPointWatcherInterval = null;
  }
  loopPointWatcher = null;
};

const applyLoopPointSeek = (audio: HTMLAudioElement, start: number): boolean => {
  try {
    audio.currentTime = start;
    return true;
  } catch (_ignored) {
    return false;
  }
};

const resumeAudioPlayback = (audio: HTMLAudioElement) => {
  try {
    void audio.play?.().catch?.(() => undefined);
  } catch (_ignored) {
    // no-op
  }
};

const restoreNativeLoopForActiveTrack = () => {
  const audio = sharedAudio;
  const appId = playbackState.appId;
  if (!audio || appId === null) return;
  const active = getActivePlaylistTrack();
  // Fall back to the pre-loop-point behavior when the interval cannot be used.
  audio.loop =
    !!active &&
    active.loop !== false &&
    playlistForScope(appId).length <= 1;
};

const loopPointTick = () => {
  const audio = sharedAudio;
  const watcher = loopPointWatcher;
  if (!audio || !watcher) {
    stopLoopPointWatcher();
    return;
  }
  if (
    playbackState.appId !== watcher.appId ||
    playbackState.status !== "playing" ||
    currentPlayingTrack?.path !== watcher.path
  ) {
    stopLoopPointWatcher();
    return;
  }
  if (audio.paused) return;
  const decision = getLoopPointDecision(
    watcher.loopStart,
    watcher.loopEnd,
    watcher.loop,
    audio.currentTime,
    finiteAudioDuration(audio.duration),
    !!audio.ended
  );
  if (decision.action === "seek") {
    if (!applyLoopPointSeek(audio, decision.start)) {
      stopLoopPointWatcher();
      restoreNativeLoopForActiveTrack();
      return;
    }
    if (audio.paused) {
      resumeAudioPlayback(audio);
    }
  } else if (decision.action === "disable") {
    stopLoopPointWatcher();
    restoreNativeLoopForActiveTrack();
  }
};

const handleLoopPointEnded = (): boolean => {
  const audio = sharedAudio;
  const watcher = loopPointWatcher;
  if (!audio || !watcher) return false;
  if (
    playbackState.appId !== watcher.appId ||
    playbackState.status !== "playing" ||
    currentPlayingTrack?.path !== watcher.path
  ) {
    return false;
  }
  const decision = getLoopPointDecision(
    watcher.loopStart,
    watcher.loopEnd,
    watcher.loop,
    audio.currentTime,
    finiteAudioDuration(audio.duration),
    true
  );
  if (decision.action !== "seek") {
    stopLoopPointWatcher();
    restoreNativeLoopForActiveTrack();
    return false;
  }
  if (!applyLoopPointSeek(audio, decision.start)) {
    stopLoopPointWatcher();
    restoreNativeLoopForActiveTrack();
    return false;
  }
  resumeAudioPlayback(audio);
  return true;
};

const startLoopPointWatcher = (
  track: GameTrack,
  explicitLoop?: boolean
) => {
  stopLoopPointWatcher();
  const audio = sharedAudio;
  if (!audio) return;
  const loopEnabled = explicitLoop ?? track.loop !== false;
  const normalized =
    loopEnabled ? normalizeLoopPoints(track.loopStart, track.loopEnd) : null;
  const loopWindow = normalized
    ? resolveLoopPointWindow(
        normalized.loopStart,
        normalized.loopEnd,
        finiteAudioDuration(audio.duration)
      )
    : null;
  if (!loopWindow) {
    audio.loop = shouldUseNativeAudioLoop(
      track.appId,
      { ...track, loop: loopEnabled },
      audio.duration
    );
    return;
  }
  loopPointWatcher = {
    appId: track.appId,
    path: track.path,
    loopStart: normalized!.loopStart,
    loopEnd: normalized!.loopEnd,
    loop: true,
  };
  audio.loop = false;
  loopPointWatcherInterval = window.setInterval(
    loopPointTick,
    LOOP_POINT_TICK_MS
  );
  loopPointTick();
};

const applyLoopPointsToActiveTrack = (
  appId: number,
  path: string,
  loopStart: number | null,
  loopEnd: number | null
) => {
  const audio = sharedAudio;
  if (
    !audio ||
    playbackState.appId !== appId ||
    playbackState.status !== "playing" ||
    currentPlayingTrack?.path !== path
  ) {
    return;
  }
  const normalized = normalizeLoopPoints(loopStart, loopEnd);
  startLoopPointWatcher({
    ...currentPlayingTrack,
    loopStart: normalized?.loopStart,
    loopEnd: normalized?.loopEnd,
  });
};

const toggleCardPlayback = async () => {
  const audio = sharedAudio;
  if (!audio || playbackState.appId === null) return;
  if (!audio.paused) {
    userPausedScope = playbackState.appId;
    audio.pause();
    notifyPlayback({...playbackState, paused: true});
  } else {
    try {
      releaseExternalMediaInterruptionForEnding();
      userPausedScope = null;
      if (audio.ended) audio.currentTime = 0;
      await audio.play();
      notifyPlayback({...playbackState, paused: false});
    } catch (error) {
      userPausedScope = playbackState.appId;
      toaster.toast({title: "ThemeDeck", body: getErrorMessage(error, "Unable to resume music")});
    }
  }
};
const playTrack = async (track: GameTrack, reason: PlaybackReason) => {
  track = selectedPlaylistTrack(track);
  if (isAmbientOrStoreScope(track.appId) && externalMediaAudible) {
    return;
  }
  userPausedScope = null;
  if (reason === "auto" && failedAutoPlaybackPaths.has(track.path)) return;
  if (reason === "manual") failedAutoPlaybackPaths.delete(track.path);
  if (systemSuspending) {
    return;
  }
  stopPlaybackToken += 1;
  if (stopPlaybackFadeInterval) {
    window.clearInterval(stopPlaybackFadeInterval);
    stopPlaybackFadeInterval = null;
  }
  const inDesktopMode = await refreshDesktopModeState();
  if (inDesktopMode || systemSuspending) {
    return;
  }
  if (shouldBlockRunningPlayback()) {
    return;
  }

  const signature = getPlaySignature(track, reason);
  if (playInFlightSignature === signature) {
    return;
  }
  const invocationId = ++playInvocationCounter;
  playInFlightSignature = signature;
  if (!isAmbientOrStoreScope(track.appId)) {
    releaseExternalMediaInterruptionForEnding();
  }
  const audio = ensureAudio();

  try {
    if (USE_BACKEND_PLAYBACK) {
      const sameTrack =
        playbackState.appId === track.appId &&
        playbackState.status === "playing" &&
        playbackState.reason === reason;
      if (sameTrack) {
        return;
      }
      stopLoopPointWatcher();
      if (normalizeLoopPoints(track.loopStart, track.loopEnd)) {
        logClient("warning", "backend_loop_points_unsupported", {
          appId: track.appId,
          path: track.path,
        });
      }
      const configuredOffset = clamp(track.startOffset ?? 0, 0, 30);
      const offset =
        typeof track.resumeTime === "number" && Number.isFinite(track.resumeTime)
          ? Math.max(0, track.resumeTime)
          : configuredOffset;
      const result = await playTrackBackend(
        track.path,
        getEffectiveTrackVolume(track.appId, track.volume),
        track.loop !== false,
        offset
      );
      logClient("info", "backend_play_started", {
        appId: track.appId,
        reason,
        path: track.path,
        volume: getEffectiveTrackVolume(track.appId, track.volume),
        trackVolume: clamp(track.volume ?? 1),
        masterVolume: masterVolumeRuntime,
        loop: track.loop !== false,
        offset,
        result,
      });
      currentPlayingTrack = track;
    playlistSelections.set(track.appId, track.path);
    notifyPlayback({ appId: track.appId, path: track.path, reason, status: "playing", paused: false });
      return;
    }

    const nextUrl = await resolveAudioUrl(track);
    if (invocationId !== playInvocationCounter) {
      return;
    }
    if (shouldBlockRunningPlayback()) {
      return;
    }
    const sameTrack =
      playbackState.appId === track.appId &&
      audio.src === nextUrl &&
      playbackState.status === "playing";

    if (!sameTrack) {
      audio.src = nextUrl;
    }

    const maybeSetSinkId = (
      audio as HTMLAudioElement & {
        setSinkId?: (sinkId: string) => Promise<void>;
        sinkId?: string;
      }
    ).setSinkId;
    if (typeof maybeSetSinkId === "function") {
      try {
        await maybeSetSinkId.call(audio, "default");
        logClient("debug", "set_sink_id_ok", {
          sinkId: (
            audio as HTMLAudioElement & {
              sinkId?: string;
            }
          ).sinkId,
        });
      } catch (error) {
        logClient("warning", "set_sink_id_failed", {
          error: toErrorMessage(error),
        });
      }
    }

    stopLoopPointWatcher();
    audio.loop = shouldUseNativeAudioLoop(track.appId, track, audio.duration);
    audio.muted = false;
    audio.volume = getEffectiveTrackVolume(track.appId, track.volume);
    const configuredOffset = clamp(track.startOffset ?? 0, 0, 30);
    const offset =
      typeof track.resumeTime === "number" && Number.isFinite(track.resumeTime)
        ? Math.max(0, track.resumeTime)
        : configuredOffset;
    let seekApplied = true;
    if (offset > 0) {
      seekApplied = await seekAudioToOffset(audio, offset);
    } else if (!sameTrack) {
      try {
        audio.currentTime = 0;
      } catch (_ignored) {
        // no-op
      }
    }
    if (shouldBlockRunningPlayback()) {
      return;
    }
    logClient("info", "play_attempt", {
      appId: track.appId,
      reason,
      sameTrack,
      volume: audio.volume,
      muted: audio.muted,
      readyState: audio.readyState,
      networkState: audio.networkState,
      contextState: visualizerAudioContext?.state ?? null,
      src: nextUrl,
    });
    await audio.play();
    if (offset > 0 && !seekApplied) {
      await seekAudioToOffset(audio, offset);
    }
    if (invocationId !== playInvocationCounter) {
      return;
    }
    if (
      reason === "auto" &&
      track.appId === GLOBAL_AMBIENT_APP_ID &&
      typeof track.resumeTime === "number"
    ) {
      clearGlobalAmbientResumeSnapshot();
    }
    console.info("[ThemeDeck] playback started", {
      appId: track.appId,
      reason,
      volume: audio.volume,
      muted: audio.muted,
      paused: audio.paused,
      currentTime: Number.isFinite(audio.currentTime) ? audio.currentTime : null,
      src: audio.currentSrc || audio.src,
      desktopModeActive,
      runningGameAppId,
    });
    logClient("info", "play_started", {
      appId: track.appId,
      reason,
      volume: audio.volume,
      muted: audio.muted,
      paused: audio.paused,
      readyState: audio.readyState,
      networkState: audio.networkState,
      contextState: visualizerAudioContext?.state ?? null,
      currentTime: Number.isFinite(audio.currentTime) ? audio.currentTime : null,
      src: audio.currentSrc || audio.src,
    });
    const emitProbe = (tag: string) => {
      if (audio !== sharedAudio) {
        return;
      }
      logClient("info", tag, {
        appId: track.appId,
        paused: audio.paused,
        ended: audio.ended,
        muted: audio.muted,
        volume: audio.volume,
        readyState: audio.readyState,
        networkState: audio.networkState,
        contextState: visualizerAudioContext?.state ?? null,
        currentTime: Number.isFinite(audio.currentTime) ? audio.currentTime : null,
      });
    };
    window.setTimeout(() => emitProbe("play_probe_1200ms"), 1200);
    window.setTimeout(() => emitProbe("play_probe_8000ms"), 8000);
    window.setTimeout(() => emitProbe("play_probe_15000ms"), 15000);
    currentPlayingTrack = track;
    playlistSelections.set(track.appId, track.path);
    notifyPlayback({ appId: track.appId, path: track.path, reason, status: "playing", paused: false });
    startLoopPointWatcher(track);
  } catch (error) {
    if (invocationId !== playInvocationCounter) {
      return;
    }
    if (isIgnorablePlaybackError(error)) {
      console.warn("[ThemeDeck] playback interrupted", error);
      logClient("warning", "play_interrupted", {
        appId: track.appId,
        reason,
        error: toErrorMessage(error),
      });
      return;
    }
    console.error("[ThemeDeck] failed to play", error);
    logClient("error", "play_failed", {
      appId: track.appId,
      reason,
      error: toErrorMessage(error),
    });
    const message =
      error instanceof Error && error.message
        ? error.message
        : "Unknown playback error";
    toaster.toast({
      title: "ThemeDeck",
      body: `Can't play ${track.filename}: ${message}`,
    });
    failedAutoPlaybackPaths.add(track.path);
    stopPlayback(false, "play_failed_exception");
  } finally {
    if (
      invocationId === playInvocationCounter &&
      playInFlightSignature === signature
    ) {
      playInFlightSignature = null;
    }
  }
};

const applyVolumeToActiveTrack = (appId: number, volume: number) => {
  if (!sharedAudio) {
    return;
  }
  if (USE_BACKEND_PLAYBACK) {
    // Backend player volume is fixed at process start. Preserve playback and
    // apply the new value on the next play_track_backend call; do not restart.
    return;
  }
  if (
    playbackState.appId !== appId ||
    playbackState.status !== "playing"
  ) {
    return;
  }
  sharedAudio.volume = getEffectiveTrackVolume(appId, volume);
};

const applyStartOffsetToActiveTrack = (appId: number, startOffset: number) => {
  if (!sharedAudio) {
    return;
  }
  if (playbackState.appId !== appId || playbackState.status !== "playing") {
    return;
  }
  try {
    sharedAudio.currentTime = clamp(startOffset, 0, 30);
  } catch (_ignored) {
    // no-op
  }
};

const applyLoopToActiveTrack = (appId: number, loop: boolean) => {
  if (!sharedAudio) {
    return;
  }
  if (playbackState.appId !== appId || playbackState.status !== "playing") {
    return;
  }
  const active = getActivePlaylistTrack() ?? currentPlayingTrack;
  if (active) {
    startLoopPointWatcher({ ...active, loop }, loop);
  } else {
    stopLoopPointWatcher();
    sharedAudio.loop = playlistForScope(appId).length <= 1 && loop;
  }
};

const getTrackVolumeForPlaybackState = (state: PlaybackState): number | undefined => {
  if (state.appId === GLOBAL_AMBIENT_APP_ID) {
    return latestGlobalTrackForAutoPlay?.volume;
  }
  if (state.appId === STORE_TRACK_APP_ID) {
    return latestStoreTrackForAutoPlay?.volume;
  }
  if (state.appId && state.appId > 0) {
    return latestTracksForAutoPlay[state.appId]?.volume;
  }
  return undefined;
};

const applyMasterVolumeToActiveTrack = () => {
  const appId = playbackState.appId;
  if (!sharedAudio || playbackState.status !== "playing" || appId === null) {
    return;
  }
  if (USE_BACKEND_PLAYBACK) {
    // Backend players receive volume at process start; keep the active process
    // playing and apply the new level on the next play_track_backend call.
    return;
  }
  sharedAudio.volume = getEffectiveTrackVolume(
    appId,
    getTrackVolumeForPlaybackState(playbackState)
  );
};

const notifyFocus = (appId: number | null) => {
  focusedAppId = appId;
  focusListeners.forEach((listener) => listener(appId));
  scheduleAutoPlaybackFromContext();
};

const setContextMenuActiveAppId = (appId: number | null) => {
  const normalized = appId && appId > 0 ? appId : null;
  if (contextMenuActiveAppId === normalized) {
    return;
  }
  contextMenuActiveAppId = normalized;
  scheduleAutoPlaybackFromContext();
};

const getLibraryPath = (): string => {
  try {
    const focusedWindow =
      window.SteamUIStore?.GetFocusedWindowInstance?.() ??
      Router.WindowStore?.GamepadUIMainWindowInstance;
    const browserWindow =
      focusedWindow?.BrowserWindow ??
      Router.WindowStore?.GamepadUIMainWindowInstance?.BrowserWindow;
    return browserWindow?.location?.pathname ?? "";
  } catch (error) {
    console.error("[ThemeDeck] unable to read library window", error);
    return "";
  }
};

const getDetailRouteCandidates = (): string[] => {
  const candidates = new Set<string>();
  const pushLocation = (loc?: Location | null) => {
    if (!loc) return;
    const composed = `${loc.pathname || ""}${loc.hash || ""}${loc.search || ""}`
      .trim()
      .toLowerCase();
    if (composed) {
      candidates.add(composed);
    }
    const href = String(loc.href || "").trim().toLowerCase();
    if (href) {
      candidates.add(href);
    }
  };

  try {
    const focusedWindow =
      window.SteamUIStore?.GetFocusedWindowInstance?.() ??
      Router.WindowStore?.GamepadUIMainWindowInstance;
    const browserWindow =
      focusedWindow?.BrowserWindow ??
      Router.WindowStore?.GamepadUIMainWindowInstance?.BrowserWindow;
    pushLocation(browserWindow?.location ?? null);
  } catch {
    // ignore
  }

  pushLocation(window.location);
  try {
    pushLocation(window.top?.location ?? null);
  } catch {
    // ignore cross-origin access
  }

  return Array.from(candidates);
};

const readAppIdFromRouteSignals = (): number | null => {
  const candidates = getDetailRouteCandidates();
  const genericPatterns = [
    /\/library\/app\/(\d+)/,
    /\/library\/details\/(\d+)/,
    /\/library\/[^\/]+\/app\/(\d+)/,
  ];

  for (const candidate of candidates) {
    for (const pattern of DETAIL_PATTERNS) {
      const match = candidate.match(pattern);
      if (match?.[1]) {
        const parsed = Number.parseInt(match[1], 10);
        if (!Number.isNaN(parsed) && parsed > 0) {
          return parsed;
        }
      }
    }
    for (const pattern of genericPatterns) {
      const match = candidate.match(pattern);
      if (match?.[1]) {
        const parsed = Number.parseInt(match[1], 10);
        if (!Number.isNaN(parsed) && parsed > 0) {
          return parsed;
        }
      }
    }
  }

  return null;
};

const readAppIdFromLocation = (): number | null => {
  return readAppIdFromRouteSignals();
};

const startLocationWatcher = () => {
  if (locationInterval) {
    return;
  }
  const update = () => {
    const pathname = getLibraryPath();
    if (!pathname) {
      // Steam can briefly report an empty path during focus transitions; do not
      // clear focus state on that transient signal.
      return;
    }
    const appId = readAppIdFromLocation();
    // Only promote a resolved app id. Do not push null from this poller, because
    // transient route states can otherwise interrupt active game playback.
    if (appId && appId !== focusedAppId) {
      notifyFocus(appId);
    }
  };
  update();
  locationInterval = window.setInterval(update, 750);
};

const stopLocationWatcher = () => {
  if (locationInterval) {
    window.clearInterval(locationInterval);
    locationInterval = null;
  }
};

const extractAppId = (...candidates: any[]): number | null => {
  for (const candidate of candidates) {
    if (typeof candidate === "number" && !Number.isNaN(candidate) && candidate > 0) {
      return candidate;
    }
    if (typeof candidate === "string") {
      const parsed = Number.parseInt(candidate, 10);
      if (!Number.isNaN(parsed)) return parsed;
    }
    if (candidate && typeof candidate === "object") {
      const possible =
        candidate.appid ??
        candidate.app_id ??
        candidate.unAppID ??
        candidate.nAppID ??
        candidate.id;
      if (possible) {
        const parsed = Number.parseInt(possible, 10);
        if (!Number.isNaN(parsed)) return parsed;
      }
    }
  }
  return null;
};

const wrapUnsubscribe = (token: any): (() => void) | null => {
  if (!token) return null;
  if (typeof token === "function") {
    return token;
  }
  if (typeof token.Unsubscribe === "function") {
    return () => token.Unsubscribe();
  }
  if (typeof token.dispose === "function") {
    return () => token.dispose();
  }
  if (typeof token.unregister === "function") {
    return () => token.unregister();
  }
  if (typeof token.Unregister === "function") {
    return () => token.Unregister();
  }
  return null;
};

const parseUIMode = (value: unknown): number | null => {
  if (typeof value === "number" && !Number.isNaN(value)) {
    return value;
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "desktop") {
      return UI_MODE_DESKTOP;
    }
    if (normalized === "gamepad") {
      return UI_MODE_GAMEPAD;
    }
    const parsed = Number.parseInt(normalized, 10);
    if (!Number.isNaN(parsed)) {
      return parsed;
    }
    return null;
  }
  if (value && typeof value === "object") {
    const candidate =
      (value as any).m_eUIMode ??
      (value as any).eUIMode ??
      (value as any).uiMode ??
      (value as any).mode;
    return parseUIMode(candidate);
  }
  return null;
};

const setDesktopModeState = (next: boolean) => {
  if (next === desktopModeActive) {
    return;
  }
  desktopModeActive = next;
  if (desktopModeActive && playbackState.status === "playing") {
    stopPlayback(true, "setDesktopModeState");
  }
  scheduleAutoPlaybackFromContext();
};

const readDesktopModeFromWindows = async (): Promise<boolean | null> => {
  try {
    const ui = (window as any)?.SteamClient?.UI;
    const getDesired = ui?.GetDesiredSteamUIWindows;
    if (typeof getDesired !== "function") {
      return null;
    }
    const windows = await getDesired.call(ui);
    if (!Array.isArray(windows) || !windows.length) {
      return null;
    }
    const hasGamepadWindow = windows.some((entry) => {
      const type = Number((entry as any)?.windowType);
      return type === 0 || type === 1;
    });
    const hasDesktopWindow = windows.some((entry) => {
      const type = Number((entry as any)?.windowType);
      return type === 5 || type === 6 || type === 7;
    });
    if (hasGamepadWindow) {
      return false;
    }
    if (hasDesktopWindow) {
      return true;
    }
  } catch (error) {
    console.error("[ThemeDeck] ui window probe failed", error);
  }
  return null;
};

const refreshDesktopModeState = async (force = false): Promise<boolean> => {
  const now = Date.now();
  if (!force && now - desktopModeLastCheck < UI_MODE_CACHE_MS) {
    return desktopModeActive;
  }
  if (desktopModeRefreshInFlight) {
    return desktopModeRefreshInFlight;
  }

  desktopModeRefreshInFlight = (async () => {
    let resolved: boolean | null = null;
    try {
      const ui = (window as any)?.SteamClient?.UI;
      const getMode = ui?.GetUIMode;
      if (typeof getMode === "function") {
        const modeValue = await getMode.call(ui);
        const mode = parseUIMode(modeValue);
        if (mode !== null) {
          resolved = mode === UI_MODE_DESKTOP;
        }
      }
    } catch (error) {
      console.error("[ThemeDeck] ui mode probe failed", error);
    }

    if (resolved === null) {
      resolved = await readDesktopModeFromWindows();
    }

    if (resolved !== null) {
      setDesktopModeState(resolved);
    }
    desktopModeLastCheck = Date.now();
    return desktopModeActive;
  })();

  try {
    return await desktopModeRefreshInFlight;
  } finally {
    desktopModeRefreshInFlight = null;
  }
};

const startDesktopModeWatcher = () => {
  void refreshDesktopModeState(true);
  if (uiModePollInterval) {
    return;
  }

  const ui = (window as any)?.SteamClient?.UI;
  const registerForUIModeChanged = ui?.RegisterForUIModeChanged;
  if (typeof registerForUIModeChanged === "function") {
    try {
      const token = registerForUIModeChanged.call(ui, (modeValue: unknown) => {
        const parsed = parseUIMode(modeValue);
        if (parsed !== null) {
          setDesktopModeState(parsed === UI_MODE_DESKTOP);
          return;
        }
        void refreshDesktopModeState(true);
      });
      stopUIModeSubscription = wrapUnsubscribe(token);
    } catch (error) {
      console.error("[ThemeDeck] ui mode subscription failed", error);
    }
  }

  uiModePollInterval = window.setInterval(() => {
    void refreshDesktopModeState();
  }, UI_MODE_POLL_MS);
};

const stopDesktopModeWatcher = () => {
  stopUIModeSubscription?.();
  stopUIModeSubscription = null;
  if (uiModePollInterval) {
    window.clearInterval(uiModePollInterval);
    uiModePollInterval = null;
  }
};

const startSteamAppWatchers = () => {
  const apps = (window as any)?.SteamClient?.Apps;
  if (!apps) {
    if (steamAppRetry) return;
    steamAppRetry = window.setInterval(() => {
      if (startSteamAppWatchers()) {
        window.clearInterval(steamAppRetry!);
        steamAppRetry = null;
      }
    }, 2000);
    return false;
  }

  const handlers = [
    apps.RegisterForAppDetails?.bind(apps),
    apps.RegisterForAppOverviewChanges?.bind(apps),
  ].filter(Boolean);

  handlers.forEach((registerFn) => {
    try {
      const unsub = registerFn!((...args: any[]) => {
        const candidate = extractAppId(...args);
        if (candidate) {
          notifyFocus(candidate);
        }
      });
      const cleaner = wrapUnsubscribe(unsub);
      if (cleaner) {
        steamAppSubscriptions.push(cleaner);
      }
    } catch (error) {
      console.error("[ThemeDeck] steam app watcher failed", error);
    }
  });

  return handlers.length > 0;
};

const stopSteamAppWatchers = () => {
  steamAppSubscriptions.splice(0).forEach((clean) => {
    try {
      clean();
    } catch (error) {
      console.error("[ThemeDeck] steam app watcher cleanup failed", error);
    }
  });
  if (steamAppRetry) {
    window.clearInterval(steamAppRetry);
    steamAppRetry = null;
  }
};

const isEligibleRunningAppId = (appId: number): boolean =>
  Number.isFinite(appId) &&
  appId > 0 &&
  !LIBRARY_EXCLUDED_APP_IDS.has(appId);

const getStateText = (candidate: any): string =>
  String(
    candidate?.state ??
      candidate?.app_state ??
      candidate?.strAppState ??
      candidate?.status ??
      candidate?.m_eAppState ??
      candidate?.eAppState ??
      ""
  )
    .trim()
    .toLowerCase();

const hasStartedMarker = (candidate: any): boolean => {
  if (!candidate || typeof candidate !== "object") {
    return false;
  }
  const startedFlags = [
    candidate.playing,
    candidate.in_game,
    candidate.inGame,
    candidate.bInGame,
    candidate.BInGame,
    candidate.is_ingame,
    candidate.isInGame,
  ];
  if (
    startedFlags.some(
      (value) =>
        value === true ||
        value === 1 ||
        value === "1" ||
        String(value).toLowerCase() === "true"
    )
  ) {
    return true;
  }
  const stateText = getStateText(candidate);
  if (!stateText) {
    return false;
  }
  if (
    stateText.includes("in-game") ||
    stateText.includes("in_game") ||
    stateText.includes("ingame") ||
    stateText.includes("playing") ||
    stateText.includes("active") ||
    stateText === "running"
  ) {
    return true;
  }
  return false;
};

const hasLaunchingMarker = (candidate: any): boolean => {
  if (!candidate || typeof candidate !== "object") {
    return false;
  }
  const launchFlags = [
    candidate.running,
    candidate.is_running,
    candidate.isRunning,
    candidate.bIsRunning,
    candidate.BIsRunning,
  ];
  if (
    launchFlags.some(
      (value) =>
        value === true ||
        value === 1 ||
        value === "1" ||
        String(value).toLowerCase() === "true"
    )
  ) {
    return true;
  }
  const stateText = getStateText(candidate);
  if (!stateText) {
    return false;
  }
  return (
    stateText.includes("launch") ||
    stateText.includes("starting") ||
    stateText.includes("prelaunch") ||
    stateText.includes("pre-launch") ||
    stateText.includes("queued") ||
    stateText.includes("initializing")
  );
};

type RunningAppSnapshot = {
  started: Set<number>;
  launching: Set<number>;
};

const collectRunningAppStates = (
  candidate: any,
  target: RunningAppSnapshot,
  assumeRunning: boolean,
  visited = new Set<any>()
) => {
  if (candidate == null) {
    return;
  }

  if (typeof candidate === "number" || typeof candidate === "bigint") {
    const appId = Number(candidate);
    if (assumeRunning && isEligibleRunningAppId(appId)) {
      target.launching.add(appId);
    }
    return;
  }

  if (typeof candidate === "string") {
    const parsed = Number.parseInt(candidate, 10);
    if (assumeRunning && !Number.isNaN(parsed) && isEligibleRunningAppId(parsed)) {
      target.launching.add(parsed);
    }
    return;
  }

  if (typeof candidate !== "object") {
    return;
  }

  if (visited.has(candidate)) {
    return;
  }
  visited.add(candidate);

  if (Array.isArray(candidate)) {
    candidate.forEach((entry) =>
      collectRunningAppStates(entry, target, assumeRunning, visited)
    );
    return;
  }
  if (candidate instanceof Set) {
    candidate.forEach((entry) =>
      collectRunningAppStates(entry, target, assumeRunning, visited)
    );
    return;
  }
  if (candidate instanceof Map) {
    candidate.forEach((value, key) => {
      collectRunningAppStates(value, target, assumeRunning, visited);
      if (assumeRunning) {
        collectRunningAppStates(key, target, true, visited);
      }
    });
    return;
  }

  const appId = extractAppId(candidate);
  const started = hasStartedMarker(candidate);
  const launching = hasLaunchingMarker(candidate);
  if (appId && (assumeRunning || started || launching)) {
    if (isEligibleRunningAppId(appId)) {
      if (started) {
        target.started.add(appId);
      } else {
        target.launching.add(appId);
      }
    }
  }

  [
    "runningApps",
    "running_apps",
    "apps",
    "sessions",
    "games",
    "rgRunningApps",
    "rgApps",
    "rgGames",
    "map_running",
  ].forEach((key) => {
    if (key in candidate) {
      collectRunningAppStates(candidate[key], target, assumeRunning, visited);
    }
  });
};

const readRunningGameAppId = async (): Promise<number | null> => {
  const snapshot: RunningAppSnapshot = {
    started: new Set<number>(),
    launching: new Set<number>(),
  };
  const steamApps = (window as any)?.SteamClient?.Apps;
  const appStore = (window as any)?.appStore;

  const methodSources: Array<{ owner: any; method: string; assumeRunning: boolean }> = [
    { owner: steamApps, method: "GetRunningApps", assumeRunning: true },
    { owner: steamApps, method: "GetRunningAppList", assumeRunning: true },
    { owner: steamApps, method: "GetAppsRunning", assumeRunning: true },
    { owner: steamApps, method: "GetCurrentlyRunningApp", assumeRunning: true },
    { owner: appStore, method: "GetRunningApps", assumeRunning: true },
    { owner: appStore, method: "GetCurrentlyRunningApp", assumeRunning: true },
  ];

  for (const source of methodSources) {
    const fn = source.owner?.[source.method];
    if (typeof fn !== "function") {
      continue;
    }
    try {
      const result = await Promise.resolve(fn.call(source.owner));
      collectRunningAppStates(result, snapshot, source.assumeRunning);
    } catch (_ignored) {
      // no-op
    }
  }

  [
    steamApps?.m_mapRunningApps,
    steamApps?.m_runningApps,
    steamApps?.runningApps,
    appStore?.m_mapRunningApps,
    appStore?.m_runningApps,
    appStore?.runningApps,
    (Router as any)?.WindowStore?.m_mapRunningApps,
    (Router as any)?.WindowStore?.m_runningApps,
    (Router as any)?.WindowStore?.runningApps,
    (window as any).SteamUIStore?.RunningApps,
    (window as any).SteamUIStore?.MainRunningApp,
    (Router as any)?.MainRunningApp,
    (Router as any)?.RunningApp,
  ].forEach((value) => collectRunningAppStates(value, snapshot, true));

  const mode = getLaunchStopModeRuntime();
  if (mode === "game_started") {
    const startedOnlyMethods: Array<{ owner: any; method: string }> = [
      { owner: steamApps, method: "GetCurrentGameID" },
      { owner: steamApps, method: "GetRunningGameID" },
      { owner: appStore, method: "GetCurrentGameID" },
      { owner: appStore, method: "GetRunningGameID" },
    ];
    for (const source of startedOnlyMethods) {
      const fn = source.owner?.[source.method];
      if (typeof fn !== "function") {
        continue;
      }
      try {
        const directAppId = extractAppId(await Promise.resolve(fn.call(source.owner)));
        if (directAppId && isEligibleRunningAppId(directAppId)) {
          snapshot.started.add(directAppId);
        }
      } catch (_ignored) {
        // no-op
      }
    }
  }

  const now = Date.now();
  for (const appId of Array.from(launchingAppFirstSeenAtMs.keys())) {
    if (!snapshot.launching.has(appId)) {
      launchingAppFirstSeenAtMs.delete(appId);
    }
  }
  for (const appId of snapshot.launching.values()) {
    if (!launchingAppFirstSeenAtMs.has(appId)) {
      launchingAppFirstSeenAtMs.set(appId, now);
    }
  }

  const ids = new Set<number>(snapshot.started);
  if (mode !== "game_started") {
    for (const appId of snapshot.launching.values()) {
      ids.add(appId);
    }
  } else {
    for (const appId of snapshot.launching.values()) {
      const firstSeen = launchingAppFirstSeenAtMs.get(appId) ?? now;
      if (now - firstSeen >= LAUNCH_FINISH_FALLBACK_MS) {
        ids.add(appId);
      }
    }
  }

  const launchOrRunIds = new Set<number>([
    ...snapshot.started.values(),
    ...snapshot.launching.values(),
  ]);
  const routeAppId = readAppIdFromLocation();
  if (routeAppId && launchOrRunIds.has(routeAppId)) {
    launchActivityAppId = routeAppId;
  } else if (focusedAppId && launchOrRunIds.has(focusedAppId)) {
    launchActivityAppId = focusedAppId;
  } else {
    launchActivityAppId = Array.from(launchOrRunIds.values()).sort((a, b) => a - b)[0] ?? null;
  }

  const routeCheckAppId = routeAppId;
  if (routeCheckAppId && ids.has(routeCheckAppId)) {
    return routeCheckAppId;
  }
  if (focusedAppId && ids.has(focusedAppId)) {
    return focusedAppId;
  }
  const ordered = Array.from(ids.values()).sort((a, b) => a - b);
  return ordered[0] ?? null;
};

const setRunningGameAppId = (next: number | null) => {
  const normalized = next && isEligibleRunningAppId(next) ? next : null;
  if (runningGameAppId === normalized) {
    runningStateInitialized = true;
    return;
  }
  if (normalized !== null && runningStateInitialized) {
    backgroundLaunchHold = {appId: normalized, path: readMainMenuContext().path};
  } else if (normalized === null) {
    backgroundLaunchHold = null;
  }
  runningStateInitialized = true;
  runningGameAppId = normalized;
  refreshMainMenuContext();
  if (shouldBlockRunningPlayback() && playbackState.status === "playing") {
    if (playbackState.appId === GLOBAL_AMBIENT_APP_ID) {
      captureGlobalAmbientResumeSnapshot();
    }
    // Launch stop must not trail a fast-loading game by a fade interval.
    stopPlayback(false, "setRunningGameAppId");
  }
  scheduleAutoPlaybackFromContext();
};

const refreshRunningGameState = async () => {
  if (runningAppRefreshInFlight) {
    return;
  }
  runningAppRefreshInFlight = true;
  try {
    const next = await readRunningGameAppId();
    setRunningGameAppId(next);
  } catch (error) {
    console.error("[ThemeDeck] running game probe failed", error);
  } finally {
    runningAppRefreshInFlight = false;
  }
};

const startRunningGameWatcher = () => {
  if (runningAppPollInterval) {
    return;
  }

  const apps = (window as any)?.SteamClient?.Apps;
  if (!apps) {
    if (!runningAppRetry) {
      runningAppRetry = window.setInterval(() => {
        const retryApps = (window as any)?.SteamClient?.Apps;
        if (!retryApps) {
          return;
        }
        window.clearInterval(runningAppRetry!);
        runningAppRetry = null;
        startRunningGameWatcher();
      }, 2000);
    }
    return;
  }

  const registerMethods = [
    "RegisterForRunningAppsChanged",
    "RegisterForRunningAppChanges",
    "RegisterForAppRunningStateChanged",
    "RegisterForAppRunningStateChange",
    "RegisterForGameActionStart",
    "RegisterForGameActionEnd",
    "RegisterForGameLaunched",
    "RegisterForGameExited",
    "RegisterForAppDetails",
    "RegisterForAppOverviewChanges",
  ];

  registerMethods.forEach((method) => {
    const register = apps?.[method];
    if (typeof register !== "function") {
      return;
    }
    try {
      const token = register.call(apps, () => {
        void refreshRunningGameState();
      });
      const clean = wrapUnsubscribe(token);
      if (clean) {
        runningAppSubscriptions.push(clean);
      }
    } catch (error) {
      console.error("[ThemeDeck] running watcher failed", { method, error });
    }
  });

  runningAppPollInterval = window.setInterval(() => {
    void refreshRunningGameState();
  }, RUNNING_APP_POLL_MS);
  void refreshRunningGameState();
};

const stopRunningGameWatcher = () => {
  runningAppSubscriptions.splice(0).forEach((clean) => {
    try {
      clean();
    } catch (error) {
      console.error("[ThemeDeck] running watcher cleanup failed", error);
    }
  });
  if (runningAppPollInterval) {
    window.clearInterval(runningAppPollInterval);
    runningAppPollInterval = null;
  }
  if (runningAppRetry) {
    window.clearInterval(runningAppRetry);
    runningAppRetry = null;
  }
  runningAppRefreshInFlight = false;
  runningGameAppId = null;
  runningStateInitialized = false;
  backgroundLaunchHold = null;
  launchActivityAppId = null;
  launchingAppFirstSeenAtMs.clear();
};

const resolveLibraryContextMenu = () => {
  try {
    const moduleWithContextMenu = findModuleByExport(
      (candidate: Export) =>
        !!candidate?.toString?.().includes("().LibraryContextMenu"),
      1
    );
    if (moduleWithContextMenu && typeof moduleWithContextMenu === "object") {
      const siblingMatch = Object.values(moduleWithContextMenu).find(
        (sibling: any) =>
          typeof sibling === "function" &&
          !!sibling?.toString?.().includes("navigator:")
      );
      if (typeof siblingMatch === "function") {
        const component = fakeRenderComponent(siblingMatch);
        if (component?.type?.prototype) {
          return component.type;
        }
      }
    }

    // Fallback for older clients or alternative bundles.
    const byChild = findModuleChild((module: any) => {
      if (typeof module !== "object") return;
      for (const prop in module) {
        const value = module[prop];
        if (value?.toString?.().includes?.("().LibraryContextMenu")) {
          return Object.values(module).find(
            (sibling: any) =>
              sibling?.toString?.().includes?.("createElement") &&
              sibling?.toString?.().includes?.("navigator:")
          );
        }
      }
      return;
    });
    const fallback = fakeRenderComponent(byChild);
    return fallback?.type ?? null;
  } catch (error) {
    console.error("[ThemeDeck] unable to resolve context menu", error);
    return null;
  }
};

const extractAppIdFromTree = (node: any): number | null => {
  if (!node) {
    return null;
  }

  const candidate = extractAppId(
    node?.appid,
    node?.overview?.appid,
    node?._owner?.pendingProps?.overview?.appid,
    node?.props?.overview?.appid
  );
  if (candidate) {
    return candidate;
  }

  const children = node?.children ?? node?.props?.children;
  if (!children) return null;
  if (Array.isArray(children)) {
    for (const child of children) {
      const result = extractAppIdFromTree(child);
      if (result) return result;
    }
  } else {
    return extractAppIdFromTree(children);
  }
  return null;
};

const coerceMenuChildren = (children: any): any[] | null => {
  if (!children) return null;
  if (Array.isArray(children)) return children;
  if (Array.isArray(children?.props?.children)) return children.props.children;
  if (Array.isArray(children?.children)) return children.children;
  return null;
};

const collectMenuChildArrays = (
  root: any,
  arrays: any[][] = [],
  seen = new WeakSet<object>()
): any[][] => {
  if (!root) return arrays;
  if (Array.isArray(root)) {
    arrays.push(root);
    root.forEach((child) => collectMenuChildArrays(child, arrays, seen));
    return arrays;
  }
  if (typeof root !== "object") return arrays;
  if (seen.has(root)) return arrays;
  seen.add(root);
  collectMenuChildArrays(root.props?.children, arrays, seen);
  collectMenuChildArrays(root.children, arrays, seen);
  return arrays;
};

const pruneThemeDeckMenu = (children: any) => {
  const list = coerceMenuChildren(children);
  if (!Array.isArray(list)) return;
  const existing = list.findIndex(
    (entry) => entry?.key === "themedeck-change-music"
  );
  if (existing !== -1) {
    list.splice(existing, 1);
  }
};

const insertThemeDeckMenu = (children: any, appId: number) => {
  if (!appId) return;
  const list = coerceMenuChildren(children);
  if (!Array.isArray(list)) return;

  pruneThemeDeckMenu(list);

  const propertiesIdx = list.findIndex((item) =>
    findInReactTree(
      item,
      (node: any) =>
        typeof node?.onSelected === "function" &&
        node.onSelected.toString().includes("AppProperties")
    )
  );

  const menuItem = (
    <MenuItem
      key="themedeck-change-music"
      onSelected={() => {
        const latestAppId =
          extractAppId(appId) ??
          readAppIdFromLocation() ??
          extractAppId(focusedAppId);
        if (!latestAppId) {
          toaster.toast({
            title: "ThemeDeck",
            body: "Couldn't determine current game app id",
          });
          return;
        }
        Navigation.CloseSideMenus?.();
        Navigation.Navigate(`/themedeck/${latestAppId}`);
      }}
    >
      Choose ThemeDeck music...
    </MenuItem>
  );

  if (propertiesIdx >= 0) {
    list.splice(propertiesIdx, 0, menuItem);
  } else {
    list.push(menuItem);
  }
};

const isGameContextMenu = (items: any[]): boolean => {
  if (!items?.length) return false;
  return !!findInReactTree(
    items,
    (node: any) => {
      const onSelected =
        typeof node?.props?.onSelected === "function"
          ? node.props.onSelected
          : typeof node?.onSelected === "function"
            ? node.onSelected
            : null;
      return !!onSelected?.toString?.().includes("launchSource");
    }
  );
};

const isLibraryAppContextMenu = (items: any[]): boolean => {
  if (!items?.length) return false;
  return !!findInReactTree(items, (node: any) => {
    const onSelected =
      typeof node?.props?.onSelected === "function"
        ? node.props.onSelected
        : typeof node?.onSelected === "function"
          ? node.onSelected
          : null;
    if (!onSelected) return false;
    const source = onSelected.toString();
    return (
      source.includes("launchSource") ||
      source.includes("AppProperties") ||
      source.includes("ShowAppProperties") ||
      source.includes("InstallApp") ||
      source.includes("Download")
    );
  });
};

const deriveAppIdFromMenuItems = (
  items: any[] | null,
  fallback: number | null
): number | null => {
  if (!items || !items.length) {
    return fallback ?? null;
  }
  const parent = items.find((entry) => entry?._owner?.pendingProps?.overview?.appid);
  const fromOwner = extractAppId(parent?._owner?.pendingProps?.overview?.appid);
  if (fromOwner) {
    return fromOwner;
  }

  const fromOverview = findInTree(
    items,
    (node) => node?.overview?.appid ?? node?.props?.overview?.appid,
    { walkable: ["props", "children", "_owner", "pendingProps"] }
  );
  const overviewAppId = extractAppId(
    fromOverview?.overview?.appid,
    fromOverview?.props?.overview?.appid
  );
  if (overviewAppId) {
    return overviewAppId;
  }

  const foundAppNode = findInTree(
    items,
    (node) =>
      node?.app?.appid ??
      node?.props?.app?.appid ??
      node?.appid ??
      node?.props?.appid ??
      node?.app_id ??
      node?.props?.app_id,
    { walkable: ["props", "children", "_owner", "pendingProps"] }
  );
  const fromAppNode = extractAppId(
    foundAppNode?.app?.appid,
    foundAppNode?.props?.app?.appid,
    foundAppNode?.appid,
    foundAppNode?.props?.appid,
    foundAppNode?.app_id,
    foundAppNode?.props?.app_id
  );
  if (fromAppNode) {
    return fromAppNode;
  }

  return fallback ?? null;
};

const patchMenuItems = (
  menuItems: any,
  fallbackAppId: number | null
): number | null => {
  const candidates = collectMenuChildArrays(menuItems).filter(
    (entries) => entries.length > 0
  );
  if (!candidates.length) return null;

  const entries =
    candidates.find((candidate) => isGameContextMenu(candidate)) ??
    candidates.find((candidate) => isLibraryAppContextMenu(candidate)) ??
    (fallbackAppId ? candidates.find((candidate) => candidate.length > 1) : null) ??
    (fallbackAppId ? candidates[0] : null);

  if (!entries) {
    return null;
  }
  const derivedAppId = deriveAppIdFromMenuItems(entries, fallbackAppId);
  if (!derivedAppId) return null;
  insertThemeDeckMenu(entries, derivedAppId);
  return derivedAppId;
};

const patchRenderedContextMenu = (
  node: any,
  state: { appId: number | null }
): number | null => {
  const menuItems = node?.props?.children?.[0] ?? node?.props?.children ?? node;
  const fallbackAppId =
    extractAppIdFromTree(node) ??
    state.appId ??
    readAppIdFromLocation() ??
    extractAppId(focusedAppId);
  const patched = patchMenuItems(menuItems, fallbackAppId);
  if (patched) {
    state.appId = patched;
    setContextMenuActiveAppId(patched);
  }
  return patched;
};

const patchContextMenuFocus = () => {
  const MenuComponent = resolveLibraryContextMenu();
  if (!MenuComponent?.prototype) {
    return null;
  }

  const state: { appId: number | null } = { appId: null };

  const patches: {
    outer?: Patch;
    inner?: Patch;
    unmount?: Patch;
  } = {};

  if (typeof MenuComponent.prototype.componentWillUnmount === "function") {
    patches.unmount = afterPatch(
      MenuComponent.prototype,
      "componentWillUnmount",
      () => {
        setContextMenuActiveAppId(null);
      }
    );
  }

  patches.outer = afterPatch(
    MenuComponent.prototype,
    "render",
    (_args: Record<string, unknown>[], component: any) => {
      let appId =
        extractAppId(component?._owner?.pendingProps?.overview?.appid) ?? null;
      if (!appId) {
        const fallback = findInTree(
          component?.props?.children,
          (node) => node?.app?.appid,
          { walkable: ["props", "children"] }
        );
        if (fallback?.app?.appid) {
          appId = extractAppId(fallback.app.appid);
        }
      }
      if (appId) {
        state.appId = appId;
        setContextMenuActiveAppId(appId);
        // Do not broadcast context-menu app focus into playback state.
        // Autoplay should react only to actual game detail routes.
      }

      if (!patches.inner) {
        patches.inner = afterPatch(
          component,
          "type",
          (_innerArgs: Record<string, unknown>[], rendered: any) => {
            const renderedType = rendered?.type;
            if (renderedType?.prototype?.render) {
              afterPatch(
                renderedType.prototype,
                "render",
                (_renderArgs: Record<string, unknown>[], ret2: any) => {
                  const menuItems = ret2?.props?.children?.[0];
                  if (!Array.isArray(menuItems)) return ret2;
                  if (!isGameContextMenu(menuItems)) return ret2;
                  try {
                    pruneThemeDeckMenu(menuItems);
                  } catch (_error) {
                    return ret2;
                  }
                  const fallbackAppId =
                    appId ??
                    readAppIdFromLocation() ??
                    extractAppId(focusedAppId);
                  const resolvedAppId = deriveAppIdFromMenuItems(
                    menuItems,
                    fallbackAppId
                  );
                  if (resolvedAppId) {
                    insertThemeDeckMenu(menuItems, resolvedAppId);
                    state.appId = resolvedAppId;
                    setContextMenuActiveAppId(resolvedAppId);
                  }
                  return ret2;
                }
              );
            } else {
              patchRenderedContextMenu(rendered, state);
            }
            if (renderedType?.prototype?.shouldComponentUpdate) {
              afterPatch(
                renderedType.prototype,
                "shouldComponentUpdate",
                ([nextProps]: any, shouldUpdate: any) => {
                  const menuItems = nextProps?.children;
                  if (!Array.isArray(menuItems)) return shouldUpdate;
                  try {
                    pruneThemeDeckMenu(menuItems);
                  } catch (_error) {
                    return shouldUpdate;
                  }
                  if (shouldUpdate === true) {
                    const fallbackAppId =
                      appId ??
                      state.appId ??
                      readAppIdFromLocation() ??
                      extractAppId(focusedAppId);
                    const resolvedAppId = deriveAppIdFromMenuItems(
                      menuItems,
                      fallbackAppId
                    );
                    if (resolvedAppId) {
                      insertThemeDeckMenu(menuItems, resolvedAppId);
                      state.appId = resolvedAppId;
                      setContextMenuActiveAppId(resolvedAppId);
                    }
                  }
                  return shouldUpdate;
                }
              );
            }
            return rendered;
          }
        );
      } else if (appId) {
        const patched = patchMenuItems(component?.props?.children, appId);
        if (patched) {
          state.appId = patched;
          setContextMenuActiveAppId(patched);
        }
      }

      return component;
    }
  );

  return () => {
    patches.outer?.unpatch();
    patches.inner?.unpatch();
    patches.unmount?.unpatch();
    setContextMenuActiveAppId(null);
  };
};

// Steam's newer client bundles no longer expose the LibraryContextMenu marker.
// Intercept menu creation and wrap only the app menu identified by its behavior.
const patchAppMenuCreation = () => {
  const patches: Patch[] = [];
  const wrapped = new WeakMap<object, any>();
  let active = true;
  try {
    const module = findModuleByExport((candidate: any) =>
      typeof candidate?.prototype?.CreateContextMenuInstance === "function" &&
      typeof candidate?.prototype?.GetVisibleMenus === "function"
    );
    const Manager: any = module && Object.values(module).find((candidate: any) =>
      typeof candidate?.prototype?.CreateContextMenuInstance === "function" &&
      typeof candidate?.prototype?.GetVisibleMenus === "function"
    );
    if (!Manager) return null;
    patches.push(beforePatch(Manager.prototype, "CreateContextMenuInstance", (args: any[]) => {
      const element = args[0];
      if (!element?.props?.overview?.appid || typeof element.type !== "function") return;
      afterPatch(element, "type", (_args: any[], rendered: any) => {
        const Original = rendered?.type;
        if (!active || typeof Original?.prototype?.GetTargetApps !== "function" ||
            typeof Original?.prototype?.BuildManageSubmenu !== "function") return rendered;
        let Wrapped = wrapped.get(Original);
        if (!Wrapped) {
          Wrapped = class extends Original {
            constructor(...args: any[]) {
              super(...args);
              if (Original.toString().includes(".additionalActions")) {
                // Return siblings at the Manage position, before Properties.
                afterPatch(this, "BuildManageSubmenu", (_args: any[], manage: any) => {
                  const appId = extractAppId(this.props?.overview?.appid);
                  if (!active || !appId) return manage;
                  const siblings = [manage];
                  insertThemeDeckMenu(siblings, appId);
                  return siblings;
                });
                return;
              }
              // Resolve Steam's lazily bound render before patching the instance.
              afterPatch(this, "render", (_args: any[], result: any) => {
                if (active) patchMenuItems(result, extractAppId(this.props?.overview?.appid));
                return result;
              });
            }
          };
          wrapped.set(Original, Wrapped);
        }
        return { ...rendered, type: Wrapped };
      });
    }));
  } catch (error) {
    console.error("[ThemeDeck] app menu creation patch failed", error);
  }
  return () => { active = false; patches.reverse().forEach(patch => patch.unpatch()); };
};

const patchShowContextMenu = () => {
  try {
    const [module, _menuFn, exportName] = findModuleDetailsByExport(
      (candidate: Export) => {
        const source = candidate?.toString?.();
        return (
          typeof source === "string" &&
          source.includes("GetContextMenuManagerFromWindow(") &&
          source.includes(".CreateContextMenuInstance(")
        );
      },
      1
    );

    if (!module || !exportName || typeof module[exportName] !== "function") {
      return null;
    }

    const patch = beforePatch(
      module,
      exportName,
      (args: Record<string, unknown>[]) => {
        const children = args?.[0];
        const fallbackAppId =
          readAppIdFromLocation() ??
          extractAppId(contextMenuActiveAppId) ??
          extractAppId(focusedAppId);
        const patchedAppId = patchMenuItems(children, fallbackAppId ?? null);
        if (patchedAppId) {
          setContextMenuActiveAppId(patchedAppId);
        }
      }
    );

    return () => {
      patch?.unpatch();
    };
  } catch (error) {
    console.error("[ThemeDeck] failed to patch showContextMenu", error);
    return null;
  }
};

const injectBridgeIntoRoute = (routePattern: string) =>
  routerHook.addPatch(routePattern, (tree: any) => {
    const routeProps = findInReactTree(tree, (node) => node?.renderFunc);
    if (!routeProps) {
      return tree;
    }

    const handler = createReactTreePatcher(
      [
        (input) =>
          findInReactTree(
            input,
            (x: any) => x?.props?.children?.props?.overview
          )?.props?.children,
      ],
      (_: Array<Record<string, unknown>>, ret?: ReactElement) => {
        const container = findInReactTree(
          ret,
          (x: any) =>
            Array.isArray(x?.props?.children) &&
            typeof x?.props?.className === "string" &&
            x.props.className.includes(appDetailsClasses.InnerContainer)
        );

        if (
          !container ||
          !Array.isArray(container.props.children) ||
          container.props.children.some(
            (child: any) => child?.key === "themedeck-bridge"
          )
        ) {
          return ret;
        }

        container.props.children = [
          ...container.props.children,
          <GameFocusBridge key="themedeck-bridge" />,
        ];

        return ret;
      }
    );

    afterPatch(routeProps, "renderFunc", handler);
    return tree;
  });

const GameFocusBridge = () => {
  const params = useParams<{ appid?: string }>();
  const parsed = params?.appid ? Number.parseInt(params.appid, 10) : NaN;
  const appId = Number.isNaN(parsed) ? null : parsed;

  useEffect(() => {
    activeDetailBridgeCount += 1;
    activeDetailRouteAppId = appId;
    notifyFocus(appId);
    return () => {
      activeDetailBridgeCount = Math.max(0, activeDetailBridgeCount - 1);
      // Route transitions can briefly unmount/remount detail pages; delay clear
      // so a replacement bridge can mount first.
      window.setTimeout(() => {
        if (activeDetailBridgeCount === 0) {
          activeDetailRouteAppId = null;
          notifyFocus(null);
        }
      }, 120);
    };
  }, [appId]);

  return <NowPlayingCard gamePage />;
};

// Keep the compact card in the tile's document (Steam uses multiple windows).
// It is informational: pointer/controller input continues to reach the tile.
const HoverNowPlayingCard = ({ appId, title, paused }: { appId: number; title: string; paused: boolean }) => {
  const [anchor, setAnchor] = useState<{ document: Document; left: number; top: number; width: number; height: number } | null>(null);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      const target = hoveredGameElement;
      let next: typeof anchor = null;
      if (target?.isConnected && hoveredGameAppId === appId &&
          readHoverPlaySetting() && readHoverCardSetting() && isHoverPlaybackRoute() &&
          tileAppIdFromElement(target) === appId) {
        const rect = target.getBoundingClientRect();
        const doc = target.ownerDocument;
        const view = doc.defaultView;
        if (view && rect.width >= 80 && rect.height >= 60 &&
            rect.left >= 0 && rect.top >= 0 && rect.right <= view.innerWidth && rect.bottom <= view.innerHeight &&
            view.getComputedStyle(target).visibility !== "hidden") {
          next = { document: doc, left: rect.left + 4, top: rect.top + 4,
            width: rect.width - 8, height: Math.min(56, rect.height / 2) };
        }
      }
      setAnchor(previous => previous?.document === next?.document && previous?.left === next?.left &&
        previous?.top === next?.top && previous?.width === next?.width && previous?.height === next?.height ? previous : next);
      frame = window.requestAnimationFrame(update);
    };
    update();
    return () => window.cancelAnimationFrame(frame);
  }, [appId]);
  if (!anchor) return null;
  return createPortal(
    <div className="themedeck-hover-now-playing" aria-label={`${paused ? "Paused" : "Now playing"}: ${title}`}
      style={{ position: "fixed", zIndex: 1001, pointerEvents: "none", left: anchor.left, top: anchor.top,
        width: anchor.width, height: anchor.height, boxSizing: "border-box", overflow: "hidden",
        padding: "7px 9px", borderRadius: 5, border: "2px solid #66c0f4", color: "#fff",
        background: "linear-gradient(135deg, rgba(18,23,32,.96), rgba(27,34,47,.92))",
        boxShadow: "0 2px 8px rgba(0,0,0,.35)" }}>
      <style>{`
        @keyframes themedeck-nowplaying-marquee {
          0% { transform: translateX(0); }
          72%, 86%, 100% { transform: translateX(calc(-50% - 6px)); }
        }
      `}</style>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 5,
        fontSize: 9, letterSpacing: ".08em", whiteSpace: "nowrap" }}>
        <span style={{ opacity: .8, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>
          {paused ? "Ⅱ PAUSED" : "♫ NOW PLAYING"}
        </span>
        <span aria-hidden="true" style={{ flexShrink: 0 }}><NowPlayingVisualizer /></span>
      </div>
      <div style={{ marginTop: 3, fontSize: 12, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
        <MarqueeText key={title} text={title} />
      </div>
    </div>, anchor.document.body);
};

const NowPlayingCard = ({gamePage = false}: {gamePage?: boolean}) => {
  const playback = usePlaybackStateValue();
  const appId = playback.appId;
  const [cardSettings] = useNowPlayingCardSettings();
  useBooleanPreference(readHoverCardSetting, persistHoverCardSetting, HOVER_CARD_EVENT);

  const playingTrack = useMemo(() => {
    if (!appId || !cardSettings.enabled) {
      return null;
    }
    if (playback.status !== "playing" || playback.appId !== appId) {
      return null;
    }
    return currentPlayingTrack ?? latestTracksForAutoPlay[appId] ?? null;
  }, [appId, cardSettings.enabled, playback.appId, playback.status, playback.path]);

  const parsedNowPlaying = useMemo(() => {
    if (!playingTrack) {
      return null;
    }
    const sourceName =
      toHumanReadableTrackName(playingTrack.filename || "") ||
      toHumanReadableTrackName(getPathBasename(playingTrack.path));
    const gameName = appId === GLOBAL_AMBIENT_APP_ID ? "Global ambient music" : appId === STORE_TRACK_APP_ID ? "Store music" : appId ? getDisplayName(appId) : "Unknown game";
    const resolved = resolveNowPlayingText(sourceName, gameName);
    return {
      trackName: resolved.trackName,
      albumName: resolved.albumName,
    };
  }, [appId, playingTrack]);

  const anchorStyle = useMemo(() => {
    const baseMargin = 26;
    const style: Record<string, string | number> = {
      position: "fixed",
      zIndex: 1001,
      width: "max-content",
      maxWidth: `${cardSettings.width}px`,
      pointerEvents: "auto",
    };
    if (cardSettings.anchor === "top_left") {
      style.top = `${baseMargin + cardSettings.offsetY}px`;
      style.left = `${baseMargin + cardSettings.offsetX}px`;
    } else if (cardSettings.anchor === "top_right") {
      style.top = `${baseMargin + cardSettings.offsetY}px`;
      style.right = `${baseMargin - cardSettings.offsetX}px`;
    } else if (cardSettings.anchor === "bottom_left") {
      style.bottom = `${baseMargin - cardSettings.offsetY}px`;
      style.left = `${baseMargin + cardSettings.offsetX}px`;
    } else {
      style.bottom = `${baseMargin - cardSettings.offsetY}px`;
      style.right = `${baseMargin - cardSettings.offsetX}px`;
    }
    return style;
  }, [cardSettings.anchor, cardSettings.offsetX, cardSettings.offsetY, cardSettings.width]);

  const marqueeBaseStyle: Record<string, string | number> = {
    width: "100%",
    overflow: "hidden",
    whiteSpace: "nowrap",
    textOverflow: "ellipsis",
  };

  if (!parsedNowPlaying || (gamePage ? playback.appId !== activeDetailRouteAppId : ((playback.appId ?? 0) > 0 && !(readHoverPlaySetting() && readHoverCardSetting() && isHoverPlaybackRoute())))) {
    return null;
  }

  if (!gamePage && appId && appId > 0) {
    return <HoverNowPlayingCard appId={appId} title={parsedNowPlaying.trackName} paused={!!playback.paused} />;
  }

  return (
    <Focusable flow-children="column" style={anchorStyle}>
      <style>{`
        @keyframes themedeck-nowplaying-marquee {
          0% { transform: translateX(0); }
          72%, 86% { transform: translateX(calc(-50% - 6px)); }
          100% { transform: translateX(calc(-50% - 6px)); }
        }
      `}</style>
      <div
        style={{
          padding: "0.62rem 0.8rem 0.66rem 0.8rem",
          borderRadius: "0.75rem",
          border: "1px solid rgba(140, 192, 255, 0.5)",
          background:
            "linear-gradient(150deg, rgba(27,34,47,0.92) 0%, rgba(18,23,32,0.9) 100%)",
          boxShadow: "0 8px 26px rgba(0,0,0,0.44)",
          backdropFilter: "blur(8px)",
        }}
      >
        <div
          style={{
            fontSize: "0.66rem",
            letterSpacing: "0.08em",
            opacity: 0.75,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.5rem",
          }}
        >
          <span style={{ display: "inline-grid", whiteSpace: "nowrap" }}>
            <span aria-hidden="true" style={{ gridArea: "1 / 1", visibility: "hidden" }}>NOW PLAYING</span>
            <span style={{ gridArea: "1 / 1" }}>{playback.paused ? "PAUSED" : "NOW PLAYING"}</span>
          </span>
          <NowPlayingVisualizer />
        </div>
        <div style={{ ...marqueeBaseStyle, marginTop: "0.14rem", fontSize: "0.96rem", fontWeight: 700 }}>
          <MarqueeText text={parsedNowPlaying.trackName} />
        </div>
        <div style={{ ...marqueeBaseStyle, paddingRight: 28, boxSizing: "border-box", marginTop: "0.1rem", fontSize: "0.77rem", opacity: 0.84 }}>
          <MarqueeText text={parsedNowPlaying.albumName} />
        </div>
        <PlaylistPlaybackControls />
      </div>
    </Focusable>
  );
};

const formatRemaining = (seconds: number) => {
  if (!Number.isFinite(seconds)) return "—";
  const remaining = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`;
};
const PlaylistPlaybackControls = () => {
  const playback = usePlaybackStateValue();
  const [remaining, setRemaining] = useState("—");
  useEffect(() => {
    const tick = () => {
      const audio = sharedAudio;
      setRemaining(audio && Number.isFinite(audio.duration) ? formatRemaining(audio.duration - audio.currentTime) : "—");
    };
    tick(); const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [playback.path]);
  const footerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const footer = footerRef.current;
    const doc = footer?.ownerDocument;
    if (!footer || !doc) return;
    let returnTarget: HTMLElement | null = null;
    let lastPlaybackButton: HTMLElement | null = null;
    const navigate = (raw: Event) => {
      const event = raw as CustomEvent<{button: number}>;
      const target = event.target as HTMLElement;
      if (!target || !doc.contains(target)) return;
      const inside = footer.contains(target);
      const focus = (element: HTMLElement | null | undefined) => {
        if (!element) return;
        event.preventDefault(); event.stopImmediatePropagation(); element.focus();
      };
      if (inside) {
        const gear = footer.querySelector<HTMLElement>('[aria-label="Choose ThemeDeck music"]');
        const pause = footer.querySelector<HTMLElement>('[aria-label="Pause music"], [aria-label="Play music"]');
        const controls = Array.from(footer.querySelectorAll<HTMLButtonElement>('button')).filter(button => !button.disabled);
        const current = target.closest<HTMLElement>('button');
        const index = controls.indexOf(current as HTMLButtonElement);
        if (event.detail.button === GamepadButton.DIR_LEFT || event.detail.button === GamepadButton.DIR_RIGHT) {
          const direction = event.detail.button === GamepadButton.DIR_RIGHT ? 1 : -1;
          focus(controls[Math.max(0, Math.min(controls.length - 1, index + direction))]);
          return;
        }
        if (event.detail.button === GamepadButton.DIR_UP) {
          if (current !== gear) lastPlaybackButton = current;
          focus(gear);
          return;
        }
        if (event.detail.button === GamepadButton.DIR_DOWN && current === gear) {
          focus(lastPlaybackButton?.isConnected && !(lastPlaybackButton as HTMLButtonElement).disabled ? lastPlaybackButton : pause);
          return;
        }
      }
      if (inside && (event.detail.button === GamepadButton.CANCEL || event.detail.button === GamepadButton.DIR_DOWN)) {
        const destination = returnTarget?.isConnected ? returnTarget : findPlay();
        if (destination) { event.preventDefault(); event.stopImmediatePropagation(); destination.focus(); }
        return;
      }
      if (inside || event.detail.button !== GamepadButton.DIR_UP) return;
      const play = findPlay();
      // Only bridge the game's main action row; leave menus and other page rows alone.
      if (!play || Math.abs(target.getBoundingClientRect().top - play.getBoundingClientRect().top) > 55) return;
      const pause = footer.querySelector<HTMLElement>('[aria-label="Pause music"], [aria-label="Play music"]');
      if (pause) { returnTarget = target; event.preventDefault(); event.stopImmediatePropagation(); pause.focus(); }
    };
    const findPlay = () => Array.from(doc.querySelectorAll<HTMLElement>('button,[role="button"]')).find(element =>
      /^(Play|Resume|Stream|Install)$/.test(element.textContent?.trim() ?? "") && !footer.contains(element)) ?? null;
    const controller = (window as any).FocusNavController;
    const registration = controller?.SetCatchAllGamepadInput?.((button: number, down: boolean) => {
      if (!down || controller.GetActiveNavTree?.()?.id !== "GamepadUI_Full_Root") return false;
      let handled = false;
      navigate({ target: doc.activeElement, detail: {button}, preventDefault: () => { handled = true; }, stopImmediatePropagation: () => {} } as unknown as Event);
      return handled;
    });
    return () => registration?.Unregister();
  }, [playback.appId]);
  const list = playback.appId !== null ? playlistForScope(playback.appId) : [];
  const index = list.findIndex(item => item.path === playback.path);
  const style: CSSProperties = { minWidth: 0, width: 24, padding: 0, height: 24, border: "none", borderRadius: "50%", background: "transparent", boxShadow: "none", color: "#e4edf7", fontSize: 11, display: "flex", justifyContent: "center", alignItems: "center", flexShrink: 0 };
  return <div ref={footerRef} className="themedeck-player-footer" style={{display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 5}}>
    <style>{`
      .themedeck-player-footer button { transition: background 120ms, color 120ms; }
      .themedeck-player-footer button:hover,
      .themedeck-player-footer button:focus,
      .themedeck-player-footer button.gpfocus { background: rgba(160,202,255,.18) !important; outline: 1px solid rgba(160,202,255,.65); outline-offset: 0; }
      .themedeck-player-footer button.Disabled { opacity: .3; }
    `}</style>
    <Focusable flow-children="row" style={{display: "flex", alignItems: "center", gap: 2}}>
      <ControllerButton onCancel={() => Navigation.NavigateBack()} aria-label="Previous track" title="Previous track" style={style} disabled={list.length < 2} onClick={() => void movePlaylist(-1)}><FaStepBackward /></ControllerButton>
      <ControllerButton onCancel={() => Navigation.NavigateBack()} aria-label={playback.paused ? "Play music" : "Pause music"} title={playback.paused ? "Play" : "Pause"} style={{...style, background: "rgba(160,202,255,.09)"}} onClick={() => void toggleCardPlayback()}>{playback.paused ? <FaPlay /> : <FaPause />}</ControllerButton>
      <ControllerButton onCancel={() => Navigation.NavigateBack()} aria-label="Next track" title="Next track" style={style} disabled={list.length < 2} onClick={() => void movePlaylist(1)}><FaStepForward /></ControllerButton>
    </Focusable>
    <Focusable flow-children="column" style={{position: "relative", display: "flex", gap: 7, alignItems: "center", whiteSpace: "nowrap", fontSize: 10, color: "#b5c2d1", fontVariantNumeric: "tabular-nums"}}>
      <ControllerButton aria-label="Choose ThemeDeck music" title="Choose ThemeDeck music" onCancel={() => Navigation.NavigateBack()} style={{...style, position: "absolute", right: 0, bottom: "calc(100% + 2px)", fontSize: 13}} onClick={() => Navigation.Navigate(playback.appId === GLOBAL_AMBIENT_APP_ID ? "/themedeck/global" : playback.appId === STORE_TRACK_APP_ID ? "/themedeck/store" : playback.appId && playback.appId > 0 ? `/themedeck/${playback.appId}` : "/themedeck")}><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 4.5 18 2v6.4l-2-.5V5.8L10 7.3V18c0 2.3-2.4 4-5 4-2.2 0-4-1.4-4-3.2s2-3.3 4.4-3.3c1 0 1.9.2 2.6.6Z" /><path fillRule="evenodd" d="M21.27 13.82 L23.14 14.48 L23.14 17.52 L21.27 18.18 L21.27 18.18 L22.12 19.98 L19.98 22.12 L18.18 21.27 L18.18 21.27 L17.52 23.14 L14.48 23.14 L13.82 21.27 L13.82 21.27 L12.02 22.12 L9.88 19.98 L10.73 18.18 L10.73 18.18 L8.86 17.52 L8.86 14.48 L10.73 13.82 L10.73 13.82 L9.88 12.02 L12.02 9.88 L13.82 10.73 L13.82 10.73 L14.48 8.86 L17.52 8.86 L18.18 10.73 L18.18 10.73 L19.98 9.88 L22.12 12.02 L21.27 13.82 Z M19 16 A3 3 0 1 0 13 16 A3 3 0 1 0 19 16 Z" /></svg></ControllerButton>
      {list.length > 1 && <span style={{opacity: .65}}>{index + 1}/{list.length}</span>}
      <span aria-label="Time remaining" title="Time remaining">−{remaining}</span>
    </Focusable>
  </div>;
};

const PlaylistLoopPointsEditor = ({
  item,
  loopEnabled,
  onSave,
}: {
  item: GameTrack;
  loopEnabled: boolean;
  onSave: (
    path: string,
    loopStart: number | null,
    loopEnd: number | null
  ) => Promise<void>;
}) => {
  const [open, setOpen] = useState(false);
  const [duration, setDuration] = useState<number | null>(null);
  const [probing, setProbing] = useState(false);
  const [saving, setSaving] = useState(false);
  const normalized = normalizeLoopPoints(item.loopStart, item.loopEnd);

  useEffect(() => {
    if (!open || duration !== null) {
      return;
    }
    let cancelled = false;
    let timeoutId = 0;
    const probe = new Audio();
    probe.preload = "metadata";
    setProbing(true);
    timeoutId = window.setTimeout(() => {
      if (!cancelled) {
        setProbing(false);
      }
      probe.removeAttribute("src");
    }, 15000);
    probe.onloadedmetadata = () => {
      const detected = finiteAudioDuration(probe.duration);
      if (!cancelled) {
        if (detected !== null) {
          setDuration(detected);
        }
        setProbing(false);
      }
      window.clearTimeout(timeoutId);
      probe.removeAttribute("src");
    };
    probe.onerror = () => {
      if (!cancelled) {
        setProbing(false);
      }
      window.clearTimeout(timeoutId);
    };
    void resolveAudioUrl(item)
      .then((url) => {
        if (!cancelled) {
          probe.src = url;
        }
      })
      .catch(() => {
        if (!cancelled) {
          setProbing(false);
        }
        window.clearTimeout(timeoutId);
      });
    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      probe.onloadedmetadata = null;
      probe.onerror = null;
      probe.removeAttribute("src");
    };
  }, [open, duration, item.path]);

  const durationMax =
    duration !== null ? Math.max(0.25, Math.floor(duration * 4) / 4) : null;
  const maxSeconds =
    durationMax ?? Math.max(30, Math.ceil((normalized?.loopEnd ?? 30) * 4) / 4);
  const startValue =
    normalized !== null
      ? Math.min(normalized.loopStart, Math.max(0, maxSeconds - 0.25))
      : 0;
  const endValue =
    normalized !== null
      ? Math.min(
          Math.max(normalized.loopEnd, startValue + 0.25),
          maxSeconds
        )
      : Math.min(30, maxSeconds);

  const savePoints = async (
    loopStart: number | null,
    loopEnd: number | null
  ) => {
    if (saving) return;
    setSaving(true);
    try {
      await onSave(item.path, loopStart, loopEnd);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ width: "100%", marginTop: 4 }}>
      <ControllerButton
        onCancel={() => {}}
        onClick={() => setOpen((value) => !value)}
        style={{ minHeight: 28, fontSize: 12, padding: "2px 8px" }}
      >
        {open
          ? "Hide loop points"
          : normalized
            ? `Loop points: ${formatLoopPointSeconds(startValue)}–${formatLoopPointSeconds(endValue)}`
            : "Loop points: off"}
      </ControllerButton>
      {open ? (
        <div
          className="themedeck-compact-settings"
          style={{
            marginTop: 6,
            padding: 8,
            borderRadius: 6,
            background: "rgba(255,255,255,.04)",
          }}
        >
          <ToggleField
            checked={!!normalized}
            label="Loop section"
            description={
              loopEnabled
                ? "Play the intro once, then repeat only this section while Loop playlist is on."
                : "Loop playlist is off, so this section plays once without repeating."
            }
            disabled={saving}
            onChange={(value) => {
              if (!value) {
                void savePoints(null, null);
                return;
              }
              const defaultEnd = durationMax ?? 30;
              void savePoints(0, Math.max(0.25, Math.min(30, defaultEnd)));
            }}
          />
          {normalized ? (
            <>
              <SliderField
                className="themedeck-compact-slider"
                value={startValue}
                label="Loop start"
                min={0}
                max={Math.max(0, maxSeconds - 0.25)}
                step={0.25}
                valueSuffix="s"
                showValue
                disabled={saving}
                onChange={(value) => {
                  const nextStart = Math.max(
                    0,
                    Math.min(
                      Math.floor(value * 4 + 0.5) / 4,
                      Math.max(0, maxSeconds - 0.25)
                    )
                  );
                  const nextEnd = Math.min(
                    maxSeconds,
                    Math.max(endValue, nextStart + 0.25)
                  );
                  if (nextStart < nextEnd) {
                    void savePoints(nextStart, nextEnd);
                  }
                }}
              />
              <SliderField
                className="themedeck-compact-slider"
                value={endValue}
                label="Loop end"
                min={Math.min(maxSeconds, startValue + 0.25)}
                max={maxSeconds}
                step={0.25}
                valueSuffix="s"
                showValue
                disabled={saving}
                onChange={(value) => {
                  const nextEnd = Math.max(
                    startValue + 0.25,
                    Math.min(
                      maxSeconds,
                      Math.floor(value * 4 + 0.5) / 4
                    )
                  );
                  if (nextEnd > startValue) {
                    void savePoints(startValue, nextEnd);
                  }
                }}
              />
            </>
          ) : null}
          <div style={{ fontSize: 12, opacity: 0.75, marginTop: 4 }}>
            {probing
              ? "Reading song length..."
              : duration !== null
                ? `Song length: ${formatLoopPointSeconds(duration)}`
                : "Song length unknown; playback clamps the loop to the song once metadata loads."}
          </div>
        </div>
      ) : null}
    </div>
  );
};

const AssignedPlaylist = ({
  track,
  scope,
  refresh,
  onLoopPointsChange,
}: {
  track: GlobalTrack | null;
  scope: string;
  refresh: () => Promise<void>;
  onLoopPointsChange: (
    path: string,
    loopStart: number | null,
    loopEnd: number | null
  ) => Promise<void>;
}) => {
  const [busy, setBusy] = useState(false);
  const list = track ? [track, ...(track.additionalTracks ?? [])] : [];
  return <PanelSection title={`Assigned songs (${list.length})`}>
    <PanelSectionRow><div>
      <div style={{fontSize: 12, opacity: .7, marginBottom: 6}}>{list.length ? "New songs are added to this playlist. Use the arrows to change playback order." : "No songs yet. Search YouTube to add your first song."}</div>
    </div></PanelSectionRow>
    {list.map((item, i) => <PanelSectionRow key={item.path}><div style={{width: "100%"}}>
      <div style={{width: "100%", display: "flex", alignItems: "center", gap: 8, padding: "4px 0"}}>
        <div title={item.filename} style={{flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 13}}>{i + 1}. {toHumanReadableTrackName(item.filename)}</div>
        {list.length > 1 && <Focusable flow-children="row" style={{display: "flex", gap: 4}} >
          {([-1, 1] as const).map(direction => <ControllerButton key={direction} style={{minWidth: 30, width: 30, height: 28, padding: 0, fontSize: 14}}
            disabled={busy || (direction === -1 ? i === 0 : i === list.length - 1)}
            aria-label={`${direction === -1 ? "Move up" : "Move down"}: ${item.filename}`}
            onClick={async () => {
              setBusy(true);
              try {
                await movePlaylistTrack(scope, item.path, direction);
                window.dispatchEvent(new Event(TRACKS_UPDATED_EVENT));
                await refresh();
              } catch (error) { toaster.toast({title: "ThemeDeck", body: getErrorMessage(error, "Unable to reorder songs")}); }
              finally { setBusy(false); }
            }}>{direction === -1 ? "↑" : "↓"}</ControllerButton>)}
        </Focusable>}
        <ControllerButton style={{minWidth: 64, width: "auto", height: 28, padding: "2px 8px", fontSize: 12}} disabled={busy} onClick={async () => {
          setBusy(true);
          try { await removePlaylistTrack(scope, item.path); handleSongStorageChanged(); await refresh(); }
          catch (error) { toaster.toast({title: "ThemeDeck", body: getErrorMessage(error, "Unable to remove song")}); }
          finally { setBusy(false); }
        }}>Remove</ControllerButton>
      </div>
      <PlaylistLoopPointsEditor
        item={item as GameTrack}
        loopEnabled={track?.loop !== false}
        onSave={onLoopPointsChange}
      />
    </div></PanelSectionRow>)}
  </PanelSection>;
};

const NowPlayingVisualizer = () => {
  const BAR_COUNT = 16;
  const playback = usePlaybackStateValue();
  const [barHeights, setBarHeights] = useState<number[]>(
    () => new Array(BAR_COUNT).fill(0.08)
  );
  useEffect(() => {
    let frame = 0;
    let lastSample = 0;
    let failures = 0;
    let heights = new Array(BAR_COUNT).fill(0.08);
    const tick = (now: number) => {
      frame = window.requestAnimationFrame(tick);
      if (now - lastSample < 1000 / 30) return;
      const elapsed = lastSample ? Math.min(250, now - lastSample) : 1000 / 30;
      lastSample = now;
      let target = new Array(BAR_COUNT).fill(0.08);
      const audio = sharedAudio;
      if (playback.status === "playing" && audio && !audio.paused) {
        try {
          const bundle = ensureVisualizerAnalyser(audio);
          if (bundle?.context.state === "running") {
            bundle.analyser.getByteFrequencyData(bundle.data);
            target = spectrumHeights(bundle.data, bundle.context.sampleRate, bundle.analyser.fftSize, BAR_COUNT);
            failures = 0;
          }
        } catch (error) {
          failures += 1;
          if (failures >= 6) {
            logClient("warning", "visualizer_sampling_recovery", { error: toErrorMessage(error) });
            resetVisualizerGraph(true);
            visualizerRetryAfterMs = Date.now() + 600;
            failures = 0;
          }
        }
      }
      heights = smoothHeights(heights, target, elapsed);
      setBarHeights(heights);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [playback.status]);

  return (
    <div
      style={{
        width: "56px",
        height: "12px",
        display: "flex",
        alignItems: "flex-end",
        gap: "1px",
      }}
    >
      {barHeights.map((heightRatio, i) => (
        <div
          key={i}
          style={{
            width: "2px",
            height: "12px",
            background: `hsla(${Math.round((i / Math.max(1, BAR_COUNT - 1)) * 300)}, 84%, 60%, 0.95)`,
            borderRadius: "1px",
            transform: `scaleY(${Math.max(0.08, Math.min(1, heightRatio))})`,
            transformOrigin: "bottom center",

          }}
        />
      ))}
    </div>
  );
};

const MarqueeText = ({ text }: { text: string }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const measureRef = useRef<HTMLSpanElement | null>(null);
  const [shouldScroll, setShouldScroll] = useState(false);
  const [scrollReady, setScrollReady] = useState(false);

  useEffect(() => {
    const measure = () => {
      const container = containerRef.current;
      const measureNode = measureRef.current;
      if (!container || !measureNode) {
        return;
      }
      const contentWidth = measureNode.getBoundingClientRect().width;
      const containerWidth = container.getBoundingClientRect().width;
      const measuredOverflow = contentWidth > containerWidth + 2;
      const heuristicOverflow = text.length > 34;
      setShouldScroll(measuredOverflow || heuristicOverflow);
    };
    measure();
    const timeoutId = window.setTimeout(measure, 60);
    window.addEventListener("resize", measure);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && containerRef.current) {
      observer = new ResizeObserver(() => {
        measure();
      });
      observer.observe(containerRef.current);
    }
    return () => {
      window.clearTimeout(timeoutId);
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, [text]);

  useEffect(() => {
    if (!shouldScroll) {
      setScrollReady(false);
      return;
    }
    const timeoutId = window.setTimeout(() => {
      setScrollReady(true);
    }, 3000);
    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [shouldScroll, text]);

  if (!shouldScroll || !scrollReady) {
    return (
      <div ref={containerRef} style={{ overflow: "hidden", whiteSpace: "nowrap", position: "relative" }}>
        <span
          ref={measureRef}
          style={{
            position: "absolute",
            visibility: "hidden",
            pointerEvents: "none",
            whiteSpace: "nowrap",
          }}
        >
          {text}
        </span>
        <span>{text}</span>
      </div>
    );
  }

  const durationSeconds = clamp(text.length * 0.28, 8, 24);
  return (
    <div ref={containerRef} style={{ overflow: "hidden", whiteSpace: "nowrap", position: "relative", width: "100%" }}>
      <span
        ref={measureRef}
        style={{
          position: "absolute",
          visibility: "hidden",
          pointerEvents: "none",
          whiteSpace: "nowrap",
        }}
      >
        {text}
      </span>
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "12px",
          minWidth: "max-content",
          animation: `themedeck-nowplaying-marquee ${durationSeconds}s linear infinite`,
          animationPlayState: "running",
          willChange: "transform",
        }}
      >
        <span>{text}</span>
        <span>{text}</span>
      </div>
    </div>
  );
};

const clamp = (value: number, min = 0, max = 1) =>
  Math.min(max, Math.max(min, value));

const LOOP_POINT_PRECISION = 0.25;
const MAX_LOOP_POINT_SECONDS = 24 * 60 * 60;
const LOOP_POINT_TICK_MS = 50;

type LoopPointInterval = { loopStart: number; loopEnd: number };

const normalizeLoopPoints = (
  loopStart: unknown,
  loopEnd: unknown
): LoopPointInterval | null => {
  if (typeof loopStart !== "number" || typeof loopEnd !== "number") {
    return null;
  }
  if (!Number.isFinite(loopStart) || !Number.isFinite(loopEnd)) {
    return null;
  }
  if (loopStart < 0 || loopEnd < 0) {
    return null;
  }
  if (loopStart > MAX_LOOP_POINT_SECONDS || loopEnd > MAX_LOOP_POINT_SECONDS) {
    return null;
  }
  const start =
    Math.floor(loopStart / LOOP_POINT_PRECISION + 0.5) * LOOP_POINT_PRECISION;
  const end =
    Math.floor(loopEnd / LOOP_POINT_PRECISION + 0.5) * LOOP_POINT_PRECISION;
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    end <= start ||
    start > MAX_LOOP_POINT_SECONDS ||
    end > MAX_LOOP_POINT_SECONDS
  ) {
    return null;
  }
  return { loopStart: start, loopEnd: end };
};

const finiteAudioDuration = (duration: unknown): number | null =>
  typeof duration === "number" && Number.isFinite(duration) && duration > 0
    ? duration
    : null;

const resolveLoopPointWindow = (
  loopStart: unknown,
  loopEnd: unknown,
  duration: unknown
): LoopPointInterval | null => {
  const normalized = normalizeLoopPoints(loopStart, loopEnd);
  if (!normalized) {
    return null;
  }
  let { loopStart: start, loopEnd: end } = normalized;
  const total = finiteAudioDuration(duration);
  if (total !== null) {
    if (start >= total) {
      return null;
    }
    end = Math.min(end, total);
    if (start >= end) {
      return null;
    }
  }
  return { loopStart: start, loopEnd: end };
};

type LoopPointDecision =
  | { action: "wait" }
  | { action: "seek"; start: number }
  | {
      action: "disable";
      reason: "loop_disabled" | "no_loop_points" | "invalid_interval";
    };

const getLoopPointDecision = (
  loopStart: unknown,
  loopEnd: unknown,
  loopEnabled: boolean,
  position: number,
  duration: number | null,
  ended: boolean
): LoopPointDecision => {
  if (!loopEnabled) {
    return { action: "disable", reason: "loop_disabled" };
  }
  if (!normalizeLoopPoints(loopStart, loopEnd)) {
    return { action: "disable", reason: "no_loop_points" };
  }
  const window = resolveLoopPointWindow(loopStart, loopEnd, duration);
  if (!window) {
    return { action: "disable", reason: "invalid_interval" };
  }
  if (
    ended ||
    (Number.isFinite(position) && position >= window.loopEnd)
  ) {
    return { action: "seek", start: window.loopStart };
  }
  return { action: "wait" };
};

const formatLoopPointSeconds = (seconds: number): string => {
  const rounded = Math.round(seconds * 4) / 4;
  const text = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
  return `${text}s`;
};

const updatePlaylistTrackLoopPoints = <
  T extends {
    path: string;
    additionalTracks?: T[];
    loopStart?: number;
    loopEnd?: number;
  },
>(
  track: T,
  path: string,
  loopStart: number | null,
  loopEnd: number | null
): T => {
  const clearing = loopStart === null && loopEnd === null;
  const normalized =
    !clearing && loopStart !== null && loopEnd !== null
      ? normalizeLoopPoints(loopStart, loopEnd)
      : null;
  if (!clearing && !normalized) {
    return track;
  }
  const apply = (item: T): T => {
    if (item.path !== path) {
      return item;
    }
    const next = { ...item };
    if (clearing) {
      delete next.loopStart;
      delete next.loopEnd;
    } else if (normalized) {
      next.loopStart = normalized.loopStart;
      next.loopEnd = normalized.loopEnd;
    }
    return next;
  };
  const updated = apply(track);
  return track.additionalTracks
    ? { ...updated, additionalTracks: track.additionalTracks.map(apply) }
    : updated;
};

const formatDuration = (seconds?: number | null) => {
  if (!seconds || seconds <= 0) {
    return "";
  }
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
};

const formatYtDlpVersion = (version?: string | null): string => {
  const text = String(version || "").trim();
  const match = text.match(/^(\d{4})\.(\d{2})\.(\d{2})(.*)$/);
  if (!match) {
    return text;
  }
  const monthNames = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  const monthIndex = Number.parseInt(match[2], 10) - 1;
  const monthName = monthNames[monthIndex];
  if (!monthName) {
    return text;
  }
  return `${match[1]}, ${monthName} ${match[3]}${match[4] || ""}`;
};

const sanitizeYouTubeQuery = (value: string): string => {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[™®©]/g, "")
    .replace(/[^\w\s:'&+.-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
};

const extractYouTubeIdsFromText = (value?: string | null): string[] => {
  const text = String(value || "");
  if (!text) return [];
  const ids = new Set<string>();
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{6,})/g,
    /\[([A-Za-z0-9_-]{6,})\](?=\.[A-Za-z0-9]+$|$)/g,
    /(?:^|[^A-Za-z0-9_-])([A-Za-z0-9_-]{11})(?=\.[A-Za-z0-9]+$|[^A-Za-z0-9_-]|$)/g,
  ];
  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      const candidate = match[1];
      if (candidate) {
        ids.add(candidate);
      }
    }
  }
  return Array.from(ids);
};

const getPathBasename = (value: string): string => {
  const trimmed = String(value || "").replace(/[\\/]+$/, "");
  const match = trimmed.match(/[^\\/]+$/);
  return match ? match[0] : trimmed;
};

const toHumanReadableTrackName = (value: string): string => {
  let text = String(value || "").trim();
  if (!text) {
    return "";
  }
  text = text.replace(/\.[a-z0-9]{2,5}$/i, "");
  text = text.replace(/\s*\[[A-Za-z0-9_-]{6,}\]?$/, "");
  text = text.replace(/\s*\((official|audio|lyrics?|music video|video)\)\s*$/i, "");
  text = text.replace(/_/g, " ");
  text = text.replace(/\s+/g, " ").trim();
  return text;
};

const resolveNowPlayingText = (
  sourceName: string,
  gameName: string
): { trackName: string; albumName: string } => {
  const cleaned = toHumanReadableTrackName(sourceName);
  const defaultAlbum = toHumanReadableTrackName(gameName) || "Unknown album";
  if (!cleaned) {
    return { trackName: "Unknown track", albumName: defaultAlbum };
  }
  const parts = cleaned
    .split(/\s+[-–—]\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    const first = parts[0];
    const rest = parts.slice(1).join(" - ");
    const firstLooksAlbum = /(ost|soundtrack|album|score)/i.test(first);
    const restLooksAlbum = /(ost|soundtrack|album|score)/i.test(rest);
    if (restLooksAlbum && !firstLooksAlbum) {
      return {
        trackName: first || cleaned,
        albumName: rest || defaultAlbum,
      };
    }
    if (firstLooksAlbum && !restLooksAlbum) {
      return {
        trackName: rest || cleaned,
        albumName: first || defaultAlbum,
      };
    }
    return {
      trackName: rest || cleaned,
      albumName: first || defaultAlbum,
    };
  }
  return { trackName: cleaned, albumName: defaultAlbum };
};

const normalizeGlobalTrack = (
  raw: BackendTrack | null | undefined
): GlobalTrack | null => {
  if (!raw?.path) {
    return null;
  }
  const loopPoints = normalizeLoopPoints(raw.loop_start, raw.loop_end);
  return {
    additionalTracks: (raw.additional_tracks ?? []).map(item => normalizeGlobalTrack(item)).filter((item): item is GlobalTrack => !!item),
    path: raw.path,
    filename: raw.filename || getPathBasename(raw.path) || "Global track",
    volume: typeof raw.volume === "number" ? clamp(raw.volume) : 1,
    startOffset:
      typeof raw.start_offset === "number"
        ? clamp(raw.start_offset, 0, 30)
        : 0,
    loop: raw.loop !== false,
    loopStart: loopPoints?.loopStart,
    loopEnd: loopPoints?.loopEnd,
    navidromeId: typeof raw.navidrome_id === "string" ? raw.navidrome_id : undefined,
  };
};

const normalizeTracks = (raw: RawTrackMap | null | undefined, updateShelves = true): TrackMap => {
  const normalized: TrackMap = {};
  if (raw && updateShelves) updateShelfAssignments(raw);
  if (!raw) {
    return normalized;
  }

  for (const [key, track] of Object.entries(raw)) {
    if (!track) continue;
    const idFromKey = Number.parseInt(key, 10);
    const appId = Number.isNaN(idFromKey) ? track.app_id : idFromKey;
    if (appId === undefined || appId === null || Number.isNaN(appId)) continue;

    const loopPoints = normalizeLoopPoints(track.loop_start, track.loop_end);
    normalized[appId] = {
      appId,
      additionalTracks: (track.additional_tracks ?? []).map(item => ({...normalizeGlobalTrack(item)!, additionalTracks: undefined, appId, youtubeId: item.youtube_id, navidromeId: item.navidrome_id})),
      path: track.path,
      filename:
        track.filename ||
        getPathBasename(track.path) ||
        `Track ${appId}`,
      volume:
        typeof track.volume === "number" ? clamp(track.volume) : 1,
      startOffset:
        typeof track.start_offset === "number"
          ? clamp(track.start_offset, 0, 30)
          : 0,
      loop: track.loop !== false,
      loopStart: loopPoints?.loopStart,
      loopEnd: loopPoints?.loopEnd,
      youtubeId: typeof track.youtube_id === "string" ? track.youtube_id : undefined,
      navidromeId: typeof track.navidrome_id === "string" ? track.navidrome_id : undefined,
    };
  }

  return normalized;
};

const getStoreRouteCandidates = (): string[] => {
  const candidates = new Set<string>();
  const pushLocation = (loc?: Location | null) => {
    if (!loc) return;
    const composed = `${loc.pathname || ""}${loc.hash || ""}${loc.search || ""}`
      .trim()
      .toLowerCase();
    if (composed) {
      candidates.add(composed);
    }
    const href = String(loc.href || "").trim().toLowerCase();
    if (href) {
      candidates.add(href);
    }
  };

  try {
    const focusedWindow =
      window.SteamUIStore?.GetFocusedWindowInstance?.() ??
      Router.WindowStore?.GamepadUIMainWindowInstance;
    const browserWindow =
      focusedWindow?.BrowserWindow ??
      Router.WindowStore?.GamepadUIMainWindowInstance?.BrowserWindow;
    pushLocation(browserWindow?.location ?? null);
  } catch {
    // ignore
  }

  pushLocation(window.location);
  try {
    pushLocation(window.top?.location ?? null);
  } catch {
    // ignore cross-origin access
  }

  return Array.from(candidates);
};

const looksLikeStoreSignal = (value: unknown): boolean => {
  if (typeof value !== "string") return false;
  const text = value.toLowerCase();
  return (
    text.includes("/store") ||
    text.includes("#/store") ||
    text.includes("tab=store") ||
    text.includes("storehome") ||
    text.includes("store.steampowered.com") ||
    text.includes("store%2esteampowered%2ecom") ||
    (text.includes("openurl") && text.includes("store"))
  );
};

const looksLikeThemeDeckSignal = (value: unknown): boolean => {
  if (typeof value !== "string") return false;
  const text = value.toLowerCase();
  return (
    text.includes("/themedeck") ||
    text.includes("#/themedeck") ||
    text.includes("%2fthemedeck")
  );
};

const isStoreRoute = (route: string): boolean => {
  const text = (route || "").toLowerCase();
  if (!text) return false;
  const variants = new Set<string>([text]);
  const tryDecode = (value: string) => {
    try {
      const decoded = decodeURIComponent(value);
      if (decoded && decoded !== value) {
        variants.add(decoded);
      }
    } catch {
      // ignore decode issues
    }
  };
  tryDecode(text);
  for (const value of Array.from(variants)) {
    tryDecode(value);
  }
  for (const value of variants) {
    if (looksLikeStoreSignal(value)) {
      return true;
    }
  }
  return false;
};

const detectStoreFromWindowState = (): boolean => {
  const focusedCandidates = [
    (window as any).SteamUIStore?.GetFocusedWindowInstance?.(),
    (Router as any)?.WindowStore?.GetFocusedWindowInstance?.(),
    (Router as any)?.WindowStore?.m_FocusedWindowInstance,
    (Router as any)?.WindowStore?.m_FocusedWindow,
    (Router as any)?.WindowStore,
    (window as any).SteamUIStore,
  ];
  for (const candidate of focusedCandidates) {
    if (!candidate) continue;
    const directValues = [
      candidate?.strTitle,
      candidate?.m_strTitle,
      candidate?.title,
      candidate?.name,
      candidate?.WindowType,
      candidate?.m_eWindowType,
      candidate?.route,
      candidate?.path,
      candidate?.url,
      candidate?.href,
      candidate?.location?.href,
      candidate?.BrowserWindow?.location?.href,
      candidate?.BrowserWindow?.document?.URL,
      candidate?.BrowserWindow?.document?.location?.href,
    ];
    if (directValues.some((value) => looksLikeStoreSignal(value))) {
      return true;
    }
    const queue: unknown[] = [candidate];
    const seen = new WeakSet<object>();
    let scanned = 0;
    while (queue.length && scanned < 250) {
      const next = queue.shift();
      scanned += 1;
      if (!next || typeof next !== "object") {
        continue;
      }
      const objectValue = next as Record<string, unknown>;
      if (seen.has(objectValue)) {
        continue;
      }
      seen.add(objectValue);
      for (const [key, value] of Object.entries(objectValue)) {
        if (
          typeof value === "string" &&
          /url|href|path|route|uri|src|title|name|location/i.test(key) &&
          looksLikeStoreSignal(value)
        ) {
          return true;
        }
        if (value && typeof value === "object") {
          queue.push(value);
        }
      }
    }
  }
  return false;
};

const isThemeDeckRouteActive = (): boolean => {
  const candidates = getStoreRouteCandidates();
  if (candidates.some((route) => looksLikeThemeDeckSignal(route))) {
    return true;
  }
  try {
    const path = getLibraryPath();
    if (looksLikeThemeDeckSignal(path)) {
      return true;
    }
  } catch {
    // ignore
  }
  return false;
};

const isGamepadContextMenuVisible = (): boolean => {
  try {
    const modalClassName = String(
      gamepadContextMenuClasses?.BasicContextMenuModal || ""
    ).trim();
    const activeClassName = String(gamepadContextMenuClasses?.active || "").trim();
    if (!modalClassName) {
      return false;
    }
    const nodes = Array.from(
      document.getElementsByClassName(modalClassName)
    ) as HTMLElement[];
    for (const node of nodes) {
      const style = window.getComputedStyle(node);
      if (
        style.display === "none" ||
        style.visibility === "hidden" ||
        Number(style.opacity || "1") === 0
      ) {
        continue;
      }
      const isMarkedActive =
        (!!activeClassName &&
          (node.classList.contains(activeClassName) ||
            !!node.closest(`.${activeClassName}`))) ||
        node.getAttribute("aria-hidden") === "false";
      if (!isMarkedActive) {
        continue;
      }
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return true;
      }
    }
  } catch (error) {
    console.error("[ThemeDeck] context menu visibility probe failed", error);
  }
  return false;
};

const isStorePathSync = (): boolean => {
  const routerRoute = getStoreRouterRoute();
  if (routerRoute === "non-store") {
    return false;
  }
  if (routerRoute === "store") {
    return true;
  }
  if (getStoreRouteCandidates().some((route) => isStoreRoute(route))) {
    return true;
  }
  if (detectStoreFromWindowState()) {
    return true;
  }
  try {
    const hasStoreFrame =
      document.querySelector(
        "iframe[src*='store.steampowered.com'], webview[src*='store.steampowered.com'], a[href*='store.steampowered.com']"
      ) !== null;
    if (hasStoreFrame) {
      return true;
    }
  } catch {
    // ignore DOM probe failures
  }
  return false;
};

const isStorePath = (): boolean => {
  // A concrete Home/Library/ThemeDeck route wins over retained Store windows
  // and over a storeContextActive value from the previous route.
  if (getStoreRouterRoute() === "non-store") {
    return false;
  }
  return storeContextActive || isStorePathSync();
};

const detectStoreFromTabs = async (): Promise<boolean> => {
  const probeCode = `
    (() => {
      try {
        const href = String(window.location?.href || "").toLowerCase();
        const path = String(window.location?.pathname || "").toLowerCase();
        const hash = String(window.location?.hash || "").toLowerCase();
        const search = String(window.location?.search || "").toLowerCase();
        const full = href + " " + path + " " + hash + " " + search;
        if (full.includes("store.steampowered.com") || full.includes("/store") || full.includes("#/store")) {
          return true;
        }
        const hasStoreFrame = !!document.querySelector("iframe[src*='store.steampowered.com'], webview[src*='store.steampowered.com'], a[href*='store.steampowered.com']");
        if (hasStoreFrame) {
          return true;
        }
        return false;
      } catch {
        return false;
      }
    })();
  `;
  const results = await Promise.all(
    SP_TAB_CANDIDATES.map(async (tab) => {
      let timeoutId: number | null = null;
      try {
        const result = await Promise.race([
          executeInTab(tab, true, probeCode),
          new Promise<null>((resolve) => {
            timeoutId = window.setTimeout(
              () => resolve(null),
              STORE_TAB_PROBE_TIMEOUT_MS
            );
          }),
        ]);
        const value =
          result && typeof result === "object" && "result" in result
            ? (result as { result?: unknown }).result
            : result;
        return value === true || value === "true";
      } catch {
        return false;
      } finally {
        if (timeoutId !== null) {
          window.clearTimeout(timeoutId);
        }
      }
    })
  );
  return results.some(Boolean);
};

const refreshStoreContext = async () => {
  if (autoPlaybackStoreProbeInFlight) {
    return;
  }
  autoPlaybackStoreProbeInFlight = true;
  try {
    const routerRoute = getStoreRouterRoute();
    if (routerRoute === "non-store") {
      if (storeContextActive) {
        storeContextActive = false;
        scheduleAutoPlaybackFromContext();
      }
      return;
    }
    const syncStore = routerRoute === "store" ? true : isStorePathSync();
    const tabStore =
      routerRoute === "unknown" && !syncStore ? await detectStoreFromTabs() : false;
    if (getStoreRouterRoute() === "non-store") {
      if (storeContextActive) {
        storeContextActive = false;
        scheduleAutoPlaybackFromContext();
      }
      return;
    }
    const next = syncStore || tabStore;
    if (next !== storeContextActive) {
      storeContextActive = next;
      scheduleAutoPlaybackFromContext();
    }
  } catch (error) {
    console.error("[ThemeDeck] refresh store context failed", error);
  } finally {
    autoPlaybackStoreProbeInFlight = false;
  }
};

// Keep tile focus separate from detail/menu focus: opening a context menu must
// not accidentally opt users into hover playback.
let hoveredGameAppId: number | null = null;
let hoveredGameElement: Element | null = null;
let stopHoverPlaybackWatcher: (() => void) | null = null;

const getRouterPath = (): string => {
  const candidates: string[] = [];
  const pushInstance = (instance: any) => {
    if (!instance) return;
    const historyPath = instance?.m_history?.location?.pathname;
    if (typeof historyPath === "string" && historyPath) candidates.push(historyPath);
    const browserPath = instance?.BrowserWindow?.location?.pathname;
    if (typeof browserPath === "string" && browserPath) candidates.push(browserPath);
    const locationPath = instance?.LocationPathName;
    if (typeof locationPath === "string" && locationPath) candidates.push(locationPath);
  };
  try { pushInstance(window.SteamUIStore?.GetFocusedWindowInstance?.()); } catch { /* ignore */ }
  try { pushInstance(Router.WindowStore?.GamepadUIMainWindowInstance); } catch { /* ignore */ }
  try { pushInstance((window as any).SteamUIStore?.WindowStore?.GamepadUIMainWindowInstance); } catch { /* ignore */ }
  try { pushInstance((window as any).SteamUIStore?.GetWindowForRunningAppNavigation?.()); } catch { /* ignore */ }
  const libraryPath = getLibraryPath();
  if (libraryPath) candidates.push(libraryPath);
  try {
    const windowPath = window.location?.pathname;
    if (typeof windowPath === "string" && windowPath) candidates.push(windowPath);
  } catch { /* ignore */ }
  // Big Picture's wrapper URL can be "/index.html"; prefer a concrete router route.
  for (const candidate of candidates) {
    if (!/^\/index\.html(?:[?#]|$)/i.test(candidate)) return candidate;
  }
  return candidates[0] || "";
};

const getStoreRouterRoute = (): "store" | "non-store" | "unknown" => {
  // Windows Steam can expose /routes/library/home rather than /library/home.
  const path = getRouterPath()
    .replace(/^\/routes(?=\/)/, "")
    .split(/[?#]/)[0]
    .toLowerCase();
  if (!path || /^\/index\.html(?:\/|$)/.test(path)) {
    return "unknown";
  }
  if (
    /^\/(?:library|home)(?:\/|$)/.test(path) ||
    path === "/themedeck" ||
    path.startsWith("/themedeck/") ||
    looksLikeThemeDeckSignal(path)
  ) {
    return "non-store";
  }
  if (isStoreRoute(path)) {
    return "store";
  }
  return "unknown";
};

const isHoverPlaybackRoute = (): boolean => {
  // Windows Steam can expose /routes/library/home rather than /library/home.
  const path = getRouterPath().replace(/^\/routes(?=\/)/, "");
  // A concrete Home/Library route is authoritative. The broad store probe
  // scans retained windows/links and can report a store while Library is active.
  // Actual Store and ThemeDeck routes cannot match this allowlist.
  return /^\/(?:library|home)(?:\/|$)/.test(path) &&
    !readAppIdFromRouteSignals() && !isThemeDeckRouteActive();
};

const tileAppIdFromElement = (target: Element | null): number | null => {
  // Inspect only the target's ancestry, never sibling tiles in a grid.
  for (let element = target, depth = 0; element && depth < 8; element = element.parentElement, depth++) {
    for (const attribute of ["data-appid", "data-app-id", "data-gameid"]) {
      const id = extractAppId(element.getAttribute(attribute));
      if (id) return id;
    }
    const href = element.getAttribute("href") ?? "";
    const match = href.match(/(?:\/library\/app\/|steam:\/\/(?:rungameid|run)\/)(\d+)/);
    if (match) return extractAppId(match[1]);
    // Steam's React game capsules usually carry the overview on their owner.
    const fiberKey = Object.keys(element).find(key => key.startsWith("__reactFiber$") || key.startsWith("__reactInternalInstance$"));
    let fiber = fiberKey ? (element as any)[fiberKey] : null;
    for (let level = 0; fiber && level < 6; level++, fiber = fiber.return) {
      const props = fiber.memoizedProps;
      const id = extractAppId(props?.overview?.appid, props?.app?.appid, props?.appid, props?.appId);
      if (id) return id;
    }
  }
  return null;
};

const startHoverPlaybackWatcher = () => {
  let pending: number | null = null;
  let candidate: number | null = null;
  let pointerTarget: Element | null = null;
  const documents = new Set<Document>();
  const lastFocused = new Map<Document, Element | null>();
  let lastDiagnostic = "";
  let lastDiagnosticAt = 0;
  const describe = (element: Element | null) => element ? {
    tag: element.tagName,
    classes: String(element.getAttribute("class") || "").slice(0, 200),
    appid: tileAppIdFromElement(element),
  } : null;
  const diagnose = (reason: string, id: number | null) => {
    const snapshot = {
      build: BUILD_ID,
      path: getRouterPath(),
      enabled: readHoverPlaySetting(),
      routeAllowed: isHoverPlaybackRoute(),
      storeSignal: isStorePath(),
      themeDeckSignal: isThemeDeckRouteActive(),
      reason,
      candidate: id,
      selected: hoveredGameAppId,
      hasAssignedTrack: !!(id && latestTracksForAutoPlay[id]),
      detailAppId: readAppIdFromRouteSignals(),
      bridgeAppId: activeDetailBridgeCount > 0 ? activeDetailRouteAppId : null,
      runningBlocked: shouldBlockRunningPlayback(),
      launchAppId: launchActivityAppId,
      playbackAppId: playbackState.appId,
      desktopMode: desktopModeActive,
      documents: Array.from(documents, doc => ({
        path: doc.location?.pathname,
        focused: describe(doc.querySelector(".gpfocus") ?? doc.activeElement),
      })),
      pointer: describe(pointerTarget),
    };
    const key = JSON.stringify(snapshot);
    const now = Date.now();
    // Bound diagnostics even during rapid pointer/controller navigation.
    if ((key !== lastDiagnostic && now - lastDiagnosticAt >= 1000) ||
        now - lastDiagnosticAt >= 15000) {
      lastDiagnostic = key;
      lastDiagnosticAt = now;
      logClient("info", "hover_diagnostic", snapshot);
    }
  };
  const select = (id: number | null) => {
    if (id === candidate) return;
    candidate = id;
    if (pending !== null) window.clearTimeout(pending);
    pending = window.setTimeout(() => {
      pending = null;
      hoveredGameAppId = candidate;
      logClient("info", "hover_selection", {
        appId: hoveredGameAppId,
        path: getRouterPath(),
        hasAssignedTrack: !!(hoveredGameAppId && latestTracksForAutoPlay[hoveredGameAppId]),
      });
      scheduleAutoPlaybackFromContext();
    }, 180);
  };
  const fromEvent = (event: Event) => {
    pointerTarget = event.type === "pointerover" && event.target && (event.target as Element).nodeType === 1
      ? event.target as Element : null;
    refresh();
  };
  const leave = () => { pointerTarget = null; hoveredGameElement = null; select(null); };
  const refresh = () => {
    if (!readHoverPlaySetting() || !isHoverPlaybackRoute()) {
      pointerTarget = null;
      hoveredGameElement = null;
      select(null);
      diagnose("setting_or_route_blocked", null);
      return;
    }
    for (const doc of documents) {
      // Steam controller navigation can move its focus class without DOM focus.
      const focused = doc.querySelector(".gpfocus") ?? doc.activeElement;
      if (lastFocused.has(doc) && lastFocused.get(doc) !== focused) pointerTarget = null;
      lastFocused.set(doc, focused);
      const pointer = pointerTarget?.isConnected ? pointerTarget : null;
      const target = tileAppIdFromElement(pointer) ? pointer : focused;
      const id = tileAppIdFromElement(target);
      if (id) {
        // Prefer the actual capsule artwork over a nested label/icon or a row.
        const capsule = target?.closest('[class*="GameCapsule"], [class*="gamecapsule"], [data-appid], [data-app-id], [data-gameid]');
        const image = capsule?.querySelector("img");
        hoveredGameElement = image && image.getBoundingClientRect().width >= 80 ? image : capsule ?? target;
        select(id); diagnose("tile_detected", id); return;
      }
    }
    hoveredGameElement = null;
    select(null);
    diagnose("no_tile_detected", null);
  };
  const attach = () => {
    const nextDocuments = new Set<Document>();
    try { if (typeof document !== "undefined") nextDocuments.add(document); } catch { /* ignore */ }
    try {
      const focusedDocument = window.SteamUIStore?.GetFocusedWindowInstance?.()?.BrowserWindow?.document;
      if (focusedDocument) nextDocuments.add(focusedDocument);
    } catch { /* ignore */ }
    try {
      const mainDocument = Router.WindowStore?.GamepadUIMainWindowInstance?.BrowserWindow?.document;
      if (mainDocument) nextDocuments.add(mainDocument);
    } catch { /* ignore */ }
    try {
      const mainDocument = (window as any).SteamUIStore?.WindowStore?.GamepadUIMainWindowInstance?.BrowserWindow?.document;
      if (mainDocument) nextDocuments.add(mainDocument);
    } catch { /* ignore */ }
    try {
      const topDocument = window.top?.document;
      if (topDocument) nextDocuments.add(topDocument);
    } catch { /* ignore */ }
    for (const doc of nextDocuments) {
      if (!doc || documents.has(doc)) continue;
      documents.add(doc);
      doc.addEventListener("pointerover", fromEvent, true);
      doc.addEventListener("focusin", fromEvent, true);
      doc.addEventListener("focusout", fromEvent, true);
      doc.addEventListener("gamepadfocus", fromEvent, true);
      doc.addEventListener("pointerleave", leave);
    }
    refresh();
  };
  attach();
  const timer = window.setInterval(attach, 150);
  window.addEventListener(HOVER_PLAY_EVENT, refresh);
  stopHoverPlaybackWatcher = () => {
    window.clearInterval(timer);
    if (pending !== null) window.clearTimeout(pending);
    window.removeEventListener(HOVER_PLAY_EVENT, refresh);
    for (const doc of documents) {
      for (const name of ["pointerover", "focusin", "focusout", "gamepadfocus"]) doc.removeEventListener(name, fromEvent, true);
      doc.removeEventListener("pointerleave", leave);
    }
    hoveredGameAppId = null;
    hoveredGameElement = null;
  };
};

const resolveAutoTrackFromContext = (): GameTrack | null => {
  if (shouldBlockRunningPlayback()) {
    return null;
  }

  // Prefer the mounted game-details bridge app id, but fall back to route/url
  // signals so autoplay still works through remounts/focus transitions.
  const routeSignalAppId = readAppIdFromRouteSignals();
  const bridgeAppId = activeDetailBridgeCount > 0 ? activeDetailRouteAppId : null;
  const effectiveAppId = bridgeAppId ?? routeSignalAppId;

  if (effectiveAppId && readAutoPlaySetting()) {
    const gameTrack = latestTracksForAutoPlay[effectiveAppId];
    if (gameTrack) {
      return gameTrack;
    }
  }

  if (!effectiveAppId && readHoverPlaySetting() && isHoverPlaybackRoute() &&
      hoveredGameAppId && (launchActivityAppId === null || isBackgroundMenuPlaybackAllowed())) {
    const gameTrack = latestTracksForAutoPlay[hoveredGameAppId];
    if (gameTrack) return gameTrack;
  }

  // Never promote global/store ambient while an app launch/run is in progress.
  if (launchActivityAppId !== null && !isBackgroundMenuPlaybackAllowed()) {
    return null;
  }

  const inStore = isStorePath();
  if (inStore && readStoreTrackEnabledSetting() && latestStoreTrackForAutoPlay) {
    return {
      appId: STORE_TRACK_APP_ID,
      path: latestStoreTrackForAutoPlay.path,
      filename: latestStoreTrackForAutoPlay.filename,
      volume: latestStoreTrackForAutoPlay.volume,
      startOffset: latestStoreTrackForAutoPlay.startOffset,
      loop: latestStoreTrackForAutoPlay.loop,
    };
  }
  if (inStore && readAmbientDisableStoreSetting()) {
    return null;
  }

  if (!readGlobalAmbientEnabledSetting()) {
    return null;
  }

  if (!latestGlobalTrackForAutoPlay) {
    return null;
  }

  const currentPath = getLibraryPath();
  if (!currentPath && playbackState.reason === "auto" && playbackState.status === "playing") {
    if (
      playbackState.appId === STORE_TRACK_APP_ID &&
      readStoreTrackEnabledSetting() &&
      latestStoreTrackForAutoPlay
    ) {
      return {
        appId: STORE_TRACK_APP_ID,
        path: latestStoreTrackForAutoPlay.path,
        filename: latestStoreTrackForAutoPlay.filename,
        volume: latestStoreTrackForAutoPlay.volume,
        startOffset: latestStoreTrackForAutoPlay.startOffset,
        loop: latestStoreTrackForAutoPlay.loop,
      };
    }
    if (playbackState.appId === GLOBAL_AMBIENT_APP_ID && latestGlobalTrackForAutoPlay) {
      const resumeTime = getGlobalAmbientResumeTime(latestGlobalTrackForAutoPlay);
      return {
        appId: GLOBAL_AMBIENT_APP_ID,
        path: latestGlobalTrackForAutoPlay.path,
        filename: latestGlobalTrackForAutoPlay.filename,
        volume: latestGlobalTrackForAutoPlay.volume,
        startOffset: latestGlobalTrackForAutoPlay.startOffset,
        loop: latestGlobalTrackForAutoPlay.loop,
        resumeTime,
      };
    }
    if (
      playbackState.appId &&
      playbackState.appId > 0 &&
      (playbackState.appId === activeDetailRouteAppId ||
        playbackState.appId === launchActivityAppId)
    ) {
      const currentGameTrack = latestTracksForAutoPlay[playbackState.appId];
      if (currentGameTrack) {
        return currentGameTrack;
      }
    }
  }

  if (readAmbientDisableStoreSetting() && isStorePath()) {
    return null;
  }

  const resumeTime = getGlobalAmbientResumeTime(latestGlobalTrackForAutoPlay);
  return {
    appId: GLOBAL_AMBIENT_APP_ID,
    path: latestGlobalTrackForAutoPlay.path,
    filename: latestGlobalTrackForAutoPlay.filename,
    volume: latestGlobalTrackForAutoPlay.volume,
    startOffset: latestGlobalTrackForAutoPlay.startOffset,
    loop: latestGlobalTrackForAutoPlay.loop,
    resumeTime,
  };
};

const applyAutoPlaybackFromContext = () => {
  if (systemSuspending) {
    return;
  }
  if (activeDetailBridgeCount > 0 && activeDetailRouteAppId) {
    lastGameDetailContextSeenAtMs = Date.now();
  } else {
    const routeSignalAppId = readAppIdFromRouteSignals();
    if (routeSignalAppId) {
      lastGameDetailContextSeenAtMs = Date.now();
    }
  }

  if (desktopModeActive) {
    if (playbackState.status === "playing") {
      stopPlayback(true, "applyAutoPlaybackFromContext_desktopMode");
    }
    return;
  }

  if (shouldBlockRunningPlayback()) {
    if (playbackState.status === "playing") {
      if (playbackState.appId === GLOBAL_AMBIENT_APP_ID) {
        captureGlobalAmbientResumeSnapshot();
      }
      stopPlayback(true, "applyAutoPlaybackFromContext_runningGame");
    }
    return;
  }

  if (isGamepadContextMenuVisible()) {
    // Do not change autoplay track selection while a context menu is open.
    return;
  }

  const launchSuppressionActive =
    launchActivityAppId !== null &&
    !isBackgroundMenuPlaybackAllowed() &&
    (activeDetailRouteAppId === launchActivityAppId ||
      playbackState.appId === launchActivityAppId ||
      runningGameAppId === launchActivityAppId);

  if (
    launchSuppressionActive &&
    playbackState.status === "playing" &&
    (playbackState.appId === GLOBAL_AMBIENT_APP_ID ||
      playbackState.appId === STORE_TRACK_APP_ID)
  ) {
    if (playbackState.appId === GLOBAL_AMBIENT_APP_ID) {
      captureGlobalAmbientResumeSnapshot();
    }
    stopPlayback(true, "applyAutoPlaybackFromContext_launchSuppression");
    return;
  }

  if (isThemeDeckRouteActive()) {
    if (playbackState.reason === "auto" && playbackState.status === "playing") {
      if (playbackState.appId === GLOBAL_AMBIENT_APP_ID) {
        captureGlobalAmbientResumeSnapshot();
      }
      stopPlayback(true, "applyAutoPlaybackFromContext_themeDeckRoute");
    }
    return;
  }

  const shouldSuppressGlobal =
    !readGlobalAmbientEnabledSetting() ||
    (readAmbientDisableStoreSetting() && isStorePath());
  if (
    shouldSuppressGlobal &&
    playbackState.appId === GLOBAL_AMBIENT_APP_ID &&
    playbackState.status === "playing"
  ) {
    captureGlobalAmbientResumeSnapshot();
    stopPlayback(true, "applyAutoPlaybackFromContext_shouldSuppressGlobal");
    return;
  }
  if (playbackState.reason === "manual") {
    return;
  }

  if (
    launchActivityAppId !== null &&
    !isBackgroundMenuPlaybackAllowed() &&
    playbackState.reason === "auto" &&
    playbackState.status === "playing" &&
    playbackState.appId === launchActivityAppId &&
    playbackState.appId > 0
  ) {
    // During launch transition, keep the currently-playing game track alive.
    return;
  }

  const nextTrack = resolveAutoTrackFromContext();
  if (!nextTrack) {
    const playingAppId =
      typeof playbackState.appId === "number" ? playbackState.appId : null;
    if (
      playbackState.reason === "auto" &&
      playbackState.status === "playing" &&
      playingAppId !== null &&
      playingAppId > 0 &&
      latestTracksForAutoPlay[playingAppId] &&
      Date.now() - lastGameDetailContextSeenAtMs < 220
    ) {
      // Keep the active game track alive through transient route/context gaps.
      return;
    }
    if (playbackState.reason === "auto" && playbackState.status === "playing") {
      if (playbackState.appId === GLOBAL_AMBIENT_APP_ID) {
        captureGlobalAmbientResumeSnapshot();
      }
      stopPlayback(true, "applyAutoPlaybackFromContext_noNextTrack");
    }
    return;
  }

  if (
    playbackState.reason === "auto" &&
    playbackState.status === "playing" &&
    playbackState.appId === GLOBAL_AMBIENT_APP_ID &&
    nextTrack.appId !== GLOBAL_AMBIENT_APP_ID
  ) {
    captureGlobalAmbientResumeSnapshot();
  }

  if (playlistTransition || (userPausedScope === nextTrack.appId && playbackState.appId === nextTrack.appId)) return;
  if (
    playbackState.reason === "auto" &&
    playbackState.status === "playing" &&
    playbackState.appId === nextTrack.appId &&
    playlistForScope(nextTrack.appId).some(item => item.path === currentPlayingTrack?.path) &&
    (USE_BACKEND_PLAYBACK ||
      (!!sharedAudio &&
        !sharedAudio.paused &&
        !sharedAudio.ended &&
        !!(sharedAudio.currentSrc || sharedAudio.src)))
  ) {
    return;
  }
  if (isAmbientOrStoreScope(nextTrack.appId) && externalMediaAudible) {
    return;
  }
  playTrack(nextTrack, "auto");
};

const scheduleAutoPlaybackFromContext = () => {
  if (autoPlaybackTick) {
    window.clearTimeout(autoPlaybackTick);
  }
  autoPlaybackTick = window.setTimeout(() => {
    autoPlaybackTick = null;
    applyAutoPlaybackFromContext();
  }, 0);
};

const refreshAutoPlaybackTrackCache = async () => {
  failedAutoPlaybackPaths.clear();
  if (autoPlaybackTrackRefreshInFlight) {
    return;
  }
  autoPlaybackTrackRefreshInFlight = true;
  try {
    const [trackData, globalData, storeData] = await Promise.all([
      fetchTracks(),
      fetchGlobalTrack(),
      fetchStoreTrack(),
    ]);
    latestTracksForAutoPlay = normalizeTracks(trackData);
    latestGlobalTrackForAutoPlay = normalizeGlobalTrack(globalData);
    latestStoreTrackForAutoPlay = normalizeGlobalTrack(storeData);
    if (sharedAudio && currentPlayingTrack) {
      const appId = currentPlayingTrack.appId;
      const activePath = currentPlayingTrack.path;
      const list = playlistForScope(appId);
      const active =
        list.find((item) => item.path === activePath) ??
        currentPlayingTrack;
      if (playbackState.appId === appId && playbackState.status === "playing") {
        startLoopPointWatcher(active);
      } else {
        sharedAudio.loop = shouldUseNativeAudioLoop(
          appId,
          active,
          sharedAudio.duration
        );
      }
    }
    if (
      !latestGlobalTrackForAutoPlay ||
      (globalAmbientResumeSnapshot &&
        !playlistForScope(GLOBAL_AMBIENT_APP_ID).some(item => item.path === globalAmbientResumeSnapshot?.path))
    ) {
      clearGlobalAmbientResumeSnapshot();
    }
    scheduleAutoPlaybackFromContext();
  } catch (error) {
    console.error("[ThemeDeck] refresh auto playback cache failed", error);
  } finally {
    autoPlaybackTrackRefreshInFlight = false;
  }
};

const refreshMainMenuContext = () => {
  const context = readMainMenuContext();
  const path = context.path;
  if (backgroundLaunchHold && (!context.visible || context.focusedAppId !== 769 ||
      (path && path !== backgroundLaunchHold.path))) {
    backgroundLaunchHold = null;
  }
  const signature = `${context.visible}|${context.focusedAppId}|${!!backgroundLaunchHold}|${readBackgroundMusicSetting()}`;
  if (signature === lastMenuContextSignature) return;
  lastMenuContextSignature = signature;
  logClient("info", "background_music_context", {...context, allowed: isBackgroundMenuPlaybackAllowed(), launchHold: !!backgroundLaunchHold});
  if (shouldBlockRunningPlayback()) {
    playInvocationCounter += 1;
    playInFlightSignature = null;
    if (playbackState.appId === GLOBAL_AMBIENT_APP_ID) captureGlobalAmbientResumeSnapshot();
    stopPlayback(false, "background_music_foreground_change");
  }
  scheduleAutoPlaybackFromContext();
};
const handleBackgroundMusicChanged = () => {
  // Explicitly enabling the setting is an intentional return to menu playback.
  backgroundLaunchHold = null;
  lastMenuContextSignature = "";
  refreshMainMenuContext();
};
const startMainMenuWatcher = () => {
  if (menuContextPoll !== null) return;
  const ui = (window as any).SteamClient?.System?.UI;
  const changed = () => queueMicrotask(refreshMainMenuContext);
  const registrations = [
    () => (window as any).SteamUIStore?.MainWindowVisible?.Subscribe?.(changed),
    () => ui?.RegisterForFocusChangeEvents?.(changed),
  ];
  registrations.forEach(register => {
    try {
      const clean = wrapUnsubscribe(register());
      if (clean) menuContextSubscriptions.push(clean);
    } catch (error) {
      logClient("warning", "background_music_watcher_failed", {error: toErrorMessage(error)});
    }
  });
  menuContextPoll = window.setInterval(refreshMainMenuContext, 250);
  refreshMainMenuContext();
};
const stopMainMenuWatcher = () => {
  menuContextSubscriptions.splice(0).forEach(clean => {try {clean();} catch {}});
  if (menuContextPoll !== null) window.clearInterval(menuContextPoll);
  menuContextPoll = null;
  lastMenuContextSignature = "";
};

const handleLaunchStopModeChanged = () => {
  void refreshRunningGameState();
  scheduleAutoPlaybackFromContext();
};

const handleMasterVolumeChanged = () => {
  applyMasterVolumeToActiveTrack();
  scheduleAutoPlaybackFromContext();
};

const handleVolumeSettingsChanged = () => {
  applyMasterVolumeToActiveTrack();
};

const discardPlaybackResources = (reason: string) => {
  playInvocationCounter += 1;
  playInFlightSignature = null;
  stopPlayback(false, reason);
  resetVisualizerGraph(true);
  visualizerRetryAfterMs = 0;

  const audio = sharedAudio;
  if (audio) {
    try {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      audio.remove();
    } catch (error) {
      logClient("warning", "discard_audio_failed", {
        reason,
        error: toErrorMessage(error),
      });
    }
  }
  if ((window as any).__themedeckSharedAudio === audio) {
    delete (window as any).__themedeckSharedAudio;
  }
  sharedAudio = null;
  clearAudioCache();
};

const handleSystemSuspend = () => {
  systemSuspending = true;
  systemLifecycleGeneration += 1;
  logClient("info", "system_suspend_requested", {
    playbackAppId: playbackState.appId,
    playbackStatus: playbackState.status,
  });
  if (
    playbackState.appId === GLOBAL_AMBIENT_APP_ID &&
    playbackState.status === "playing"
  ) {
    // Sleep is a pause regardless of the normal interruption preference. This
    // preserves the ambient position without counting time spent asleep.
    captureGlobalAmbientResumeSnapshot("pause");
  }
  discardPlaybackResources("system_suspend");
};

const handleSystemResume = async () => {
  const generation = ++systemLifecycleGeneration;
  logClient("info", "system_resume_from_suspend");

  // A suspend callback can be missed during a Steam UI reload. Capture any
  // surviving position before throwing away browser media objects that may no
  // longer be usable after wake.
  if (
    playbackState.appId === GLOBAL_AMBIENT_APP_ID &&
    playbackState.status === "playing"
  ) {
    captureGlobalAmbientResumeSnapshot("pause");
  }
  systemSuspending = true;
  discardPlaybackResources("system_resume_reset");
  systemSuspending = false;
  desktopModeLastCheck = 0;

  await refreshDesktopModeState(true);
  if (generation !== systemLifecycleGeneration || systemSuspending) return;
  await refreshRunningGameState();
  if (generation !== systemLifecycleGeneration || systemSuspending) return;
  await refreshAutoPlaybackTrackCache();
  if (generation !== systemLifecycleGeneration || systemSuspending) return;

  scheduleAutoPlaybackFromContext();
  [350, 1500].forEach((delay) => {
    const timeoutId = window.setTimeout(() => {
      systemResumeRecoveryTimeouts.delete(timeoutId);
      if (generation !== systemLifecycleGeneration || systemSuspending) return;
      void refreshRunningGameState();
      scheduleAutoPlaybackFromContext();
    }, delay);
    systemResumeRecoveryTimeouts.add(timeoutId);
  });
};

const startSystemLifecycleWatcher = () => {
  if (systemLifecycleSubscriptions.length) {
    return;
  }
  const system = (window as any)?.SteamClient?.System;
  const registrations: Array<[string, () => void]> = [
    ["RegisterForOnSuspendRequest", handleSystemSuspend],
    ["RegisterForOnResumeFromSuspend", () => void handleSystemResume()],
  ];
  registrations.forEach(([method, handler]) => {
    const register = system?.[method];
    if (typeof register !== "function") {
      logClient("warning", "system_lifecycle_api_unavailable", { method });
      return;
    }
    try {
      const clean = wrapUnsubscribe(register.call(system, handler));
      if (clean) {
        systemLifecycleSubscriptions.push(clean);
      }
    } catch (error) {
      logClient("warning", "system_lifecycle_registration_failed", {
        method,
        error: toErrorMessage(error),
      });
    }
  });
};

const stopSystemLifecycleWatcher = () => {
  systemLifecycleSubscriptions.splice(0).forEach((clean) => {
    try {
      clean();
    } catch (error) {
      console.error("[ThemeDeck] lifecycle watcher cleanup failed", error);
    }
  });
  systemResumeRecoveryTimeouts.forEach((timeoutId) =>
    window.clearTimeout(timeoutId)
  );
  systemResumeRecoveryTimeouts.clear();
  systemLifecycleGeneration += 1;
  systemSuspending = false;
};

const startAutoPlaybackCoordinator = () => {
  if (autoPlaybackStarted) {
    return;
  }
  autoPlaybackStarted = true;
  ambientInterruptionModeRuntime = readAmbientInterruptionModeSetting();
  mediaInterruptionModeRuntime = readMediaInterruptionModeSetting();
  if (mediaInterruptionModeRuntime !== "off") {
    startExternalMediaObservation();
  }
  launchStopModeRuntime = readLaunchStopModeSetting();
  masterVolumeRuntime = readMasterVolumeSetting() / 100;
  readVolumeModeSetting();
  readScopeVolumeLevelSetting("game");
  readScopeVolumeLevelSetting("ambient");
  readScopeVolumeLevelSetting("store");
  startHoverPlaybackWatcher();
  startSystemLifecycleWatcher();
  startDesktopModeWatcher();
  startRunningGameWatcher();
  startMainMenuWatcher();
  refreshAutoPlaybackTrackCache();
  stopAutoPlaybackSubscription = subscribePlayback(() => {
    scheduleAutoPlaybackFromContext();
  });
  window.addEventListener(HOVER_PLAY_EVENT, scheduleAutoPlaybackFromContext);
  window.addEventListener(AUTO_PLAY_EVENT, scheduleAutoPlaybackFromContext);
  window.addEventListener(
    GLOBAL_AMBIENT_ENABLED_EVENT,
    scheduleAutoPlaybackFromContext
  );
  window.addEventListener(
    STORE_TRACK_ENABLED_EVENT,
    scheduleAutoPlaybackFromContext
  );
  window.addEventListener(
    AMBIENT_DISABLE_STORE_EVENT,
    scheduleAutoPlaybackFromContext
  );
  window.addEventListener(
    AMBIENT_INTERRUPTION_MODE_EVENT,
    scheduleAutoPlaybackFromContext
  );
  window.addEventListener(
    MEDIA_INTERRUPTION_MODE_EVENT,
    handleMediaInterruptionModeChanged
  );
  window.addEventListener(LAUNCH_STOP_MODE_EVENT, handleLaunchStopModeChanged);
  window.addEventListener(BACKGROUND_MUSIC_EVENT, handleBackgroundMusicChanged);
  window.addEventListener(MASTER_VOLUME_EVENT, handleMasterVolumeChanged);
  window.addEventListener(VOLUME_MODE_EVENT, handleVolumeSettingsChanged);
  window.addEventListener(VOLUME_SCOPE_EVENTS.game, handleVolumeSettingsChanged);
  window.addEventListener(VOLUME_SCOPE_EVENTS.ambient, handleVolumeSettingsChanged);
  window.addEventListener(VOLUME_SCOPE_EVENTS.store, handleVolumeSettingsChanged);
  window.addEventListener(TRACKS_UPDATED_EVENT, refreshAutoPlaybackTrackCache);
  refreshStoreContext();
  autoPlaybackRouteInterval = window.setInterval(() => {
    scheduleAutoPlaybackFromContext();
    refreshStoreContext();
  }, 750);
};

const stopAutoPlaybackCoordinator = () => {
  if (!autoPlaybackStarted) {
    return;
  }
  autoPlaybackStarted = false;
  stopHoverPlaybackWatcher?.();
  stopHoverPlaybackWatcher = null;
  stopExternalMediaObservation();
  releaseExternalMediaInterruptionForEnding();
  stopSystemLifecycleWatcher();
  stopRunningGameWatcher();
  stopMainMenuWatcher();
  stopAutoPlaybackSubscription?.();
  stopAutoPlaybackSubscription = null;
  window.removeEventListener(HOVER_PLAY_EVENT, scheduleAutoPlaybackFromContext);
  window.removeEventListener(AUTO_PLAY_EVENT, scheduleAutoPlaybackFromContext);
  window.removeEventListener(
    GLOBAL_AMBIENT_ENABLED_EVENT,
    scheduleAutoPlaybackFromContext
  );
  window.removeEventListener(
    STORE_TRACK_ENABLED_EVENT,
    scheduleAutoPlaybackFromContext
  );
  window.removeEventListener(
    AMBIENT_DISABLE_STORE_EVENT,
    scheduleAutoPlaybackFromContext
  );
  window.removeEventListener(
    AMBIENT_INTERRUPTION_MODE_EVENT,
    scheduleAutoPlaybackFromContext
  );
  window.removeEventListener(
    MEDIA_INTERRUPTION_MODE_EVENT,
    handleMediaInterruptionModeChanged
  );
  window.removeEventListener(
    LAUNCH_STOP_MODE_EVENT,
    handleLaunchStopModeChanged
  );
  window.removeEventListener(BACKGROUND_MUSIC_EVENT, handleBackgroundMusicChanged);
  window.removeEventListener(MASTER_VOLUME_EVENT, handleMasterVolumeChanged);
  window.removeEventListener(VOLUME_MODE_EVENT, handleVolumeSettingsChanged);
  window.removeEventListener(VOLUME_SCOPE_EVENTS.game, handleVolumeSettingsChanged);
  window.removeEventListener(VOLUME_SCOPE_EVENTS.ambient, handleVolumeSettingsChanged);
  window.removeEventListener(VOLUME_SCOPE_EVENTS.store, handleVolumeSettingsChanged);
  window.removeEventListener(TRACKS_UPDATED_EVENT, refreshAutoPlaybackTrackCache);
  stopDesktopModeWatcher();
  if (autoPlaybackRouteInterval) {
    window.clearInterval(autoPlaybackRouteInterval);
    autoPlaybackRouteInterval = null;
  }
  activeDetailRouteAppId = null;
  activeDetailBridgeCount = 0;
  contextMenuActiveAppId = null;
  storeContextActive = false;
};

const useTrackState = (options?: { silent?: boolean }) => {
  const [tracks, setTracks] = useState<TrackMap>({});
  const [globalTrack, setGlobalTrack] = useState<GlobalTrack | null>(null);
  const [storeTrack, setStoreTrack] = useState<StoreTrack | null>(null);
  const [loadingTracks, setLoadingTracks] = useState(true);
  const silent = options?.silent ?? false;

  const refreshTracks = useCallback(async () => {
    try {
      const [trackData, globalData, storeData] = await Promise.all([
        fetchTracks(),
        fetchGlobalTrack(),
        fetchStoreTrack(),
      ]);
      const normalizedTracks = normalizeTracks(trackData);
      const normalizedGlobal = normalizeGlobalTrack(globalData);
      const normalizedStore = normalizeGlobalTrack(storeData);
      setTracks(normalizedTracks);
      setGlobalTrack(normalizedGlobal);
      setStoreTrack(normalizedStore);
      latestTracksForAutoPlay = normalizedTracks;
      latestGlobalTrackForAutoPlay = normalizedGlobal;
      latestStoreTrackForAutoPlay = normalizedStore;
      scheduleAutoPlaybackFromContext();
    } catch (error) {
      console.error("[ThemeDeck] load tracks failed", error);
      if (!silent) {
        toaster.toast({
          title: "ThemeDeck",
          body: "Failed to load saved tracks",
        });
      }
    } finally {
      setLoadingTracks(false);
    }
  }, [silent]);

  useEffect(() => {
    refreshTracks();
  }, [refreshTracks]);

  useEffect(() => {
    const handler = () => {
      clearAudioCache();
      refreshTracks();
    };
    window.addEventListener(TRACKS_UPDATED_EVENT, handler);
    return () =>
      window.removeEventListener(TRACKS_UPDATED_EVENT, handler);
  }, [refreshTracks]);

  return {
    tracks,
    setTracks,
    globalTrack,
    setGlobalTrack,
    storeTrack,
    setStoreTrack,
    loadingTracks,
    refreshTracks,
  };
};

const getDisplayName = (appId: number) => {
  const store = (window as any)?.appStore;
  const overview =
    store?.GetAppOverviewByAppID?.(appId) ||
    store?.GetAppOverviewByGameID?.(appId);
  return (
    overview?.display_name ||
    overview?.localized_name ||
    overview?.name ||
    `App ${appId}`
  );
};

const isInstalledAppOverview = (overview: any): boolean => {
  if (!overview || typeof overview !== "object") {
    return false;
  }
  const explicitFlags = [
    overview.is_installed,
    overview.installed,
    overview.bIsInstalled,
    overview.bInstalled,
    overview.isInstalled,
  ];
  for (const flag of explicitFlags) {
    if (typeof flag === "boolean") {
      return flag;
    }
    if (typeof flag === "number") {
      return flag !== 0;
    }
  }
  const statusValue =
    overview.eAppOwnershipInstalledState ??
    overview.installed_state ??
    overview.install_state ??
    overview.eInstalledState;
  if (typeof statusValue === "number") {
    return statusValue !== 0;
  }
  const stateText = String(
    overview.state ??
      overview.app_state ??
      overview.strAppState ??
      overview.status ??
      overview.m_eAppState ??
      overview.eAppState ??
      ""
  )
    .trim()
    .toLowerCase();
  if (stateText) {
    return (
      stateText.includes("installed") ||
      stateText.includes("ready") ||
      stateText.includes("downloaded") ||
      stateText.includes("cached")
    );
  }
  return false;
};

const getThemeDeckRouteAppId = (pathname?: string): number | null => {
  const path = pathname || window.location.pathname || "";
  const match = path.match(/\/themedeck\/(\d+)/);
  if (!match) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isNaN(parsed) || parsed <= 0 ? null : parsed;
};

const usePlaybackStateValue = () => {
  const [state, setState] = useState<PlaybackState>(playbackState);
  useEffect(() => subscribePlayback(setState), []);
  return state;
};

const useBooleanPreference = (
  readFn: () => boolean,
  persistFn: (value: boolean) => void,
  eventName: string
): [boolean, (value: boolean) => void] => {
  const [value, setValue] = useState<boolean>(() => readFn());

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<boolean>).detail;
      if (typeof detail === "boolean") {
        setValue(detail);
        return;
      }
      setValue(readFn());
    };
    window.addEventListener(eventName, handler as EventListener);
    return () =>
      window.removeEventListener(eventName, handler as EventListener);
  }, [readFn, eventName]);

  const update = useCallback(
    (next: boolean) => {
      setValue(next);
      persistFn(next);
    },
    [persistFn]
  );

  return [value, update];
};

const useBackgroundMusicSetting = (): [boolean, (value: boolean) => void] =>
  useBooleanPreference(readBackgroundMusicSetting, persistBackgroundMusicSetting, BACKGROUND_MUSIC_EVENT);

const useAutoPlaySetting = (): [boolean, (value: boolean) => void] =>
  useBooleanPreference(
    readAutoPlaySetting,
    persistAutoPlaySetting,
    AUTO_PLAY_EVENT
  );

const useIncludeNonSteamSetting = (): [boolean, (value: boolean) => void] =>
  useBooleanPreference(
    readIncludeNonSteamSetting,
    persistIncludeNonSteamSetting,
    INCLUDE_NON_STEAM_EVENT
  );

const useSkipLauncherShortcutsSetting = (): [boolean, (value: boolean) => void] =>
  useBooleanPreference(
    readSkipLauncherShortcutsSetting,
    persistSkipLauncherShortcutsSetting,
    SKIP_LAUNCHER_SHORTCUTS_EVENT
  );

const useAmbientDisableStoreSetting = (): [boolean, (value: boolean) => void] =>
  useBooleanPreference(
    readAmbientDisableStoreSetting,
    persistAmbientDisableStoreSetting,
    AMBIENT_DISABLE_STORE_EVENT
  );

const useGlobalAmbientEnabledSetting = (): [boolean, (value: boolean) => void] =>
  useBooleanPreference(
    readGlobalAmbientEnabledSetting,
    persistGlobalAmbientEnabledSetting,
    GLOBAL_AMBIENT_ENABLED_EVENT
  );

const useStoreTrackEnabledSetting = (): [boolean, (value: boolean) => void] =>
  useBooleanPreference(
    readStoreTrackEnabledSetting,
    persistStoreTrackEnabledSetting,
    STORE_TRACK_ENABLED_EVENT
  );

const useMasterVolumeSetting = (): [number, (value: number) => void] => {
  const [value, setValue] = useState<number>(() => readMasterVolumeSetting());

  useEffect(() => {
    const handler = (event: Event) => {
      const parsed = Number.parseFloat(
        String((event as CustomEvent<number>).detail ?? "")
      );
      setValue(
        Number.isFinite(parsed)
          ? Math.round(clamp(parsed, 1, 100))
          : readMasterVolumeSetting()
      );
    };
    window.addEventListener(MASTER_VOLUME_EVENT, handler as EventListener);
    return () =>
      window.removeEventListener(MASTER_VOLUME_EVENT, handler as EventListener);
  }, []);

  const update = useCallback((next: number) => {
    const normalized = Math.round(clamp(next, 1, 100));
    setValue(normalized);
    persistMasterVolumeSetting(normalized);
    applyMasterVolumeToActiveTrack();
  }, []);

  return [value, update];
};

const useVolumeModeSetting = (): [VolumeMode, (value: VolumeMode) => void] => {
  const [value, setValue] = useState<VolumeMode>(() => readVolumeModeSetting());

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<VolumeMode>).detail;
      setValue(parseVolumeMode(detail));
    };
    window.addEventListener(VOLUME_MODE_EVENT, handler as EventListener);
    return () =>
      window.removeEventListener(VOLUME_MODE_EVENT, handler as EventListener);
  }, []);

  const update = useCallback((next: VolumeMode) => {
    const normalized = parseVolumeMode(next);
    setValue(normalized);
    persistVolumeModeSetting(normalized);
    applyMasterVolumeToActiveTrack();
  }, []);

  return [value, update];
};

const useScopeVolumeLevelSetting = (
  scope: VolumeScope
): [number, (value: number) => void] => {
  const [value, setValue] = useState<number>(() =>
    readScopeVolumeLevelSetting(scope)
  );

  useEffect(() => {
    const eventName = VOLUME_SCOPE_EVENTS[scope];
    const handler = (event: Event) => {
      const parsed = Number.parseFloat(
        String((event as CustomEvent<number>).detail ?? "")
      );
      setValue(
        Number.isFinite(parsed)
          ? Math.round(clamp(parsed, 0, 100))
          : readScopeVolumeLevelSetting(scope)
      );
    };
    window.addEventListener(eventName, handler as EventListener);
    return () =>
      window.removeEventListener(eventName, handler as EventListener);
  }, [scope]);

  const update = useCallback(
    (next: number) => {
      const normalized = Math.round(clamp(next, 0, 100));
      setValue(normalized);
      persistScopeVolumeLevelSetting(scope, normalized);
      applyMasterVolumeToActiveTrack();
    },
    [scope]
  );

  return [value, update];
};

const useAmbientInterruptionModeSetting = (): [
  AmbientInterruptionMode,
  (value: AmbientInterruptionMode) => void
] => {
  const [mode, setMode] = useState<AmbientInterruptionMode>(
    readAmbientInterruptionModeSetting()
  );

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<AmbientInterruptionMode>).detail;
      setMode(parseAmbientInterruptionMode(detail));
    };
    window.addEventListener(
      AMBIENT_INTERRUPTION_MODE_EVENT,
      handler as EventListener
    );
    return () =>
      window.removeEventListener(
        AMBIENT_INTERRUPTION_MODE_EVENT,
        handler as EventListener
      );
  }, []);

  const update = useCallback((value: AmbientInterruptionMode) => {
    const normalized = parseAmbientInterruptionMode(value);
    setMode(normalized);
    if (normalized === "stop") {
      clearGlobalAmbientResumeSnapshot();
    }
    persistAmbientInterruptionModeSetting(normalized);
  }, []);

  return [mode, update];
};

const useMediaInterruptionModeSetting = (): [
  MediaInterruptionMode,
  (value: MediaInterruptionMode) => void
] => {
  const [mode, setMode] = useState<MediaInterruptionMode>(
    readMediaInterruptionModeSetting()
  );

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<MediaInterruptionMode>).detail;
      setMode(parseMediaInterruptionMode(detail));
    };
    window.addEventListener(
      MEDIA_INTERRUPTION_MODE_EVENT,
      handler as EventListener
    );
    return () =>
      window.removeEventListener(
        MEDIA_INTERRUPTION_MODE_EVENT,
        handler as EventListener
      );
  }, []);

  const update = useCallback((value: MediaInterruptionMode) => {
    const normalized = parseMediaInterruptionMode(value);
    setMode(normalized);
    persistMediaInterruptionModeSetting(normalized);
  }, []);

  return [mode, update];
};

const useLaunchStopModeSetting = (): [
  LaunchStopMode,
  (value: LaunchStopMode) => void
] => {
  const [mode, setMode] = useState<LaunchStopMode>(readLaunchStopModeSetting());

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<LaunchStopMode>).detail;
      setMode(parseLaunchStopMode(detail));
    };
    window.addEventListener(LAUNCH_STOP_MODE_EVENT, handler as EventListener);
    return () =>
      window.removeEventListener(LAUNCH_STOP_MODE_EVENT, handler as EventListener);
  }, []);

  const update = useCallback((value: LaunchStopMode) => {
    const normalized = parseLaunchStopMode(value);
    setMode(normalized);
    persistLaunchStopModeSetting(normalized);
  }, []);

  return [mode, update];
};

const useNowPlayingCardSettings = (): [
  NowPlayingCardSettings,
  (next: Partial<NowPlayingCardSettings>) => void
] => {
  const [settings, setSettings] = useState<NowPlayingCardSettings>({
    enabled: readNowPlayingCardEnabledSetting(),
    anchor: readNowPlayingCardAnchorSetting(),
    offsetX: readNowPlayingCardOffsetXSetting(),
    offsetY: readNowPlayingCardOffsetYSetting(),
    width: readNowPlayingCardWidthSetting(),
  });

  useEffect(() => {
    const onEnabled = (event: Event) => {
      const detail = (event as CustomEvent<boolean>).detail;
      setSettings((prev) => ({ ...prev, enabled: typeof detail === "boolean" ? detail : readNowPlayingCardEnabledSetting() }));
    };
    const onAnchor = (event: Event) => {
      const detail = (event as CustomEvent<NowPlayingCardAnchor>).detail;
      setSettings((prev) => ({ ...prev, anchor: parseNowPlayingCardAnchor(detail) }));
    };
    const onOffsetX = (event: Event) => {
      const detail = (event as CustomEvent<number>).detail;
      const parsed = Number(detail);
      setSettings((prev) => ({
        ...prev,
        offsetX: Number.isFinite(parsed) ? clamp(parsed, -300, 300) : prev.offsetX,
      }));
    };
    const onOffsetY = (event: Event) => {
      const detail = (event as CustomEvent<number>).detail;
      const parsed = Number(detail);
      setSettings((prev) => ({
        ...prev,
        offsetY: Number.isFinite(parsed) ? clamp(parsed, -300, 300) : prev.offsetY,
      }));
    };
    const onWidth = (event: Event) => {
      const detail = (event as CustomEvent<number>).detail;
      const parsed = Number(detail);
      setSettings((prev) => ({
        ...prev,
        width: Number.isFinite(parsed) ? clamp(parsed, 220, 620) : prev.width,
      }));
    };
    window.addEventListener(NOW_PLAYING_CARD_ENABLED_EVENT, onEnabled as EventListener);
    window.addEventListener(NOW_PLAYING_CARD_ANCHOR_EVENT, onAnchor as EventListener);
    window.addEventListener(NOW_PLAYING_CARD_OFFSET_X_EVENT, onOffsetX as EventListener);
    window.addEventListener(NOW_PLAYING_CARD_OFFSET_Y_EVENT, onOffsetY as EventListener);
    window.addEventListener(NOW_PLAYING_CARD_WIDTH_EVENT, onWidth as EventListener);
    return () => {
      window.removeEventListener(NOW_PLAYING_CARD_ENABLED_EVENT, onEnabled as EventListener);
      window.removeEventListener(NOW_PLAYING_CARD_ANCHOR_EVENT, onAnchor as EventListener);
      window.removeEventListener(NOW_PLAYING_CARD_OFFSET_X_EVENT, onOffsetX as EventListener);
      window.removeEventListener(NOW_PLAYING_CARD_OFFSET_Y_EVENT, onOffsetY as EventListener);
      window.removeEventListener(NOW_PLAYING_CARD_WIDTH_EVENT, onWidth as EventListener);
    };
  }, []);

  const update = useCallback((next: Partial<NowPlayingCardSettings>) => {
    if (typeof next.enabled === "boolean") {
      persistNowPlayingCardEnabledSetting(next.enabled);
    }
    if (next.anchor) {
      persistNowPlayingCardAnchorSetting(next.anchor);
    }
    if (typeof next.offsetX === "number" && Number.isFinite(next.offsetX)) {
      persistNowPlayingCardOffsetXSetting(next.offsetX);
    }
    if (typeof next.offsetY === "number" && Number.isFinite(next.offsetY)) {
      persistNowPlayingCardOffsetYSetting(next.offsetY);
    }
    if (typeof next.width === "number" && Number.isFinite(next.width)) {
      persistNowPlayingCardWidthSetting(next.width);
    }
  }, []);

  return [settings, update];
};


const Content = () => {
  const {
    tracks,
    setTracks,
    globalTrack,
    setGlobalTrack,
    storeTrack,
    setStoreTrack,
  } = useTrackState();
  const [library, setLibrary] = useState<GameOption[]>([]);
  const [nonSteamShortcuts, setNonSteamShortcuts] = useState<NonSteamShortcut[]>([]);
  const [installedLibraryAppIds, setInstalledLibraryAppIds] = useState<Set<number>>(
    new Set()
  );
  const [includeNonSteam, setIncludeNonSteam] = useIncludeNonSteamSetting();
  const [skipLauncherShortcuts, setSkipLauncherShortcuts] =
    useSkipLauncherShortcutsSetting();
  const [autoPlay, setAutoPlay] = useAutoPlaySetting();
  const [hoverPlay, setHoverPlay] = useBooleanPreference(readHoverPlaySetting, persistHoverPlaySetting, HOVER_PLAY_EVENT);
  const [hoverCard, setHoverCard] = useBooleanPreference(readHoverCardSetting, persistHoverCardSetting, HOVER_CARD_EVENT);
  const [globalAmbientEnabled, setGlobalAmbientEnabled] =
    useGlobalAmbientEnabledSetting();
  const [storeTrackEnabled, setStoreTrackEnabled] = useStoreTrackEnabledSetting();
  const [masterVolume, setMasterVolume] = useMasterVolumeSetting();
  const [volumeMode, setVolumeMode] = useVolumeModeSetting();
  const [gameVolumeLevel, setGameVolumeLevel] =
    useScopeVolumeLevelSetting("game");
  const [ambientVolumeLevel, setAmbientVolumeLevel] =
    useScopeVolumeLevelSetting("ambient");
  const [storeVolumeLevel, setStoreVolumeLevel] =
    useScopeVolumeLevelSetting("store");
  const [ambientDisableStore, setAmbientDisableStore] =
    useAmbientDisableStoreSetting();
  const [ambientInterruptionMode, setAmbientInterruptionMode] =
    useAmbientInterruptionModeSetting();
  const [mediaInterruptionMode, setMediaInterruptionMode] =
    useMediaInterruptionModeSetting();
  const [launchStopMode, setLaunchStopMode] = useLaunchStopModeSetting();
  const [backgroundMusic, setBackgroundMusic] = useBackgroundMusicSetting();
  const [nowPlayingCardSettings, updateNowPlayingCardSettings] =
    useNowPlayingCardSettings();
  const [ytDlpStatus, setYtDlpStatus] = useState<YtDlpStatus>({
    installed: false,
  });
  const [ytDlpBusy, setYtDlpBusy] = useState(false);
  const [firefoxCookiesBusy, setFirefoxCookiesBusy] = useState(false);
  const [errorLogBusy, setErrorLogBusy] = useState<"load" | "copy" | "save" | null>(
    null
  );
  const [errorLogVisible, setErrorLogVisible] = useState(false);
  const [errorLogContent, setErrorLogContent] = useState("");
  const [errorLogStatus, setErrorLogStatus] = useState("");
  const [errorLogSavedPath, setErrorLogSavedPath] = useState("");
  const [bulkAssign, setBulkAssign] = useState<BulkAssignStatus>({
    running: false,
    stopRequested: false,
    total: 0,
    completed: 0,
    assigned: 0,
    skipped: 0,
    failed: 0,
    currentGame: "",
    message: "",
  });
  const bulkAssignStopRequestedRef = useRef(false);
  const bulkAssignRunIdRef = useRef(0);
  const [showMissingGames, setShowMissingGames] = useState(false);
  const [bulkAssignMode, setBulkAssignMode] =
    useState<BulkAssignMode>("all");
  const [resolvedMissingNames, setResolvedMissingNames] = useState<Record<number, string>>(
    {}
  );
  const [failedMissingNameIds, setFailedMissingNameIds] = useState<Record<number, true>>(
    {}
  );
  const missingNameAttemptsRef = useRef<Map<number, number>>(new Map());
  const resolvingMissingNameIdsRef = useRef<Set<number>>(new Set());
  const [missingResolveInFlightCount, setMissingResolveInFlightCount] = useState(0);
  const playback = usePlaybackStateValue();
  const pageRef = useRef<HTMLDivElement | null>(null);
  const getGameName = useCallback(
    (appId: number) => {
      const store = (window as any)?.appStore;
      const overview = store?.GetAppOverviewByAppID?.(appId);
      return (
        overview?.display_name ||
        overview?.localized_name ||
        overview?.name ||
        library.find((game) => game.appid === appId)?.name ||
        nonSteamShortcuts.find((shortcut) => shortcut.appid === appId)?.name ||
        tracks[appId]?.filename ||
        getDisplayName(appId)
      );
    },
    [tracks, library, nonSteamShortcuts]
  );
  const eligibleNonSteamShortcuts = useMemo(
    () =>
      filterNonSteamShortcuts(
        nonSteamShortcuts,
        includeNonSteam,
        skipLauncherShortcuts
      ),
    [includeNonSteam, nonSteamShortcuts, skipLauncherShortcuts]
  );
  const nonSteamSearchNames = useMemo(
    () => buildNonSteamSearchNames(eligibleNonSteamShortcuts),
    [eligibleNonSteamShortcuts]
  );
  const libraryGames = useMemo(() => {
    const seen = new Set<number>();
    const unique: GameOption[] = [];
    for (const game of [...library, ...eligibleNonSteamShortcuts]) {
      if (!game || !Number.isFinite(game.appid) || game.appid <= 0) {
        continue;
      }
      if (seen.has(game.appid)) {
        continue;
      }
      seen.add(game.appid);
      unique.push({ appid: game.appid, name: game.name });
    }
    return unique;
  }, [library, eligibleNonSteamShortcuts]);
  const filteredLibraryGames = useMemo(() => {
    const isInstalled = (appId: number) => installedLibraryAppIds.has(appId);
    if (bulkAssignMode === "installed") {
      return libraryGames.filter((game) => isInstalled(game.appid));
    }
    if (bulkAssignMode === "uninstalled") {
      return libraryGames.filter((game) => !isInstalled(game.appid));
    }
    return libraryGames;
  }, [bulkAssignMode, installedLibraryAppIds, libraryGames]);
  const missingGamesStatus = useMemo(() => {
    const unknownNamePattern = /^App\s+\d+$/i;
    return libraryGames
      .filter((game) => !tracks[game.appid])
      .map((game) => {
        const resolvedName = String(resolvedMissingNames[game.appid] || "").trim();
        const baseName = String(getGameName(game.appid) || game.name || "").trim();
        const fallbackName = resolvedName || baseName;
        const isUnknown = !fallbackName || unknownNamePattern.test(fallbackName);
        const failed = !!failedMissingNameIds[game.appid];
        const status: "resolved" | "pending" | "failed" = isUnknown
          ? failed
            ? "failed"
            : "pending"
          : "resolved";
        const name =
          status === "failed"
            ? "Name unavailable"
            : fallbackName;
        return {
          appid: game.appid,
          name,
          status,
        };
      })
      .sort((a, b) => {
        if (a.status !== b.status) {
          if (a.status === "resolved") return -1;
          if (b.status === "resolved") return 1;
          if (a.status === "failed") return 1;
          if (b.status === "failed") return -1;
        }
        return a.name.localeCompare(b.name);
      });
  }, [libraryGames, tracks, getGameName, resolvedMissingNames, failedMissingNameIds]);

  const missingGamesList = useMemo(
    () => missingGamesStatus.filter((game) => game.status !== "pending"),
    [missingGamesStatus]
  );

  const missingGameNameStats = useMemo(() => {
    const total = missingGamesStatus.length;
    const resolved = missingGamesStatus.filter(
      (game) => game.status === "resolved"
    ).length;
    const failed = missingGamesStatus.filter(
      (game) => game.status === "failed"
    ).length;
    const pending = Math.max(0, total - resolved - failed);
    const processed = resolved + failed;
    const percent = total > 0 ? Math.round((processed / total) * 100) : 100;
    return { total, resolved, failed, pending, processed, percent };
  }, [missingGamesStatus]);

  const unresolvedMissingGameIds = useMemo(() => {
    return missingGamesStatus
      .filter((game) => game.status === "pending")
      .map((game) => game.appid);
  }, [missingGamesStatus]);

  useEffect(() => {
    const activeMissingIds = new Set(
      libraryGames
        .filter((game) => !tracks[game.appid])
        .map((game) => game.appid)
    );

    setResolvedMissingNames((prev) => {
      let changed = false;
      const next: Record<number, string> = {};
      for (const [idRaw, name] of Object.entries(prev)) {
        const appId = Number.parseInt(idRaw, 10);
        if (activeMissingIds.has(appId)) {
          next[appId] = name;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setFailedMissingNameIds((prev) => {
      let changed = false;
      const next: Record<number, true> = {};
      for (const idRaw of Object.keys(prev)) {
        const appId = Number.parseInt(idRaw, 10);
        if (activeMissingIds.has(appId)) {
          next[appId] = true;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });

    for (const appId of Array.from(missingNameAttemptsRef.current.keys())) {
      if (!activeMissingIds.has(appId)) {
        missingNameAttemptsRef.current.delete(appId);
      }
    }
    for (const appId of Array.from(resolvingMissingNameIdsRef.current.values())) {
      if (!activeMissingIds.has(appId)) {
        resolvingMissingNameIdsRef.current.delete(appId);
      }
    }
    setMissingResolveInFlightCount(resolvingMissingNameIdsRef.current.size);
  }, [libraryGames, tracks]);

  useEffect(() => {
    if (!showMissingGames) {
      return;
    }

    let cancelled = false;
    const resolveBatch = async () => {
      if (cancelled) {
        return;
      }
      if (!unresolvedMissingGameIds.length) {
        return;
      }
      const idsToResolve = unresolvedMissingGameIds
        .filter((appId) => !resolvingMissingNameIdsRef.current.has(appId))
        .slice(0, 6);
      if (!idsToResolve.length) {
        return;
      }

      idsToResolve.forEach((appId) => {
        resolvingMissingNameIdsRef.current.add(appId);
      });
      setMissingResolveInFlightCount(resolvingMissingNameIdsRef.current.size);

      try {
        const resolved = await resolveStoreAppNames(idsToResolve);
        if (cancelled || !resolved || typeof resolved !== "object") {
          return;
        }
        const updates: Record<number, string> = {};
        const resolvedIdSet = new Set<number>();
        for (const [idRaw, nameRaw] of Object.entries(resolved)) {
          const appId = Number.parseInt(idRaw, 10);
          const name = String(nameRaw || "").trim();
          if (!Number.isFinite(appId) || appId <= 0 || !name) {
            continue;
          }
          updates[appId] = name;
          resolvedIdSet.add(appId);
          missingNameAttemptsRef.current.delete(appId);
        }

        const failedNow: number[] = [];
        for (const appId of idsToResolve) {
          if (resolvedIdSet.has(appId)) {
            continue;
          }
          const attempts = (missingNameAttemptsRef.current.get(appId) || 0) + 1;
          missingNameAttemptsRef.current.set(appId, attempts);
          if (attempts >= 3) {
            failedNow.push(appId);
            missingNameAttemptsRef.current.delete(appId);
          }
        }

        if (Object.keys(updates).length) {
          setResolvedMissingNames((prev) => ({
            ...prev,
            ...updates,
          }));
        }
        if (Object.keys(updates).length || failedNow.length) {
          setFailedMissingNameIds((prev) => {
            const next = { ...prev };
            for (const appId of Object.keys(updates).map((id) => Number(id))) {
              delete next[appId];
            }
            for (const appId of failedNow) {
              next[appId] = true;
            }
            return next;
          });
        }
      } catch (error) {
        console.error("[ThemeDeck] failed to resolve missing game names", error);
      } finally {
        idsToResolve.forEach((appId) =>
          resolvingMissingNameIdsRef.current.delete(appId)
        );
        setMissingResolveInFlightCount(resolvingMissingNameIdsRef.current.size);
      }
    };

    void resolveBatch();
    const intervalId = window.setInterval(() => {
      void resolveBatch();
    }, 1800);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [showMissingGames, unresolvedMissingGameIds]);
  const loadLibrary = useCallback(async () => {
    try {
      setInstalledLibraryAppIds(new Set());
      const byId = new Map<number, GameOption>();
      const detectedInstalledAppIds = new Set<number>();
      const addEntry = (entry: any, fallbackId?: unknown) => {
        const fallbackAppId = Number.parseInt(String(fallbackId ?? ""), 10);
        let appid = Number.NaN;
        let nameCandidate: string | undefined;

        if (entry && typeof entry === "object") {
          const appidRaw =
            entry?.appid ??
            entry?.app_id ??
            entry?.unAppID ??
            entry?.nAppID ??
            entry?.id ??
            fallbackId;
          appid = Number.parseInt(String(appidRaw ?? ""), 10);
          nameCandidate =
            entry?.display_name ||
            entry?.localized_name ||
            entry?.name ||
            entry?.strTitle ||
            entry?.title;
        } else if (typeof entry === "number" || typeof entry === "bigint") {
          appid = Number(entry);
        } else if (typeof entry === "string") {
          const entryAsId = Number.parseInt(entry, 10);
          if (Number.isFinite(entryAsId) && entryAsId > 0) {
            appid = entryAsId;
          } else if (Number.isFinite(fallbackAppId) && fallbackAppId > 0) {
            appid = fallbackAppId;
            nameCandidate = entry;
          }
        } else if (Number.isFinite(fallbackAppId) && fallbackAppId > 0) {
          appid = fallbackAppId;
        }

        if (!Number.isFinite(appid) || appid <= 0) {
          return;
        }
        if (LIBRARY_EXCLUDED_APP_IDS.has(appid)) {
          return;
        }
        // Non-Steam shortcuts are loaded separately so they follow the
        // "Include non-Steam shortcuts" toggle.
        if (isNonSteamAppId(appid)) {
          return;
        }
        const overview =
          appStore?.GetAppOverviewByAppID?.(appid) ||
          appStore?.GetAppOverviewByGameID?.(appid);
        const appType = Number(overview?.app_type ?? entry?.app_type ?? NaN);
        const isDlc = Number.isFinite(appType) && (appType & (1 << 5)) !== 0;
        if (isDlc) {
          return;
        }
        if (overview?.visible_in_game_list === false) {
          return;
        }
        const installed = isInstalledAppOverview(overview);
        const name = String(
          overview?.display_name ||
            overview?.localized_name ||
            overview?.name ||
            nameCandidate ||
            getDisplayName(appid) ||
            `App ${appid}`
        );
        const existing = byId.get(appid);
        if (!existing || existing.name.startsWith("App ")) {
          byId.set(appid, { appid, name });
        }
        if (installed) {
          detectedInstalledAppIds.add(appid);
        }
      };
      const addCollection = (raw: any) => {
        if (!raw) {
          return;
        }
        if (Array.isArray(raw)) {
          raw.forEach((entry) => addEntry(entry));
          return;
        }
        if (raw instanceof Set) {
          raw.forEach((value) => addEntry(value));
          return;
        }
        if (raw instanceof Map) {
          raw.forEach((value, key) => addEntry(value, key));
          return;
        }
        if (typeof raw === "object") {
          Object.entries(raw).forEach(([key, value]) => addEntry(value, key));
          addEntry(raw);
        }
      };

      const steamApps = (window as any)?.SteamClient?.Apps;
      const appStore = (window as any)?.appStore;
      const bootstrap =
        steamApps?.GetLibraryBootstrapData?.() ??
        appStore?.GetLibraryBootstrapData?.();
      addCollection(bootstrap?.library?.apps);
      addCollection(bootstrap?.apps);
      addCollection(bootstrap?.rgApps);

      addCollection(appStore?.m_mapAppOverview);
      addCollection(appStore?.m_mapAppData);
      addCollection(appStore?.m_mapOwnedApps);
      addCollection(appStore?.m_mapApps);
      addCollection(appStore?.m_rgApps);
      addCollection(appStore?.m_rgAppData);
      addCollection(appStore?.m_rgAppOverviews);
      addCollection(appStore?.m_rgOwnedApps);

      try {
        const ownedResponse = await Promise.resolve(steamApps?.GetOwnedGames?.());
        addCollection(ownedResponse?.apps);
        addCollection(ownedResponse?.rgApps);
        addCollection(ownedResponse?.games);
        addCollection(ownedResponse?.rgGames);
      } catch (_ignored) {
        // no-op
      }

      try {
        const backendLibrary = await getSteamLibraryGames();
        addCollection(backendLibrary?.games);
        const backendInstalledIds = Array.isArray(backendLibrary?.installed_app_ids)
          ? backendLibrary.installed_app_ids
          : [];
        backendInstalledIds.forEach((rawAppId) => {
          const appId = Number.parseInt(String(rawAppId ?? ""), 10);
          if (Number.isFinite(appId) && appId > 0) {
            detectedInstalledAppIds.add(appId);
          }
        });
        logClient("info", "library_backend_scan", {
          games: Array.isArray(backendLibrary?.games) ? backendLibrary.games.length : 0,
          installed: backendInstalledIds.length,
        });
      } catch (error) {
        console.error("[ThemeDeck] backend library scan failed", error);
        logClient("warning", "library_backend_scan_failed", {
          error: getErrorMessage(error, "Unknown library scan error"),
        });
      }

      try {
        const shortcutsResponse = await getNonSteamShortcuts();
        const shortcuts = (shortcutsResponse?.shortcuts || []).filter(
          (shortcut) =>
            Number.isFinite(shortcut?.appid) &&
            isNonSteamAppId(shortcut.appid) &&
            !!String(shortcut?.name || "").trim()
        );
        // Shortcuts point at something already on disk, so treat them as installed.
        shortcuts.forEach((shortcut) => detectedInstalledAppIds.add(shortcut.appid));
        setNonSteamShortcuts(shortcuts);
        logClient("info", "library_non_steam_scan", {
          shortcuts: shortcuts.length,
          launchers: shortcuts.filter((shortcut) => shortcut.launcher).length,
        });
      } catch (error) {
        console.error("[ThemeDeck] non-Steam shortcut scan failed", error);
        logClient("warning", "library_non_steam_scan_failed", {
          error: getErrorMessage(error, "Unknown non-Steam scan error"),
        });
      }

      const games = Array.from(byId.values()).sort((a, b) =>
        a.name.localeCompare(b.name)
      );
      setLibrary(games);
      setInstalledLibraryAppIds(detectedInstalledAppIds);
      console.info("[ThemeDeck] library detection count", games.length);
      logClient("info", "library_detection_count", {
        games: games.length,
        installed: detectedInstalledAppIds.size,
      });
    } catch (error) {
      console.error("[ThemeDeck] library load failed", error);
    }
  }, []);

  useEffect(() => {
    void loadLibrary();
    const intervalId = window.setInterval(() => {
      void loadLibrary();
    }, 5000);
    const timeoutId = window.setTimeout(() => {
      window.clearInterval(intervalId);
    }, 30000);
    return () => {
      window.clearInterval(intervalId);
      window.clearTimeout(timeoutId);
    };
  }, [loadLibrary]);

  const refreshYtDlpStatus = useCallback(async () => {
    try {
      const status = await getYtDlpStatus();
      setYtDlpStatus(status);
    } catch (error) {
      console.error("[ThemeDeck] yt-dlp status failed", error);
    }
  }, []);

  useEffect(() => {
    refreshYtDlpStatus();
  }, [refreshYtDlpStatus]);

  const handleFirefoxCookiesChange = async (enabled: boolean) => {
    if (firefoxCookiesBusy) {
      return;
    }
    const previous = Boolean(ytDlpStatus.firefox_cookies_enabled);
    setFirefoxCookiesBusy(true);
    setYtDlpStatus((current) => ({
      ...current,
      cookies_browser: enabled ? "firefox" : "",
      firefox_cookies_enabled: enabled,
    }));
    try {
      const status = await setYouTubeFirefoxCookies(enabled);
      setYtDlpStatus(status);
    } catch (error) {
      console.error("[ThemeDeck] Firefox cookie setting failed", error);
      setYtDlpStatus((current) => ({
        ...current,
        cookies_browser: previous ? "firefox" : "",
        firefox_cookies_enabled: previous,
      }));
      toaster.toast({
        title: "ThemeDeck",
        body: `Failed to save Firefox cookie setting: ${getErrorMessage(
          error,
          "Unknown settings error"
        )}`,
      });
    } finally {
      setFirefoxCookiesBusy(false);
    }
  };

  const handleUpdateYtDlp = async () => {
    if (ytDlpBusy) {
      return;
    }
    logClient("info", "yt_dlp_update_button_pressed", {
      installed: ytDlpStatus.installed,
      version: ytDlpStatus.version || "",
      source: ytDlpStatus.source || "",
      path: ytDlpStatus.path || "",
    });
    setYtDlpBusy(true);
    toaster.toast({
      title: "ThemeDeck",
      body: "Updating YouTube support (yt-dlp and Deno). This can take a minute.",
    });
    try {
      const status = await updateYtDlp();
      setYtDlpStatus(status);
      logClient("info", "yt_dlp_update_success", {
        version: status.version || "",
        source: status.source || "",
        path: status.path || "",
        denoVersion: status.deno_version || "",
        denoPath: status.deno_path || "",
      });
      toaster.toast({
        title: "ThemeDeck",
        body: `YouTube support ready (yt-dlp ${
          formatYtDlpVersion(status.version) || "latest"
        }, Deno ${status.deno_version || "ready"})`,
      });
    } catch (error) {
      console.error("[ThemeDeck] update yt-dlp failed", error);
      logClient("error", "yt_dlp_update_failed", {
        error: getErrorMessage(error, "Unknown update error"),
      });
      toaster.toast({
        title: "ThemeDeck",
        body: `Failed to update YouTube support: ${getErrorMessage(
          error,
          "Unknown update error"
        )}`,
      });
    } finally {
      setYtDlpBusy(false);
      refreshYtDlpStatus();
    }
  };

  const buildErrorLogMeta = useCallback((): Record<string, unknown> => {
    try {
      return {
        build_id: BUILD_ID,
        build_label: BUILD_LABEL,
        user_agent:
          typeof navigator !== "undefined" ? navigator.userAgent : "",
        platform:
          typeof navigator !== "undefined" ? navigator.platform : "",
        language:
          typeof navigator !== "undefined" ? navigator.language : "",
        route: window.location?.pathname || "",
        hover_play: readHoverPlaySetting(),
        hover_show_now_playing: readHoverCardSetting(),
        auto_play: readAutoPlaySetting(),
        background_music: readBackgroundMusicSetting(),
      };
    } catch (_ignored) {
      return {build_id: BUILD_ID, build_label: BUILD_LABEL};
    }
  }, []);

  const loadErrorLog = useCallback(async (): Promise<ErrorLogResponse | null> => {
    try {
      const result = await getErrorLog(buildErrorLogMeta());
      setErrorLogContent(result?.content || "");
      setErrorLogStatus(
        result?.exists
          ? `Loaded ${result.lines} log lines (${result.bytes} bytes) from ${result.path}.`
          : `No debug log file exists yet at ${result?.path || "the ThemeDeck log path"}.`
      );
      return result;
    } catch (error) {
      console.error("[ThemeDeck] load error log failed", error);
      setErrorLogStatus(
        `Could not load the error log: ${getErrorMessage(
          error,
          "Unknown error"
        )}`
      );
      return null;
    }
  }, [buildErrorLogMeta]);

  const handleToggleErrorLog = async () => {
    if (errorLogBusy) return;
    if (errorLogVisible) {
      setErrorLogVisible(false);
      return;
    }
    setErrorLogBusy("load");
    try {
      const result = await loadErrorLog();
      if (result) {
        setErrorLogVisible(true);
      }
    } finally {
      setErrorLogBusy(null);
    }
  };

  const handleCopyErrorLog = async () => {
    if (errorLogBusy) return;
    setErrorLogBusy("copy");
    try {
      const result = await getErrorLog(buildErrorLogMeta());
      const content = result?.content || "";
      setErrorLogContent(content);
      setErrorLogSavedPath("");
      const copied = content ? await copyTextToClipboard(content) : false;
      if (!copied) {
        setErrorLogVisible(true);
        setErrorLogStatus(
          "Clipboard copy failed. The full log is shown below; use Save full error log to file instead."
        );
        toaster.toast({
          title: "ThemeDeck",
          body: "Clipboard unavailable. The log is shown on screen; save it to a file instead.",
        });
        return;
      }
      setErrorLogStatus(
        `Copied ${result?.lines ?? 0} log lines to the clipboard.`
      );
      toaster.toast({
        title: "ThemeDeck",
        body: "Full error log copied to clipboard.",
      });
    } catch (error) {
      console.error("[ThemeDeck] copy error log failed", error);
      setErrorLogStatus(
        `Could not copy the error log: ${getErrorMessage(
          error,
          "Unknown error"
        )}`
      );
      toaster.toast({
        title: "ThemeDeck",
        body: `Failed to copy error log: ${getErrorMessage(
          error,
          "Unknown error"
        )}`,
      });
    } finally {
      setErrorLogBusy(null);
    }
  };

  const handleSaveErrorLog = async () => {
    if (errorLogBusy) return;
    setErrorLogBusy("save");
    try {
      const result = await exportErrorLog(buildErrorLogMeta());
      const savedPath = result?.exported_path || "";
      setErrorLogContent(result?.content || "");
      setErrorLogSavedPath(savedPath);
      setErrorLogStatus(
        savedPath
          ? `Saved full error log to ${savedPath}`
          : "Error log saved, but no file path was returned."
      );
      toaster.toast({
        title: "ThemeDeck",
        body: savedPath
          ? "Error log saved to file."
          : "Error log saved.",
      });
    } catch (error) {
      console.error("[ThemeDeck] save error log failed", error);
      setErrorLogStatus(
        `Could not save the error log: ${getErrorMessage(
          error,
          "Unknown error"
        )}`
      );
      toaster.toast({
        title: "ThemeDeck",
        body: `Failed to save error log: ${getErrorMessage(
          error,
          "Unknown error"
        )}`,
      });
    } finally {
      setErrorLogBusy(null);
    }
  };

  const handleStopBulkAssign = useCallback(() => {
    if (!bulkAssign.running) {
      return;
    }
    bulkAssignStopRequestedRef.current = true;
    setBulkAssign((prev) => ({
      ...prev,
      stopRequested: true,
      message: "Stopping after current operation...",
    }));
  }, [bulkAssign.running]);

  const handleBulkAssign = useCallback(async (mode: BulkAssignMode) => {
    if (bulkAssign.running || ytDlpBusy) {
      return;
    }
    setBulkAssignMode(mode);
    if (!ytDlpStatus.ready) {
      toaster.toast({title: "ThemeDeck", body: "YouTube support is not ready. Use Update YouTube support first."});
      return;
    }
    if (!libraryGames.length) {
      toaster.toast({
        title: "ThemeDeck",
        body: "No games found in library.",
      });
      return;
    }

    let latestTracks = tracks;
    try {
      latestTracks = normalizeTracks(await fetchTracks());
    } catch (_ignored) {
      // Keep using current in-memory tracks if refresh fails.
    }

    const scopedGames =
      mode === "installed"
        ? libraryGames.filter((game) => installedLibraryAppIds.has(game.appid))
        : mode === "uninstalled"
          ? libraryGames.filter((game) => !installedLibraryAppIds.has(game.appid))
          : libraryGames;

    const allMissingGames = scopedGames.filter(
      (game) => !latestTracks[game.appid]
    );
    if (!allMissingGames.length) {
      const modeLabel =
        mode === "installed"
          ? "installed games"
          : mode === "uninstalled"
            ? "uninstalled games"
            : "library games";
      toaster.toast({
        title: "ThemeDeck",
        body: `No ${modeLabel} are missing assigned music.`,
      });
      return;
    }

    const unknownNamePattern = /^App\s+\d+$/i;
    const resolvedNameById = new Map<number, string>();
    for (const game of allMissingGames) {
      const baseName = getGameName(game.appid) || game.name || `App ${game.appid}`;
      if (baseName && !unknownNamePattern.test(baseName.trim())) {
        resolvedNameById.set(game.appid, baseName);
      }
    }

    const unresolvedIds = allMissingGames
      .map((game) => game.appid)
      .filter((appId) => !resolvedNameById.has(appId));

    if (unresolvedIds.length) {
      try {
        const resolvedFromStore = await resolveStoreAppNames(unresolvedIds);
        for (const [idRaw, nameRaw] of Object.entries(resolvedFromStore || {})) {
          const appId = Number.parseInt(idRaw, 10);
          const name = String(nameRaw || "").trim();
          if (!Number.isFinite(appId) || appId <= 0 || !name) {
            continue;
          }
          resolvedNameById.set(appId, name);
        }
      } catch (error) {
        console.error("[ThemeDeck] resolve store app names failed", error);
      }
    }

    const getSearchName = (game: GameOption): string =>
      (resolvedNameById.get(game.appid) ||
        getGameName(game.appid) ||
        game.name ||
        `App ${game.appid}`) as string;

    const missingGames = allMissingGames;
    const unknownNameCount = allMissingGames.filter((game) =>
      unknownNamePattern.test(getSearchName(game).trim())
    ).length;

    const runId = Date.now();
    bulkAssignRunIdRef.current = runId;
    bulkAssignStopRequestedRef.current = false;

    let completed = 0;
    let assigned = 0;
    let skipped = 0;
    let failed = 0;

    setBulkAssign({
      running: true,
      stopRequested: false,
      total: missingGames.length,
      completed: 0,
      assigned: 0,
      skipped: 0,
      failed: 0,
      currentGame: "",
      message:
        unknownNameCount > 0
          ? `Preparing bulk assignment... (${unknownNameCount} unnamed games will still be attempted)`
          : "Preparing bulk assignment...",
    });

    for (const game of missingGames) {
      if (
        bulkAssignRunIdRef.current !== runId ||
        bulkAssignStopRequestedRef.current
      ) {
        break;
      }

      const nonSteamSearchName = nonSteamSearchNames.get(game.appid);
      const gameName = nonSteamSearchName || getSearchName(game);
      const isUnknownName =
        !nonSteamSearchName && unknownNamePattern.test(gameName.trim());
      const baseSearchName = nonSteamSearchName ||
        (isUnknownName ? `Steam app ${game.appid}` : gameName);
      const queryCandidates = Array.from(
        new Set(
          isUnknownName
            ? [
                `Steam app ${game.appid} soundtrack`,
                `App ${game.appid} soundtrack`,
                `App ${game.appid} game music`,
              ]
            : [
                `${baseSearchName} soundtrack`,
                `${baseSearchName} OST`,
                `${baseSearchName} theme`,
                `${baseSearchName} game music`,
                baseSearchName,
              ]
        )
      );

      try {
        latestTracks = normalizeTracks(await fetchTracks());
      } catch (_ignored) {
        latestTracks = tracks;
      }
      if (latestTracks[game.appid]) {
        completed += 1;
        skipped += 1;
        setBulkAssign((prev) => ({
          ...prev,
          completed,
          skipped,
          currentGame: gameName,
          message: `Skipped ${gameName} (already assigned).`,
        }));
        continue;
      }

      const candidateResults: YouTubeSearchResult[] = [];
      const seenVideoIds = new Set<string>();
      let hadSearchError = false;
      let searchErrorSummary = "";
      for (const query of queryCandidates) {
        if (
          bulkAssignRunIdRef.current !== runId ||
          bulkAssignStopRequestedRef.current
        ) {
          break;
        }
        setBulkAssign((prev) => ({
          ...prev,
          currentGame: gameName,
          message: `Searching YouTube for ${gameName} (${query})...`,
        }));
        try {
          const response = await searchYouTube(query, 5);
          const results = response?.results || [];
          for (const result of results) {
            if (!result?.id || seenVideoIds.has(result.id)) {
              continue;
            }
            seenVideoIds.add(result.id);
            candidateResults.push(result);
            if (candidateResults.length >= 8) {
              break;
            }
          }
          if (candidateResults.length >= 3) {
            break;
          }
        } catch (error) {
          hadSearchError = true;
          searchErrorSummary = getErrorMessage(error, "Unknown search error");
        }
      }

      if (
        bulkAssignRunIdRef.current !== runId ||
        bulkAssignStopRequestedRef.current
      ) {
        break;
      }

      if (!candidateResults.length) {
        completed += 1;
        if (hadSearchError) {
          failed += 1;
        } else {
          skipped += 1;
        }
        setBulkAssign((prev) => ({
          ...prev,
          completed,
          skipped,
          failed,
          currentGame: gameName,
          message: hadSearchError
            ? `Search failed for ${gameName}: ${searchErrorSummary}`
            : `No eligible YouTube results for ${gameName}.`,
        }));
        continue;
      }

      try {
        latestTracks = normalizeTracks(await fetchTracks());
      } catch (_ignored) {
        latestTracks = tracks;
      }
      if (latestTracks[game.appid]) {
        completed += 1;
        skipped += 1;
        setBulkAssign((prev) => ({
          ...prev,
          completed,
          skipped,
          currentGame: gameName,
          message: `Skipped ${gameName} (already assigned).`,
        }));
        continue;
      }

      let assignedCurrentGame = false;
      let lastDownloadError = "";
      for (let index = 0; index < candidateResults.length; index += 1) {
        if (
          bulkAssignRunIdRef.current !== runId ||
          bulkAssignStopRequestedRef.current
        ) {
          break;
        }
        const result = candidateResults[index];
        setBulkAssign((prev) => ({
          ...prev,
          currentGame: gameName,
          message: `Downloading match ${index + 1}/${candidateResults.length} for ${gameName}...`,
        }));

        try {
          const response = await downloadYouTubeAudio(game.appid, result.webpage_url, true);
          const normalized = normalizeTracks(response?.tracks);
          latestTracks = normalized;
          setTracks(normalized);
          latestTracksForAutoPlay = normalized;
          window.dispatchEvent(new Event(TRACKS_UPDATED_EVENT));
          if ((response as any)?.skipped) {
            // Another action assigned this game while bulk work was running.
            completed += 1;
            skipped += 1;
            assignedCurrentGame = true;
            setBulkAssign((prev) => ({
              ...prev,
              completed,
              skipped,
              currentGame: gameName,
              message: `Skipped ${gameName} (already assigned).`,
            }));
            break;
          }
          assigned += 1;
          completed += 1;
          assignedCurrentGame = true;
          setBulkAssign((prev) => ({
            ...prev,
            completed,
            assigned,
            currentGame: gameName,
            message: `Assigned ${gameName}.`,
          }));
          break;
        } catch (error) {
          lastDownloadError = getErrorMessage(error, "Unknown download error");
        }
      }

      if (!assignedCurrentGame) {
        completed += 1;
        failed += 1;
        setBulkAssign((prev) => ({
          ...prev,
          completed,
          failed,
          currentGame: gameName,
          message: `All download attempts failed for ${gameName}: ${lastDownloadError || "No usable results"}`,
        }));
      }
    }

    if (bulkAssignRunIdRef.current !== runId) {
      return;
    }

    const wasStopped = bulkAssignStopRequestedRef.current;
    bulkAssignStopRequestedRef.current = false;
    setBulkAssign((prev) => ({
      ...prev,
      running: false,
      stopRequested: false,
      currentGame: "",
      message: wasStopped
        ? `Stopped. Assigned ${assigned}, skipped ${skipped}, failed ${failed}.`
        : `Done. Assigned ${assigned}, skipped ${skipped}, failed ${failed}.`,
    }));

    toaster.toast({
      title: "ThemeDeck",
      body: wasStopped
        ? `Bulk assign stopped. Assigned ${assigned}, skipped ${skipped}, failed ${failed}.`
        : `Bulk assign complete. Assigned ${assigned}, skipped ${skipped}, failed ${failed}.`,
    });
  }, [
    bulkAssign.running,
    installedLibraryAppIds,
    getGameName,
    libraryGames,
    nonSteamSearchNames,
    tracks,
    ytDlpBusy,
    ytDlpStatus.ready,
    setTracks,
  ]);

  const handleGlobalPreviewToggle = () => {
    if (!globalTrack) return;
    if (
      playback.appId === GLOBAL_AMBIENT_APP_ID &&
      playback.status === "playing"
    ) {
      stopPlayback(false, "handleGlobalPreviewToggle_manualPause");
      return;
    }
    playTrack(
      {
        appId: GLOBAL_AMBIENT_APP_ID,
        path: globalTrack.path,
        filename: globalTrack.filename,
        volume: globalTrack.volume,
        startOffset: globalTrack.startOffset,
        loop: globalTrack.loop,
      },
      "manual"
    );
  };

  const handleGlobalVolumeChange = async (value: number) => {
    if (!globalTrack) return;
    const normalizedVolume = clamp(value / 100);
    const nextGlobal = { ...globalTrack, volume: normalizedVolume };
    setGlobalTrack(nextGlobal);
    latestGlobalTrackForAutoPlay = nextGlobal;
    applyVolumeToActiveTrack(GLOBAL_AMBIENT_APP_ID, normalizedVolume);
    try {
      const updated = await updateGlobalVolume(normalizedVolume);
      const normalized = normalizeGlobalTrack(updated);
      setGlobalTrack(normalized);
      latestGlobalTrackForAutoPlay = normalized;
      window.dispatchEvent(new Event(TRACKS_UPDATED_EVENT));
      scheduleAutoPlaybackFromContext();
    } catch (error) {
      console.error("[ThemeDeck] global volume update failed", error);
      toaster.toast({
        title: "ThemeDeck",
        body: "Couldn't save global track volume",
      });
    }
  };

  const handleGlobalStartOffsetChange = async (value: number) => {
    if (!globalTrack) return;
    const normalizedOffset = clamp(value, 0, 30);
    const nextGlobal = { ...globalTrack, startOffset: normalizedOffset };
    setGlobalTrack(nextGlobal);
    latestGlobalTrackForAutoPlay = nextGlobal;
    applyStartOffsetToActiveTrack(GLOBAL_AMBIENT_APP_ID, normalizedOffset);
    try {
      const updated = await updateGlobalStartOffset(normalizedOffset);
      const normalized = normalizeGlobalTrack(updated);
      setGlobalTrack(normalized);
      latestGlobalTrackForAutoPlay = normalized;
      window.dispatchEvent(new Event(TRACKS_UPDATED_EVENT));
      scheduleAutoPlaybackFromContext();
    } catch (error) {
      console.error("[ThemeDeck] global start offset update failed", error);
      toaster.toast({
        title: "ThemeDeck",
        body: "Couldn't save global song start truncation",
      });
    }
  };

  const handleGlobalLoopChange = async (value: boolean) => {
    if (!globalTrack) return;
    const nextGlobal = { ...globalTrack, loop: value };
    setGlobalTrack(nextGlobal);
    latestGlobalTrackForAutoPlay = nextGlobal;
    applyLoopToActiveTrack(GLOBAL_AMBIENT_APP_ID, value);
    try {
      const updated = await updateGlobalLoop(value);
      const normalized = normalizeGlobalTrack(updated);
      setGlobalTrack(normalized);
      latestGlobalTrackForAutoPlay = normalized;
      window.dispatchEvent(new Event(TRACKS_UPDATED_EVENT));
      scheduleAutoPlaybackFromContext();
    } catch (error) {
      console.error("[ThemeDeck] global loop update failed", error);
      toaster.toast({
        title: "ThemeDeck",
        body: "Couldn't save global track loop setting",
      });
    }
  };

  const handleRemoveGlobalTrack = async () => {
    if (!globalTrack) return;
    try {
      const removedPath = globalTrack.path;
      const updated = await deleteGlobalTrack();
      const normalized = normalizeTracks(updated);
      setTracks(normalized);
      setGlobalTrack(null);
      latestTracksForAutoPlay = normalized;
      latestGlobalTrackForAutoPlay = null;
      clearGlobalAmbientResumeSnapshot();
      clearAudioCache(removedPath);
      if (playback.appId === GLOBAL_AMBIENT_APP_ID) {
        stopPlayback(true, "handleRemoveGlobalTrack");
      }
      window.dispatchEvent(new Event(TRACKS_UPDATED_EVENT));
      scheduleAutoPlaybackFromContext();
    } catch (error) {
      console.error("[ThemeDeck] remove global track failed", error);
      toaster.toast({
        title: "ThemeDeck",
        body: "Failed to remove global track",
      });
    }
  };

  const handleStorePreviewToggle = () => {
    if (!storeTrack) return;
    if (playback.appId === STORE_TRACK_APP_ID && playback.status === "playing") {
      stopPlayback(false, "handleStorePreviewToggle_manualPause");
      return;
    }
    playTrack(
      {
        appId: STORE_TRACK_APP_ID,
        path: storeTrack.path,
        filename: storeTrack.filename,
        volume: storeTrack.volume,
        startOffset: storeTrack.startOffset,
        loop: storeTrack.loop,
      },
      "manual"
    );
  };

  const handleStoreVolumeChange = async (value: number) => {
    if (!storeTrack) return;
    const normalizedVolume = clamp(value / 100);
    const nextStore = { ...storeTrack, volume: normalizedVolume };
    setStoreTrack(nextStore);
    latestStoreTrackForAutoPlay = nextStore;
    applyVolumeToActiveTrack(STORE_TRACK_APP_ID, normalizedVolume);
    try {
      const updated = await updateStoreVolume(normalizedVolume);
      const normalized = normalizeGlobalTrack(updated);
      setStoreTrack(normalized);
      latestStoreTrackForAutoPlay = normalized;
      window.dispatchEvent(new Event(TRACKS_UPDATED_EVENT));
      scheduleAutoPlaybackFromContext();
    } catch (error) {
      console.error("[ThemeDeck] store volume update failed", error);
      toaster.toast({
        title: "ThemeDeck",
        body: "Couldn't save store track volume",
      });
    }
  };

  const handleStoreStartOffsetChange = async (value: number) => {
    if (!storeTrack) return;
    const normalizedOffset = clamp(value, 0, 30);
    const nextStore = { ...storeTrack, startOffset: normalizedOffset };
    setStoreTrack(nextStore);
    latestStoreTrackForAutoPlay = nextStore;
    applyStartOffsetToActiveTrack(STORE_TRACK_APP_ID, normalizedOffset);
    try {
      const updated = await updateStoreStartOffset(normalizedOffset);
      const normalized = normalizeGlobalTrack(updated);
      setStoreTrack(normalized);
      latestStoreTrackForAutoPlay = normalized;
      window.dispatchEvent(new Event(TRACKS_UPDATED_EVENT));
      scheduleAutoPlaybackFromContext();
    } catch (error) {
      console.error("[ThemeDeck] store start offset update failed", error);
      toaster.toast({
        title: "ThemeDeck",
        body: "Couldn't save store song start truncation",
      });
    }
  };

  const handleStoreLoopChange = async (value: boolean) => {
    if (!storeTrack) return;
    const nextStore = { ...storeTrack, loop: value };
    setStoreTrack(nextStore);
    latestStoreTrackForAutoPlay = nextStore;
    applyLoopToActiveTrack(STORE_TRACK_APP_ID, value);
    try {
      const updated = await updateStoreLoop(value);
      const normalized = normalizeGlobalTrack(updated);
      setStoreTrack(normalized);
      latestStoreTrackForAutoPlay = normalized;
      window.dispatchEvent(new Event(TRACKS_UPDATED_EVENT));
      scheduleAutoPlaybackFromContext();
    } catch (error) {
      console.error("[ThemeDeck] store loop update failed", error);
      toaster.toast({
        title: "ThemeDeck",
        body: "Couldn't save store track loop setting",
      });
    }
  };

  const handleRemoveStoreTrack = async () => {
    if (!storeTrack) return;
    try {
      const removedPath = storeTrack.path;
      const updated = await deleteStoreTrack();
      const normalized = normalizeTracks(updated);
      setTracks(normalized);
      setStoreTrack(null);
      latestTracksForAutoPlay = normalized;
      latestStoreTrackForAutoPlay = null;
      clearAudioCache(removedPath);
      if (playback.appId === STORE_TRACK_APP_ID) {
        stopPlayback(true, "handleRemoveStoreTrack");
      }
      window.dispatchEvent(new Event(TRACKS_UPDATED_EVENT));
      scheduleAutoPlaybackFromContext();
    } catch (error) {
      console.error("[ThemeDeck] remove store track failed", error);
      toaster.toast({
        title: "ThemeDeck",
        body: "Failed to remove store track",
      });
    }
  };

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      focusFirstInteractiveElement(
        pageRef.current,
        "button, [role='button'], [role='radio'], input, textarea, select, [tabindex]:not([tabindex='-1'])"
      );
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  return (
    <ScrollPanel>
      <div
        ref={pageRef}
        className="themedeck-main"
        style={{
          paddingBottom: "1.5rem",
          paddingRight: "0.85rem",
          paddingLeft: "0.25rem",
          width: "100%",
          maxWidth: "100%",
          boxSizing: "border-box",
          overflowX: "hidden",
        }}
      >
      <style>{`
        .themedeck-main,
        .themedeck-main * {
          min-width: 0 !important;
          box-sizing: border-box !important;
        }
        .themedeck-main .themedeck-fit {
          width: calc(100% - 0.35rem) !important;
          max-width: calc(100% - 0.35rem) !important;
          min-width: 0 !important;
          margin-right: auto !important;
          box-sizing: border-box !important;
        }
        .themedeck-main .themedeck-wrap {
          white-space: normal !important;
          overflow-wrap: anywhere !important;
          word-break: break-word !important;
        }
        .themedeck-main [class*="PanelSectionRow"] {
          max-width: 100% !important;
          width: 100% !important;
          min-width: 0 !important;
        }
        .themedeck-main [class*="PanelSectionRow"] > * {
          max-width: 100% !important;
          min-width: 0 !important;
        }
        .themedeck-main [class*="FieldLabel"],
        .themedeck-main [class*="FieldDescription"],
        .themedeck-main [class*="ValueSuffix"],
        .themedeck-main [class*="Value"] {
          white-space: normal !important;
          overflow-wrap: anywhere !important;
          word-break: break-word !important;
        }
      `}</style>
      <PanelSection>
        <PanelSectionRow>
          <div style={{ width: "100%", paddingTop: "0.2rem" }}>
            <div style={{ fontSize: "0.95rem", fontWeight: 700 }}>
              Latest change: {BUILD_LABEL.replace(/^ThemeDeck Build\s*/, "")}
            </div>
            <div style={{ fontSize: "0.8rem", opacity: 0.75, marginTop: "0.15rem" }}>
              Build ID: {BUILD_ID}
            </div>
            <div style={{ fontSize: "0.86rem", opacity: 0.88, marginTop: "0.25rem" }}>
              To assign music tracks, go to a game's page, select the "gear" icon, then "Choose ThemeDeck music..."
            </div>
            <hr style={{ margin: "0.4rem 0" }} />
          </div>
        </PanelSectionRow>
      </PanelSection>
      <PanelSection title="Error log & diagnostics">
        <PanelSectionRow>
          <div
            style={{
              width: "100%",
              display: "flex",
              flexDirection: "column",
              gap: "0.45rem",
            }}
          >
            <div style={{ opacity: 0.85, fontSize: "0.86rem" }}>
              If anything fails, copy or save the full error log and send it with
              your report. It includes the ThemeDeck debug log, build details,
              environment info, and YouTube support paths.
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "0.35rem",
              }}
            >
              <button
                className="DialogButton themedeck-fit themedeck-wrap"
                onClick={handleCopyErrorLog}
                disabled={errorLogBusy !== null}
                style={{
                  textAlign: "left",
                  fontSize: "0.92rem",
                  paddingRight: "0.65rem",
                  paddingLeft: "0.65rem",
                }}
              >
                {errorLogBusy === "copy"
                  ? "Copying full error log..."
                  : "Copy full error log"}
              </button>
              <button
                className="DialogButton themedeck-fit themedeck-wrap"
                onClick={handleSaveErrorLog}
                disabled={errorLogBusy !== null}
                style={{
                  textAlign: "left",
                  fontSize: "0.92rem",
                  paddingRight: "0.65rem",
                  paddingLeft: "0.65rem",
                }}
              >
                {errorLogBusy === "save"
                  ? "Saving full error log..."
                  : "Save full error log to file"}
              </button>
              <button
                className="DialogButton themedeck-fit themedeck-wrap"
                onClick={handleToggleErrorLog}
                disabled={errorLogBusy !== null}
                style={{
                  textAlign: "left",
                  fontSize: "0.92rem",
                  paddingRight: "0.65rem",
                  paddingLeft: "0.65rem",
                }}
              >
                {errorLogBusy === "load"
                  ? "Loading error log..."
                  : errorLogVisible
                    ? "Hide full error log"
                    : "Show full error log"}
              </button>
            </div>
            {errorLogStatus ? (
              <div
                style={{
                  fontSize: "0.82rem",
                  opacity: 0.88,
                  overflowWrap: "anywhere",
                }}
              >
                {errorLogStatus}
              </div>
            ) : null}
            {errorLogSavedPath ? (
              <div
                style={{
                  fontSize: "0.78rem",
                  fontFamily: "monospace",
                  opacity: 0.85,
                  overflowWrap: "anywhere",
                }}
              >
                Saved file: {errorLogSavedPath}
              </div>
            ) : null}
            {errorLogVisible ? (
              <pre
                style={{
                  width: "100%",
                  maxHeight: "18rem",
                  margin: 0,
                  overflow: "auto",
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                  background: "rgba(0, 0, 0, 0.28)",
                  borderRadius: "0.4rem",
                  padding: "0.55rem",
                  fontSize: "0.72rem",
                  lineHeight: 1.35,
                  userSelect: "text",
                }}
              >
                {errorLogContent || "No log content loaded."}
              </pre>
            ) : null}
          </div>
        </PanelSectionRow>
      </PanelSection>
      <div style={{ marginTop: "-0.75rem" }}>
        <PanelSection>
          <PanelSectionRow>
            <ToggleField
              checked={autoPlay}
              label="Auto play on game page"
              description="Start music as soon as you open a game's details view."
              onChange={(value) => setAutoPlay(value)}
            />
          </PanelSectionRow>
          <PanelSectionRow>
            <ToggleField
              checked={hoverPlay}
              label="Play music when hovering over a game"
              description="Play assigned music when you hover over a game tile or highlight it with a controller on Home or in your Library. Off by default."
              onChange={setHoverPlay}
            />
          </PanelSectionRow>
          {hoverPlay && (
            <PanelSectionRow>
              <ToggleField
                checked={hoverCard}
                label="Show Now Playing card for hover music"
                description="Show the song card on Home and in the Library while hover music plays. Turn off to play hover music without the card."
                onChange={setHoverCard}
              />
            </PanelSectionRow>
          )}
          <PanelSectionRow>
            <div style={{ width: "100%" }}>
              <div style={{ fontWeight: 600 }}>
                Stop music after pressing Play
              </div>
              <div style={{ opacity: 0.8, fontSize: "0.85rem" }}>
                Choose when ThemeDeck music should stop during game launch:
              </div>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.35rem",
                  marginTop: "0.45rem",
                }}
                role="radiogroup"
                aria-label="Stop music timing on launch"
              >
                {(
                  [
                    {
                      value: "launch_start",
                      label: "At launch start",
                    },
                    {
                      value: "game_started",
                      label: "At launch finish",
                    },
                  ] as Array<{ value: LaunchStopMode; label: string }>
                ).map((option) => (
                  <button
                    key={option.value}
                    className="DialogButton themedeck-fit themedeck-wrap"
                    onClick={() => setLaunchStopMode(option.value)}
                    role="radio"
                    aria-checked={launchStopMode === option.value}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "0.5rem",
                      justifyContent: "flex-start",
                      width: "100%",
                      boxSizing: "border-box",
                      whiteSpace: "normal",
                      textAlign: "left",
                      fontSize: "0.92rem",
                      paddingRight: "0.65rem",
                      paddingLeft: "0.65rem",
                      border:
                        launchStopMode === option.value
                          ? "1px solid rgba(120, 180, 255, 0.85)"
                          : undefined,
                    }}
                  >
                    <span style={{ minWidth: "1.4rem", textAlign: "center" }}>
                      {launchStopMode === option.value ? "(x)" : "( )"}
                    </span>
                    <span>{option.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </PanelSectionRow>
          <PanelSectionRow>
            <ToggleField
              checked={backgroundMusic}
              label="Allow music while games/apps run in the background"
              description="Resume music when browsing Steam while a game or app is still running. Stops when you return to the game."
              onChange={setBackgroundMusic}
            />
          </PanelSectionRow>
          <PanelSectionRow>
            <ToggleField
              checked={nowPlayingCardSettings.enabled}
              label="Show game-page now playing card"
              description="Displays artist/track while game music is playing."
              onChange={(value) => updateNowPlayingCardSettings({ enabled: value })}
            />
          </PanelSectionRow>
          <PanelSectionRow>
            <div style={{ width: "100%" }}>
              <div style={{ fontWeight: 600 }}>Now playing card anchor</div>
              <div style={{ opacity: 0.8, fontSize: "0.85rem" }}>
                Choose where the card starts before fine-tuning offsets.
              </div>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.35rem",
                  marginTop: "0.45rem",
                }}
                role="radiogroup"
                aria-label="Now playing card anchor"
              >
                {(
                  [
                    { value: "top_left", label: "Top left" },
                    { value: "top_right", label: "Top right" },
                    { value: "bottom_left", label: "Bottom left" },
                    { value: "bottom_right", label: "Bottom right" },
                  ] as Array<{ value: NowPlayingCardAnchor; label: string }>
                ).map((option) => (
                  <button
                    key={option.value}
                    className="DialogButton themedeck-fit themedeck-wrap"
                    onClick={() =>
                      updateNowPlayingCardSettings({ anchor: option.value })
                    }
                    role="radio"
                    aria-checked={nowPlayingCardSettings.anchor === option.value}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "0.5rem",
                      justifyContent: "flex-start",
                      width: "100%",
                      boxSizing: "border-box",
                      whiteSpace: "normal",
                      textAlign: "left",
                      fontSize: "0.92rem",
                      paddingRight: "0.65rem",
                      paddingLeft: "0.65rem",
                      border:
                        nowPlayingCardSettings.anchor === option.value
                          ? "1px solid rgba(120, 180, 255, 0.85)"
                          : undefined,
                    }}
                  >
                    <span style={{ minWidth: "1.4rem", textAlign: "center" }}>
                      {nowPlayingCardSettings.anchor === option.value ? "(x)" : "( )"}
                    </span>
                    <span>{option.label}</span>
                  </button>
                ))}
              </div>
              <div style={{ marginTop: "0.35rem" }}>
                <SliderField
                  value={Math.round(nowPlayingCardSettings.offsetX)}
                  label="Horizontal offset"
                  min={-300}
                  max={300}
                  step={1}
                  valueSuffix="px"
                  showValue
                  onChange={(value) =>
                    updateNowPlayingCardSettings({ offsetX: clamp(value, -300, 300) })
                  }
                />
              </div>
              <div style={{ marginTop: "0.35rem" }}>
                <SliderField
                  value={Math.round(nowPlayingCardSettings.offsetY)}
                  label="Vertical offset"
                  min={-300}
                  max={300}
                  step={1}
                  valueSuffix="px"
                  showValue
                  onChange={(value) =>
                    updateNowPlayingCardSettings({ offsetY: clamp(value, -300, 300) })
                  }
                />
              </div>
              <div style={{ marginTop: "0.35rem" }}>
                <SliderField
                  value={Math.round(nowPlayingCardSettings.width)}
                  label="Card max width"
                  min={220}
                  max={620}
                  step={5}
                  valueSuffix="px"
                  showValue
                  onChange={(value) =>
                    updateNowPlayingCardSettings({ width: clamp(value, 220, 620) })
                  }
                />
              </div>
            </div>
          </PanelSectionRow>
          <PanelSectionRow>
            <ToggleField
              checked={globalAmbientEnabled}
              label="Enable global/ambient track"
              description="Keep global track assigned, but toggle its playback on non-game pages."
              onChange={(value) => {
                setGlobalAmbientEnabled(value);
                scheduleAutoPlaybackFromContext();
              }}
            />
          </PanelSectionRow>
          <PanelSectionRow>
            <ToggleField
              checked={storeTrackEnabled}
              label="Enable store track"
              description="Keep store track assigned, but toggle its playback on store pages."
              onChange={(value) => {
                setStoreTrackEnabled(value);
                scheduleAutoPlaybackFromContext();
              }}
            />
          </PanelSectionRow>
          <PanelSectionRow>
            <ToggleField
              checked={ambientDisableStore}
              label="Disable global/ambient track while in game store"
              description="When enabled, global ambient music is muted on store pages."
              onChange={(value) => {
                setAmbientDisableStore(value);
                scheduleAutoPlaybackFromContext();
              }}
            />
          </PanelSectionRow>
          <PanelSectionRow>
            <div style={{ width: "100%" }}>
              <div style={{ fontWeight: 600 }}>
                Global/ambient interruption behavior
              </div>
              <div style={{ opacity: 0.8, fontSize: "0.85rem" }}>
                When game/store music interrupts global ambient:
              </div>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.35rem",
                  marginTop: "0.45rem",
                }}
                role="radiogroup"
                aria-label="Global ambient interruption behavior"
              >
                {(
                  [
                    {
                      value: "stop",
                      label: "Stop (restart)",
                    },
                    {
                      value: "pause",
                      label: "Pause",
                    },
                    {
                      value: "mute",
                      label: "Mute",
                    },
                  ] as Array<{ value: AmbientInterruptionMode; label: string }>
                ).map((option) => (
                  <button
                    key={option.value}
                    className="DialogButton themedeck-fit themedeck-wrap"
                    onClick={() => setAmbientInterruptionMode(option.value)}
                    role="radio"
                    aria-checked={ambientInterruptionMode === option.value}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "0.5rem",
                      justifyContent: "flex-start",
                      width: "100%",
                      boxSizing: "border-box",
                      whiteSpace: "normal",
                      textAlign: "left",
                      fontSize: "0.92rem",
                      paddingRight: "0.65rem",
                      paddingLeft: "0.65rem",
                      border:
                        ambientInterruptionMode === option.value
                          ? "1px solid rgba(120, 180, 255, 0.85)"
                          : undefined,
                    }}
                  >
                    <span style={{ minWidth: "1.4rem", textAlign: "center" }}>
                      {ambientInterruptionMode === option.value ? "(x)" : "( )"}
                    </span>
                    <span>{option.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </PanelSectionRow>
          <PanelSectionRow>
            <div style={{ width: "100%" }}>
              <div style={{ fontWeight: 600 }}>
                Pause or mute music for other media
              </div>
              <div style={{ opacity: 0.8, fontSize: "0.85rem" }}>
                Off by default. When enabled, global/ambient and Store music
                pause or mute while audible video or audio plays in the Steam
                UI or Store. ThemeDeck's own audio and paused, muted, silent,
                or ended media are ignored. Music resumes at its saved position
                unless it was stopped, changed, or you paused it yourself.
                Cross-origin Store content that Steam blocks from inspection
                may not be detected.
              </div>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.35rem",
                  marginTop: "0.45rem",
                }}
                role="radiogroup"
                aria-label="Other media interruption behavior"
              >
                {(
                  [
                    {
                      value: "off",
                      label: "Off (default)",
                    },
                    {
                      value: "pause",
                      label: "Pause music",
                    },
                    {
                      value: "mute",
                      label: "Mute music",
                    },
                  ] as Array<{ value: MediaInterruptionMode; label: string }>
                ).map((option) => (
                  <button
                    key={option.value}
                    className="DialogButton themedeck-fit themedeck-wrap"
                    onClick={() => setMediaInterruptionMode(option.value)}
                    role="radio"
                    aria-checked={mediaInterruptionMode === option.value}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "0.5rem",
                      justifyContent: "flex-start",
                      width: "100%",
                      boxSizing: "border-box",
                      whiteSpace: "normal",
                      textAlign: "left",
                      fontSize: "0.92rem",
                      paddingRight: "0.65rem",
                      paddingLeft: "0.65rem",
                      border:
                        mediaInterruptionMode === option.value
                          ? "1px solid rgba(120, 180, 255, 0.85)"
                          : undefined,
                    }}
                  >
                    <span style={{ minWidth: "1.4rem", textAlign: "center" }}>
                      {mediaInterruptionMode === option.value ? "(x)" : "( )"}
                    </span>
                    <span>{option.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </PanelSectionRow>
          <PanelSectionRow>
            <button
              className="DialogButton themedeck-fit themedeck-wrap"
              onClick={() => Navigation.Navigate("/themedeck/global")}
              style={{
                textAlign: "left",
                fontSize: "0.92rem",
                paddingRight: "0.65rem",
                paddingLeft: "0.65rem",
              }}
            >
              Choose global/ambient track...
            </button>
          </PanelSectionRow>
          <PanelSectionRow>
            <button
              className="DialogButton themedeck-fit themedeck-wrap"
              onClick={() => Navigation.Navigate("/themedeck/store")}
              style={{
                textAlign: "left",
                fontSize: "0.92rem",
                paddingRight: "0.65rem",
                paddingLeft: "0.65rem",
              }}
            >
              Choose store-only track...
            </button>
          </PanelSectionRow>
          <PanelSectionRow>
            <ToggleField
              checked={Boolean(ytDlpStatus.firefox_cookies_enabled)}
              label="Use Firefox cookies for YouTube"
              description="Enable only when YouTube asks you to sign in or confirm you are not a bot. Firefox must be signed into YouTube."
              onChange={handleFirefoxCookiesChange}
            />
          </PanelSectionRow>
          <PanelSectionRow>
            <div
              style={{
                width: "100%",
                display: "flex",
                flexDirection: "column",
                gap: "0.4rem",
                alignItems: "stretch",
              }}
            >
              <div style={{ color: "#ff6b6b", fontWeight: 700, fontSize: "0.86rem" }}>
                Use this if YouTube search, previews, or downloads stop working.
              </div>
              <div style={{ color: "#ff8f8f", fontSize: "0.84rem" }}>
                {ytDlpStatus.installed
                  ? `yt-dlp ${formatYtDlpVersion(ytDlpStatus.version) || ""}`.trim()
                  : "yt-dlp not installed"}
              </div>
              <div style={{ color: "#ff8f8f", fontSize: "0.84rem" }}>
                {ytDlpStatus.deno_installed
                  ? `Deno ${ytDlpStatus.deno_version || "ready"}`
                  : "Deno not configured"}
                {` • Firefox cookies ${
                  ytDlpStatus.firefox_cookies_enabled ? "enabled" : "disabled"
                }`}
              </div>
              <button
                className="DialogButton themedeck-fit themedeck-wrap"
                onClick={handleUpdateYtDlp}
                disabled={ytDlpBusy}
                style={{
                  textAlign: "left",
                  fontSize: "0.92rem",
                  paddingRight: "0.65rem",
                  paddingLeft: "0.65rem",
                  color: "#ff6b6b",
                  border: "1px solid rgba(255, 107, 107, 0.7)",
                }}
              >
                {ytDlpBusy ? "Updating..." : "Update YouTube support"}
              </button>
            </div>
          </PanelSectionRow>
        </PanelSection>
      </div>
      <PanelSection title="Song storage">
        <PanelSectionRow><ControllerButton onClick={() => Navigation.Navigate("/themedeck/storage")}>
          Manage songs, backups, and preview cache
        </ControllerButton></PanelSectionRow>
      </PanelSection>
      <PanelSection title="Auto-assign missing game tracks (yt-dlp)">
        <PanelSectionRow>
          <ToggleField
            checked={includeNonSteam}
            label="Include non-Steam shortcuts"
            description="Also download music for games added to Steam as shortcuts (e.g. NonSteamLaunchers, Heroic, Lutris)."
            disabled={bulkAssign.running}
            onChange={(value) => setIncludeNonSteam(value)}
          />
        </PanelSectionRow>
        {includeNonSteam && (
          <PanelSectionRow>
            <ToggleField
              checked={skipLauncherShortcuts}
              label="Skip launcher and app shortcuts"
              description={`Ignore shortcuts like Battle.net, EA App or Ubisoft Connect${
                nonSteamShortcuts.some((shortcut) => shortcut.launcher)
                  ? ` (${nonSteamShortcuts.filter((shortcut) => shortcut.launcher).length} found)`
                  : ""
              }.`}
              disabled={bulkAssign.running}
              onChange={(value) => setSkipLauncherShortcuts(value)}
            />
          </PanelSectionRow>
        )}
        <PanelSectionRow>
          <div style={{ width: "100%" }}>
            <div style={{ opacity: 0.8, fontSize: "0.85rem" }}>
              Uses first YouTube result per game and only targets games with no assigned track.
            </div>
            <div style={{ opacity: 0.95, fontSize: "0.88rem", marginTop: "0.25rem", fontWeight: 600 }}>
              Games currently without music assigned:{" "}
              {filteredLibraryGames.filter((game) => !tracks[game.appid]).length}
            </div>
            <div style={{ opacity: 0.75, fontSize: "0.8rem", marginTop: "0.15rem" }}>
              Total library games detected: {libraryGames.length}
              {eligibleNonSteamShortcuts.length > 0
                ? ` (including ${eligibleNonSteamShortcuts.length} non-Steam)`
                : ""}
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "0.35rem",
                marginTop: "0.5rem",
              }}
            >
              {(
                [
                  { value: "all", label: "Download music for all games" },
                  {
                    value: "installed",
                    label: "Download music only for installed games",
                  },
                  {
                    value: "uninstalled",
                    label: "Download music only for uninstalled games",
                  },
                ] as Array<{ value: BulkAssignMode; label: string }>
              ).map((option) => (
                <button
                  key={option.value}
                  className="DialogButton themedeck-fit themedeck-wrap"
                  onClick={() => {
                    void handleBulkAssign(option.value);
                  }}
                  style={{
                    textAlign: "left",
                    fontSize: "0.92rem",
                    paddingRight: "0.8rem",
                    paddingLeft: "0.8rem",
                    minHeight: "2.8rem",
                    display: "block",
                    border:
                      bulkAssignMode === option.value
                        ? "1px solid rgba(98, 168, 255, 0.9)"
                        : "1px solid rgba(255, 255, 255, 0.12)",
                  }}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <div style={{ marginTop: "0.5rem" }}>
              <button
                className="DialogButton themedeck-fit themedeck-wrap"
                onClick={handleStopBulkAssign}
                disabled={!bulkAssign.running}
                style={{
                  fontSize: "0.92rem",
                  paddingRight: "0.65rem",
                  paddingLeft: "0.65rem",
                  width: "100%",
                }}
              >
                STOP
              </button>
            </div>
            {(bulkAssign.running || bulkAssign.message) && (
              <div style={{ marginTop: "0.55rem" }}>
                <div
                  style={{
                    width: "100%",
                    height: "0.55rem",
                    borderRadius: "0.35rem",
                    background: "rgba(255,255,255,0.18)",
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: `${
                        bulkAssign.total > 0
                          ? Math.min(
                              100,
                              Math.round((bulkAssign.completed / bulkAssign.total) * 100)
                            )
                          : 0
                      }%`,
                      height: "100%",
                      background: "rgba(98, 168, 255, 0.95)",
                      transition: "width 0.2s ease",
                    }}
                  />
                </div>
                <div style={{ marginTop: "0.35rem", fontSize: "0.82rem", opacity: 0.85 }}>
                  {bulkAssign.completed}/{bulkAssign.total} completed
                  {" • "}assigned {bulkAssign.assigned}
                </div>
                <div style={{ marginTop: "0.15rem", fontSize: "0.82rem", opacity: 0.85 }}>
                  skipped {bulkAssign.skipped}
                  {" • "}failed {bulkAssign.failed}
                </div>
                {bulkAssign.currentGame && (
                  <div style={{ marginTop: "0.2rem", fontSize: "0.82rem", opacity: 0.85 }}>
                    Current game: {bulkAssign.currentGame}
                    {bulkAssign.stopRequested ? " (stopping...)" : ""}
                  </div>
                )}
                {!!bulkAssign.message && (
                  <div style={{ marginTop: "0.2rem", fontSize: "0.82rem", opacity: 0.85 }}>
                    {bulkAssign.message}
                  </div>
                )}
              </div>
            )}
          </div>
        </PanelSectionRow>
        <PanelSectionRow>
          <div
            style={{
              width: "100%",
              display: "flex",
              flexDirection: "column",
              gap: "0.45rem",
            }}
          >
            <button
              className="DialogButton themedeck-fit themedeck-wrap"
              onClick={() => setShowMissingGames((prev) => !prev)}
              style={{
                textAlign: "left",
                fontSize: "0.92rem",
                paddingRight: "0.65rem",
                paddingLeft: "0.65rem",
              }}
            >
              {showMissingGames ? "Hide games without music" : "Show games without music"}
            </button>
            {showMissingGames ? (
              <div
                style={{
                  width: "100%",
                  borderRadius: "0.4rem",
                  background: "rgba(255,255,255,0.05)",
                  padding: "0.55rem 0.65rem",
                  maxHeight: "16rem",
                  overflowY: "auto",
                  overflowX: "hidden",
                }}
              >
                {missingGameNameStats.total > 0 ? (
                  <>
                    <div style={{ fontSize: "0.82rem", opacity: 0.9, marginBottom: "0.35rem" }}>
                      {missingGameNameStats.resolved}/{missingGameNameStats.total} names resolved
                      {" • "}pending {missingGameNameStats.pending}
                      {" • "}unavailable {missingGameNameStats.failed}
                      {missingResolveInFlightCount > 0
                        ? ` • checking ${missingResolveInFlightCount}`
                        : ""}
                    </div>
                    <div
                      style={{
                        width: "100%",
                        height: "0.5rem",
                        borderRadius: "0.35rem",
                        background: "rgba(255,255,255,0.16)",
                        overflow: "hidden",
                        marginBottom: "0.45rem",
                      }}
                    >
                      <div
                        style={{
                          width: `${missingGameNameStats.percent}%`,
                          height: "100%",
                          background: "rgba(98, 168, 255, 0.95)",
                          transition: "width 0.25s ease",
                        }}
                      />
                    </div>
                    {missingGameNameStats.pending > 0 && missingGamesList.length === 0 ? (
                      <div style={{ opacity: 0.8, fontSize: "0.86rem", marginBottom: "0.25rem" }}>
                        Resolving game names...
                      </div>
                    ) : null}
                    {missingGamesList.map((game) => (
                      <div
                        key={game.appid}
                        style={{
                          padding: "0.22rem 0",
                          fontSize: "0.86rem",
                          overflowWrap: "anywhere",
                          wordBreak: "break-word",
                          color:
                            game.status === "failed"
                              ? "rgba(255, 200, 200, 0.92)"
                              : "inherit",
                        }}
                      >
                        {game.name} ({game.appid})
                      </div>
                    ))}
                  </>
                ) : (
                  <div style={{ opacity: 0.8, fontSize: "0.86rem" }}>
                    No games are missing music.
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </PanelSectionRow>
      </PanelSection>
      <PanelSection title="Global / ambient track">
        {!globalTrack ? (
          <PanelSectionRow>
            <div>No global track selected.</div>
          </PanelSectionRow>
        ) : (
          <PanelSectionRow>
            <Focusable style={{ width: "100%" }}>
              <div style={{ fontWeight: 600, overflowWrap: "anywhere" }}>
                {globalTrack.filename}
              </div>
              <div style={{ opacity: 0.8, fontSize: "0.9rem", overflowWrap: "anywhere" }}>
                {globalTrack.path}
              </div>
              <div
                style={{
                  display: "flex",
                  gap: "0.5rem",
                  marginTop: "0.5rem",
                  flexWrap: "nowrap",
                }}
              >
                <button
                  className="DialogButton"
                  style={{
                    width: "3rem",
                    height: "2.6rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: 0,
                  }}
                  title={
                    playback.appId === GLOBAL_AMBIENT_APP_ID &&
                    playback.status === "playing"
                      ? "Pause preview"
                      : "Preview track"
                  }
                  onClick={handleGlobalPreviewToggle}
                >
                  {playback.appId === GLOBAL_AMBIENT_APP_ID &&
                  playback.status === "playing" ? (
                    <FaPause />
                  ) : (
                    <FaPlay />
                  )}
                </button>
                <button
                  className="DialogButton"
                  style={{
                    width: "3rem",
                    height: "2.6rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: 0,
                  }}
                  title="Remove global ambient music"
                  onClick={handleRemoveGlobalTrack}
                >
                  <FaTrash />
                </button>
              </div>
              <div style={{ marginTop: "0.5rem" }}>
                <SliderField
                  value={Math.round(globalTrack.volume * 100)}
                  label="Volume"
                  min={0}
                  max={100}
                  step={5}
                  valueSuffix="%"
                  showValue
                  onChange={handleGlobalVolumeChange}
                />
              </div>
              <div style={{ marginTop: "0.35rem" }}>
                <SliderField
                  value={globalTrack.startOffset}
                  label="Start skip"
                  min={0}
                  max={30}
                  step={0.25}
                  valueSuffix="s"
                  showValue
                  onChange={handleGlobalStartOffsetChange}
                />
              </div>
              <div style={{ marginTop: "0.35rem" }}>
                <ToggleField
                  checked={globalTrack.loop}
                  label="Loop track"
                  description="Play continuously when this track is active."
                  onChange={handleGlobalLoopChange}
                />
              </div>
            </Focusable>
          </PanelSectionRow>
        )}
      </PanelSection>
      <PanelSection title="Store-only track">
        {!storeTrack ? (
          <PanelSectionRow>
            <div>No store-only track selected.</div>
          </PanelSectionRow>
        ) : (
          <PanelSectionRow>
            <Focusable style={{ width: "100%" }}>
              <div style={{ fontWeight: 600, overflowWrap: "anywhere" }}>
                {storeTrack.filename}
              </div>
              <div style={{ opacity: 0.8, fontSize: "0.9rem", overflowWrap: "anywhere" }}>
                {storeTrack.path}
              </div>
              <div
                style={{
                  display: "flex",
                  gap: "0.5rem",
                  marginTop: "0.5rem",
                  flexWrap: "nowrap",
                }}
              >
                <button
                  className="DialogButton"
                  style={{
                    width: "3rem",
                    height: "2.6rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: 0,
                  }}
                  title={
                    playback.appId === STORE_TRACK_APP_ID &&
                    playback.status === "playing"
                      ? "Pause preview"
                      : "Preview track"
                  }
                  onClick={handleStorePreviewToggle}
                >
                  {playback.appId === STORE_TRACK_APP_ID &&
                  playback.status === "playing" ? (
                    <FaPause />
                  ) : (
                    <FaPlay />
                  )}
                </button>
                <button
                  className="DialogButton"
                  style={{
                    width: "3rem",
                    height: "2.6rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: 0,
                  }}
                  title="Remove store-only music"
                  onClick={handleRemoveStoreTrack}
                >
                  <FaTrash />
                </button>
              </div>
              <div style={{ marginTop: "0.5rem" }}>
                <SliderField
                  value={Math.round(storeTrack.volume * 100)}
                  label="Volume"
                  min={0}
                  max={100}
                  step={5}
                  valueSuffix="%"
                  showValue
                  onChange={handleStoreVolumeChange}
                />
              </div>
              <div style={{ marginTop: "0.35rem" }}>
                <SliderField
                  value={storeTrack.startOffset}
                  label="Start skip"
                  min={0}
                  max={30}
                  step={0.25}
                  valueSuffix="s"
                  showValue
                  onChange={handleStoreStartOffsetChange}
                />
              </div>
              <div style={{ marginTop: "0.35rem" }}>
                <ToggleField
                  checked={storeTrack.loop}
                  label="Loop track"
                  description="Play continuously when this track is active."
                  onChange={handleStoreLoopChange}
                />
              </div>
            </Focusable>
          </PanelSectionRow>
        )}
      </PanelSection>
      <PanelSection title="ThemeDeck volume">
        <PanelSectionRow>
          <div style={{ width: "100%" }}>
            <div style={{ fontWeight: 600 }}>Volume mode</div>
            <div style={{ opacity: 0.8, fontSize: "0.85rem" }}>
              Choose how master volume, scope levels, and each playlist's Volume
              combine. Default keeps the legacy Master override behavior.
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "0.35rem",
                marginTop: "0.45rem",
              }}
              role="radiogroup"
              aria-label="Volume mode"
            >
              {(
                [
                  {
                    value: "override",
                    label: "Master override (legacy)",
                    description:
                      "At master 100%, playlist volume is used; below 100%, master replaces playlist volume. Scope level multiplies the result.",
                  },
                  {
                    value: "multiply",
                    label: "Multiply",
                    description:
                      "Master × scope level × playlist volume, capped at 100%.",
                  },
                  {
                    value: "track-priority",
                    label: "Playlist priority",
                    description:
                      "A playlist volume below 100% replaces master; at 100%, master is used. Scope level multiplies the result.",
                  },
                ] as Array<{
                  value: VolumeMode;
                  label: string;
                  description: string;
                }>
              ).map((option) => (
                <button
                  key={option.value}
                  className="DialogButton themedeck-fit themedeck-wrap"
                  onClick={() => setVolumeMode(option.value)}
                  role="radio"
                  aria-checked={volumeMode === option.value}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: "0.5rem",
                    justifyContent: "flex-start",
                    width: "100%",
                    boxSizing: "border-box",
                    whiteSpace: "normal",
                    textAlign: "left",
                    fontSize: "0.92rem",
                    paddingRight: "0.65rem",
                    paddingLeft: "0.65rem",
                    border:
                      volumeMode === option.value
                        ? "1px solid rgba(120, 180, 255, 0.85)"
                        : undefined,
                  }}
                >
                  <span style={{ minWidth: "1.4rem", textAlign: "center" }}>
                    {volumeMode === option.value ? "(x)" : "( )"}
                  </span>
                  <span
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.1rem",
                    }}
                  >
                    <span>{option.label}</span>
                    <span
                      style={{
                        opacity: 0.75,
                        fontSize: "0.78rem",
                        lineHeight: 1.25,
                      }}
                    >
                      {option.description}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </PanelSectionRow>
        <PanelSectionRow>
          <div style={{ width: "100%" }}>
            <SliderField
              value={masterVolume}
              label="Master volume override"
              min={1}
              max={100}
              step={1}
              valueSuffix="%"
              showValue
              onChange={setMasterVolume}
            />
          </div>
        </PanelSectionRow>
        <PanelSectionRow>
          <div style={{ width: "100%" }}>
            <div style={{ fontWeight: 600 }}>Scope levels</div>
            <div style={{ opacity: 0.8, fontSize: "0.85rem" }}>
              Global multipliers for game, ambient, and Store music. Defaults are
              100% and existing per-playlist volumes are unchanged.
            </div>
            <SliderField
              value={gameVolumeLevel}
              label="Game music level"
              min={0}
              max={100}
              step={1}
              valueSuffix="%"
              showValue
              onChange={setGameVolumeLevel}
            />
            <SliderField
              value={ambientVolumeLevel}
              label="Ambient music level"
              min={0}
              max={100}
              step={1}
              valueSuffix="%"
              showValue
              onChange={setAmbientVolumeLevel}
            />
            <SliderField
              value={storeVolumeLevel}
              label="Store music level"
              min={0}
              max={100}
              step={1}
              valueSuffix="%"
              showValue
              onChange={setStoreVolumeLevel}
            />
            <div style={{ opacity: 0.78, fontSize: "0.84rem", marginTop: "0.35rem" }}>
              Final volume = selected mode result × scope level, capped at 100%.
              A scope level of 0 always mutes that music. Playlist volume 0
              mutes in Multiply and Playlist priority modes; legacy Master
              override still takes precedence when master is below 100%.
              Boost above 100% is not included.
            </div>
          </div>
        </PanelSectionRow>
      </PanelSection>
      </div>
    </ScrollPanel>
  );
};

const ChangeTheme = ({scope}: {scope?: "global" | "store"}) => {
  const params = useParams<{ appid?: string }>();
  const appId = scope === "global" ? GLOBAL_AMBIENT_APP_ID : scope === "store" ? STORE_TRACK_APP_ID : Number(params?.appid);
  const assignmentKey = scope === "global" ? "__global__" : scope === "store" ? "__store__" : String(appId);
  const selectionName = scope === "global" ? "Ambient music" : scope === "store" ? "Store music" : getDisplayName(appId);
  const normalizeSelection = useCallback((data: RawTrackMap | null | undefined) => normalizeTracks(scope ? (data?.[assignmentKey] ? {[appId]: data[assignmentKey]} : {}) : data, !scope)[appId] ?? null, [appId, assignmentKey, scope]);
  const [musicPanel, setMusicPanel] = useState<"settings" | "files" | "storage" | null>(null);
  const [showYouTubeSetup, setShowYouTubeSetup] = useState(false);
  const [track, setTrack] = useState<GameTrack | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentDir, setCurrentDir] = useState("");
  const [browser, setBrowser] = useState<DirectoryListing>({
    path: "",
    parent: "",
    dirs: [],
    files: [],
  });
  const [directoryShortcuts, setDirectoryShortcuts] = useState<
    Array<{label: string; path: string}>
  >([]);
  const [browserLoading, setBrowserLoading] = useState(true);
  const [ytDlpStatus, setYtDlpStatus] = useState<YtDlpStatus>({
    installed: false,
  });
  const [ytDlpBusy, setYtDlpBusy] = useState(false);
  const [firefoxCookiesBusy, setFirefoxCookiesBusy] = useState(false);
  const [youtubeQuery, setYoutubeQuery] = useState("");
  const [directMediaUrl, setDirectMediaUrl] = useState("");
  const [youtubeLoading, setYoutubeLoading] = useState(false);
  const [youtubeResults, setYoutubeResults] = useState<YouTubeSearchResult[]>([]);
  const [youtubeError, setYoutubeError] = useState("");
  const [downloadingVideoId, setDownloadingVideoId] = useState<string | null>(null);
  const [routePathname, setRoutePathname] = useState<string>(
    window.location.pathname || ""
  );
  const [selectedYouTubeId, setSelectedYouTubeId] = useState<string | null>(null);
  const pageRef = useRef<HTMLDivElement | null>(null);
  const youtubeActionRefs = useRef<Record<string, HTMLElement | null>>({});
  const youtubeSearchButtonRef = useRef<HTMLElement | null>(null);
  const localBrowseButtonRef = useRef<HTMLElement | null>(null);
  const assignedVideoIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of [track, ...(track?.additionalTracks ?? [])]) {
      if (item?.youtubeId) ids.add(item.youtubeId);
      for (const source of [item?.filename, item?.path]) {
        for (const id of extractYouTubeIdsFromText(source)) ids.add(id);
      }
    }
    return ids;
  }, [track]);
  const assignedNavidromeIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of [track, ...(track?.additionalTracks ?? [])]) {
      if (item?.navidromeId) ids.add(item.navidromeId);
    }
    return ids;
  }, [track]);
  const [previewLoadingVideoId, setPreviewLoadingVideoId] = useState<string | null>(
    null
  );
  const [previewingVideoId, setPreviewingVideoId] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewObjectUrlRef = useRef<string | null>(null);
  const playback = usePlaybackStateValue();
  const navigateBack = useCallback(() => Navigation.NavigateBack(), []);

  const loadTrack = useCallback(async () => {
    if (!appId) return;
    setLoading(true);
    try {
      const data = await fetchTracks();
      setTrack(normalizeSelection(data));
    } catch (error) {
      console.error("[ThemeDeck] failed to load track", error);
    } finally {
      setLoading(false);
    }
  }, [appId, normalizeSelection]);

  useEffect(() => {
    loadTrack();
  }, [loadTrack]);

  useEffect(() => {
    let lastPath = window.location.pathname || "";
    const intervalId = window.setInterval(() => {
      const currentPath = window.location.pathname || "";
      if (currentPath !== lastPath) {
        lastPath = currentPath;
        setRoutePathname(currentPath);
      }
    }, 150);
    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    const routeAppId = getThemeDeckRouteAppId(routePathname);
    const targetAppId = appId || routeAppId;
    if (!targetAppId) return;
    setYoutubeError("");
    setYoutubeResults([]);
    setYoutubeQuery("");
    const nextQuery = sanitizeYouTubeQuery(scope ? (scope === "global" ? "ambient game music" : "game store background music") : `${getDisplayName(targetAppId)} theme music`);
    setYoutubeQuery(nextQuery);
    const delayedRefresh = window.setTimeout(() => {
      setYoutubeQuery(sanitizeYouTubeQuery(scope ? (scope === "global" ? "ambient game music" : "game store background music") : `${getDisplayName(targetAppId)} theme music`));
    }, 250);
    return () => {
      window.clearTimeout(delayedRefresh);
    };
  }, [appId, routePathname]);

  useEffect(() => {
    if (!youtubeResults.length) {
      setSelectedYouTubeId(null);
      return;
    }
    const currentlySelected = youtubeResults.find((item) => item.id === selectedYouTubeId);
    if (!currentlySelected) {
      setSelectedYouTubeId(youtubeResults[0].id);
    }
  }, [youtubeResults, selectedYouTubeId]);

  const refreshYtDlpStatus = useCallback(
    async (silent = false) => {
      try {
        const status = await getYtDlpStatus();
        setYtDlpStatus(status);
      } catch (error) {
        console.error("[ThemeDeck] yt-dlp status failed", error);
        if (!silent) {
          toaster.toast({
            title: "ThemeDeck",
            body: "Failed to read yt-dlp status",
          });
        }
      }
    },
    []
  );

  useEffect(() => {
    refreshYtDlpStatus(true);
  }, [refreshYtDlpStatus]);

  const handleFirefoxCookiesChange = async (enabled: boolean) => {
    if (firefoxCookiesBusy) {
      return;
    }
    const previous = Boolean(ytDlpStatus.firefox_cookies_enabled);
    setFirefoxCookiesBusy(true);
    setYtDlpStatus((current) => ({
      ...current,
      cookies_browser: enabled ? "firefox" : "",
      firefox_cookies_enabled: enabled,
    }));
    try {
      const status = await setYouTubeFirefoxCookies(enabled);
      setYtDlpStatus(status);
    } catch (error) {
      console.error("[ThemeDeck] Firefox cookie setting failed", error);
      setYtDlpStatus((current) => ({
        ...current,
        cookies_browser: previous ? "firefox" : "",
        firefox_cookies_enabled: previous,
      }));
      toaster.toast({
        title: "ThemeDeck",
        body: `Failed to save Firefox cookie setting: ${getErrorMessage(
          error,
          "Unknown settings error"
        )}`,
      });
    } finally {
      setFirefoxCookiesBusy(false);
    }
  };

  const refreshDirectory = useCallback(
    async (nextDir?: string) => {
      if (!appId) return;
      setBrowserLoading(true);
      try {
        const listing = await listDirectory(nextDir);
        setBrowser(listing);
        setCurrentDir(listing.path);
        rememberMusicDirectory(listing.path);
      } catch (error) {
        console.error("[ThemeDeck] list directory failed", error);
      } finally {
        setBrowserLoading(false);
      }
    },
    [appId]
  );

  useEffect(() => {
    let cancelled = false;
    const initBrowser = async () => {
      let roots: LocalFileRoots | null = null;
      try {
        roots = await getLocalFileRoots();
      } catch (error) {
        console.error("[ThemeDeck] local file roots failed", error);
      }
      if (cancelled) return;
      if (Array.isArray(roots?.shortcuts) && roots.shortcuts.length) {
        setDirectoryShortcuts(roots.shortcuts);
      }
      await refreshDirectory(readLastMusicDirectory(roots?.home || undefined));
    };
    void initBrowser();
    return () => {
      cancelled = true;
    };
  }, [appId, refreshDirectory]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      focusFirstInteractiveElement(
        pageRef.current,
        "button, [role='button'], [role='radio'], [tabindex]:not([tabindex='-1'])"
      );
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [appId]);

  useEffect(
    () => () => {
      const preview = previewAudioRef.current;
      if (preview) {
        preview.pause();
        preview.src = "";
        previewAudioRef.current = null;
      }
    },
    []
  );

  const saveFromPath = async (fullPath: string) => {
    if (!appId) return;
    try {
      const filename = getPathBasename(fullPath) || "track";
      if (scope === "global") await assignGlobalTrack(fullPath, filename);
      else if (scope === "store") await assignStoreTrack(fullPath, filename);
      else await assignTrack(appId, fullPath, filename);
      window.dispatchEvent(new Event(TRACKS_UPDATED_EVENT));
      await loadTrack();
      toaster.toast({
        title: "ThemeDeck",
        body: `Added track for ${selectionName}. Existing songs kept.`,
      });
    } catch (error) {
      console.error("[ThemeDeck] save from path failed", error);
      const message =
        error instanceof Error && error.message
          ? error.message
          : "Unable to add that file";
      console.error("[ThemeDeck] save from path detailed error", {
        app: appId,
        message,
        error,
        fullPath,
      });
      toaster.toast({
        title: "ThemeDeck",
        body: `Unable to add file (${fullPath}): ${message}`,
      });
    }
  };

  const handleYouTubeSearch = async (overrideQuery?: string) => {
    const query = (overrideQuery ?? youtubeQuery).trim();
    if (!query) {
      toaster.toast({
        title: "ThemeDeck",
        body: "Enter a search query first",
      });
      return;
    }
    setYoutubeLoading(true);
    setYoutubeError("");
    const searchStartedAt = Date.now();
    logClient("info", "youtube_search_started", {
      appId,
      query,
      build: BUILD_ID,
      installed: ytDlpStatus.installed,
      ready: ytDlpStatus.ready,
      denoInstalled: ytDlpStatus.deno_installed,
    });
    try {
      const response = await searchYouTube(query, 20);
      logClient("info", "youtube_search_results", {
        appId,
        count: response?.results?.length ?? 0,
        displayedCount: (response?.results ?? []).filter(
          result => !result.duration || result.duration <= 15 * 60
        ).length,
        elapsedMs: Date.now() - searchStartedAt,
      });
      setYoutubeResults(
        (response?.results ?? []).filter(
          (result) => !result.duration || result.duration <= 15 * 60
        )
      );
    } catch (error) {
      console.error("[ThemeDeck] youtube search failed", error);
      const message = getErrorMessage(error, "Unknown search error");
      logClient("error", "youtube_search_failed", {
        appId, error: message, elapsedMs: Date.now() - searchStartedAt,
      });
      setYoutubeError(message);
      toaster.toast({
        title: "ThemeDeck",
        body: `YouTube search failed: ${message}`,
      });
    } finally {
      setYoutubeLoading(false);
      refreshYtDlpStatus(true);
    }
  };

  const stopPreview = () => {
    const preview = previewAudioRef.current;
    if (!preview) return;
    preview.pause();
    preview.currentTime = 0;
    preview.src = "";
    if (previewObjectUrlRef.current) {
      URL.revokeObjectURL(previewObjectUrlRef.current);
      previewObjectUrlRef.current = null;
    }
    setPreviewingVideoId(null);
  };

  const handleYouTubePreview = async (result: YouTubeSearchResult) => {
    if (previewingVideoId === result.id) {
      stopPreview();
      return;
    }
    setPreviewLoadingVideoId(result.id);
    setYoutubeError("");
    try {
      const response = await getYouTubePreviewStream(result.webpage_url);
      let previewUrl = (response?.stream_url || "").trim();
      if (!previewUrl && response?.data) {
        if (previewObjectUrlRef.current) {
          URL.revokeObjectURL(previewObjectUrlRef.current);
          previewObjectUrlRef.current = null;
        }
        previewUrl = decodePayloadToObjectUrl({
          data: response.data,
          mime: response.mime,
          mtime: response.mtime,
        });
        previewObjectUrlRef.current = previewUrl;
      }
      if (!previewUrl) {
        throw new Error("No preview audio returned");
      }
      let preview = previewAudioRef.current;
      if (!preview) {
        preview = new Audio();
        preview.preload = "none";
        try {
          preview.setAttribute("data-themedeck-audio", "preview");
        } catch (_ignored) {
          // no-op
        }
        previewAudioRef.current = preview;
      }
      preview.onended = () => {
        setPreviewingVideoId(null);
      };
      preview.onerror = () => {
        setPreviewingVideoId(null);
      };
      preview.pause();
      preview.currentTime = 0;
      preview.src = previewUrl;
      await preview.play();
      setPreviewingVideoId(result.id);
    } catch (error) {
      const message = getErrorMessage(error, "Preview failed");
      setYoutubeError(`Preview failed: ${message}`);
      console.error("[ThemeDeck] youtube preview failed", error);
      toaster.toast({
        title: "ThemeDeck",
        body: `Preview failed: ${message}`,
      });
      setPreviewingVideoId(null);
    } finally {
      setPreviewLoadingVideoId(null);
      refreshYtDlpStatus(true);
    }
  };

  const handleDirectMediaDownload = async () => {
    const url = directMediaUrl.trim();
    if (!appId || !url) return;
    await handleYouTubeDownload({
      id: "direct-media-url",
      title: url,
      webpage_url: url,
    });
  };

  const handleYouTubeDownload = async (result: YouTubeSearchResult) => {
    if (!appId) return;
    setDownloadingVideoId(result.id);
    setYoutubeError("");
    try {
      const response = await downloadYouTubeAudio(appId, result.webpage_url);
      setTrack(normalizeSelection(response?.tracks));
      window.dispatchEvent(new Event(TRACKS_UPDATED_EVENT));
      toaster.toast({
        title: "ThemeDeck",
        body: `Added "${response.filename}" for ${selectionName}. Existing songs kept.`,
      });
    } catch (error) {
      console.error("[ThemeDeck] youtube download failed", error);
      const message = getErrorMessage(error, "Unknown download error");
      const sourceLabel = result.id === "direct-media-url" ? "Media" : "YouTube";
      setYoutubeError(`${sourceLabel} download failed: ${message}`);
      toaster.toast({
        title: "ThemeDeck",
        body: `${sourceLabel} download failed: ${message}`,
      });
    } finally {
      setDownloadingVideoId(null);
      refreshYtDlpStatus(true);
    }
  };

  const joinPath = (base: string, child: string) => {
    if (!base) return child;
    const separator = base.includes("\\") ? "\\" : "/";
    if (base === "/") return `/${child}`;
    if (/^[A-Za-z]:[\\/]?$/.test(base)) {
      return `${base.replace(/[\\/]*$/, separator)}${child}`;
    }
    return `${base.replace(/[\\/]+$/, "")}${separator}${child}`;
  };

  const goUp = () => {
    const parent =
      typeof browser.parent === "string"
        ? browser.parent
        : currentDir.replace(/[\\/][^\\/]+$/, "");
    if (!parent || parent === currentDir) return;
    refreshDirectory(parent);
  };

  const handleDirClick = (dir: string) => {
    refreshDirectory(joinPath(currentDir, dir));
  };

  const handleFileClick = (file: string) => {
    saveFromPath(joinPath(currentDir, file));
  };

  const handleRemove = async () => {
    if (!appId) return;
    try {
      if (scope === "global") { await deleteGlobalTrack(); latestGlobalTrackForAutoPlay = null; clearGlobalAmbientResumeSnapshot(); }
      else if (scope === "store") { await deleteStoreTrack(); latestStoreTrackForAutoPlay = null; }
      else await deleteTrack(appId);
      delete latestTracksForAutoPlay[appId];
      if (playbackState.appId === appId) {
        ++playInvocationCounter;
        stopPlayback(false, "unassign_game_track");
      }
      window.dispatchEvent(new Event(TRACKS_UPDATED_EVENT));
      setTrack(null);
      toaster.toast({
        title: "ThemeDeck",
        body: `Unassigned music for ${selectionName}. File kept; use Manage storage to delete downloads.`,
      });
    } catch (error) {
      console.error("[ThemeDeck] route remove failed", error);
    }
  };

  const handleTrackVolumeChange = async (value: number) => {
    if (!track || !appId) return;
    const normalizedVolume = clamp(value / 100);
    const nextTrack = { ...track, volume: normalizedVolume };
    setTrack(nextTrack);
    applyVolumeToActiveTrack(appId, normalizedVolume);
    try {
      const updated = scope === "global" ? {[assignmentKey]: await updateGlobalVolume(normalizedVolume)} : scope === "store" ? {[assignmentKey]: await updateStoreVolume(normalizedVolume)} : await updateTrackVolume(appId, normalizedVolume);
      setTrack(normalizeSelection(updated) ?? nextTrack);
      window.dispatchEvent(new Event(TRACKS_UPDATED_EVENT));
    } catch (error) {
      console.error("[ThemeDeck] route volume update failed", error);
      toaster.toast({
        title: "ThemeDeck",
        body: "Couldn't save volume",
      });
    }
  };

  const handleTrackStartOffsetChange = async (value: number) => {
    if (!track || !appId) return;
    const normalizedOffset = clamp(value, 0, 30);
    const nextTrack = { ...track, startOffset: normalizedOffset };
    setTrack(nextTrack);
    applyStartOffsetToActiveTrack(appId, normalizedOffset);
    try {
      const updated = scope === "global" ? {[assignmentKey]: await updateGlobalStartOffset(normalizedOffset)} : scope === "store" ? {[assignmentKey]: await updateStoreStartOffset(normalizedOffset)} : await updateTrackStartOffset(appId, normalizedOffset);
      setTrack(normalizeSelection(updated) ?? nextTrack);
      window.dispatchEvent(new Event(TRACKS_UPDATED_EVENT));
    } catch (error) {
      console.error("[ThemeDeck] route start offset update failed", error);
      toaster.toast({
        title: "ThemeDeck",
        body: "Couldn't save song start truncation",
      });
    }
  };

  const handleTrackLoopChange = async (value: boolean) => {
    if (!track || !appId) return;
    const nextTrack = { ...track, loop: value };
    setTrack(nextTrack);
    applyLoopToActiveTrack(appId, value);
    try {
      const updated = scope === "global" ? {[assignmentKey]: await updateGlobalLoop(value)} : scope === "store" ? {[assignmentKey]: await updateStoreLoop(value)} : await updateTrackLoop(appId, value);
      setTrack(normalizeSelection(updated) ?? nextTrack);
      window.dispatchEvent(new Event(TRACKS_UPDATED_EVENT));
    } catch (error) {
      console.error("[ThemeDeck] route loop update failed", error);
      toaster.toast({
        title: "ThemeDeck",
        body: "Couldn't save loop setting",
      });
    }
  };

  const handleTrackLoopPointsChange = async (
    path: string,
    loopStart: number | null,
    loopEnd: number | null
  ) => {
    if (!track || !appId) return;
    const normalized =
      loopStart !== null && loopEnd !== null
        ? normalizeLoopPoints(loopStart, loopEnd)
        : null;
    if ((loopStart !== null || loopEnd !== null) && !normalized) {
      toaster.toast({
        title: "ThemeDeck",
        body: "Loop start must be less than loop end (0.25s steps).",
      });
      return;
    }
    const nextStart = normalized?.loopStart ?? null;
    const nextEnd = normalized?.loopEnd ?? null;
    const nextTrack = updatePlaylistTrackLoopPoints(
      track,
      path,
      nextStart,
      nextEnd
    );
    setTrack(nextTrack);
    applyLoopPointsToActiveTrack(appId, path, nextStart, nextEnd);
    try {
      const updated = await updateLoopPoints(
        assignmentKey,
        path,
        nextStart,
        nextEnd
      );
      setTrack(normalizeSelection(updated) ?? nextTrack);
      window.dispatchEvent(new Event(TRACKS_UPDATED_EVENT));
    } catch (error) {
      console.error("[ThemeDeck] route loop points update failed", error);
      toaster.toast({
        title: "ThemeDeck",
        body: "Couldn't save loop points",
      });
    }
  };

  const handleTrackPreviewToggle = () => {
    if (!track || !appId) return;
    if (playback.appId === appId && playback.status === "playing") {
      stopPlayback(false, "handleTrackPreviewToggle_manualPause");
      return;
    }
    playTrack(track, "manual");
  };

  const audioFiles = useMemo(
    () =>
      browser.files.filter((file) =>
        AUDIO_EXTENSIONS.some((ext) => file.toLowerCase().endsWith(`.${ext}`))
      ),
    [browser.files]
  );
  const focusYouTubeResultAction = (
    nextIndex: number,
    action: YouTubeResultAction
  ) => {
    if (!youtubeResults.length) return;
    const normalizedIndex =
      (nextIndex + youtubeResults.length) % youtubeResults.length;
    setSelectedYouTubeId(youtubeResults[normalizedIndex].id);
    window.setTimeout(() => {
      const refKey = `${normalizedIndex}:${action}`;
      const nextButton =
        youtubeActionRefs.current[refKey] ??
        document.querySelector<HTMLElement>(
          `[data-themedeck-youtube-result-index="${normalizedIndex}"]` +
            `[data-themedeck-youtube-action="${action}"]`
        );
      nextButton?.focus();
      scrollYouTubeResultIntoView(nextButton);
    }, 0);
  };
  const focusControllerElement = (element: HTMLElement | null) => {
    if (!element) return;
    element.focus();
    element.scrollIntoView({
      block: "center",
      inline: "nearest",
      behavior: "smooth",
    });
  };
  const handleYouTubeResultActionFocus = (
    result: YouTubeSearchResult,
    target: unknown
  ) => {
    setSelectedYouTubeId(result.id);
    scrollYouTubeResultIntoView(target);
  };
  const handleYouTubeResultActionDirection = (
    event: any,
    index: number,
    action: YouTubeResultAction,
    activate: () => void
  ) => {
    const button = Number(event?.detail?.button ?? event?.button);
    if (button === GamepadButton.OK) {
      event?.preventDefault?.();
      event?.stopPropagation?.();
      activate();
      return;
    }
    if (button === GamepadButton.DIR_UP && action === "download") {
      event?.preventDefault?.();
      event?.stopPropagation?.();
      focusYouTubeResultAction(index, "preview");
      return;
    }
    if (button === GamepadButton.DIR_DOWN && action === "preview") {
      event?.preventDefault?.();
      event?.stopPropagation?.();
      focusYouTubeResultAction(index, "download");
      return;
    }
    if (
      (button === GamepadButton.DIR_UP && action === "preview") ||
      (button === GamepadButton.DIR_DOWN && action === "download")
    ) {
      event?.preventDefault?.();
      event?.stopPropagation?.();
      return;
    }
    if (button === GamepadButton.DIR_LEFT && index === 0) {
      event?.preventDefault?.();
      event?.stopPropagation?.();
      focusControllerElement(youtubeSearchButtonRef.current);
      return;
    }
    if (button === GamepadButton.DIR_RIGHT && index === youtubeResults.length - 1) {
      event?.preventDefault?.();
      event?.stopPropagation?.();
      focusControllerElement(localBrowseButtonRef.current);
      return;
    }
    if (button !== GamepadButton.DIR_LEFT && button !== GamepadButton.DIR_RIGHT) {
      return;
    }
    event?.preventDefault?.();
    event?.stopPropagation?.();
    focusYouTubeResultAction(
      index + (button === GamepadButton.DIR_RIGHT ? 1 : -1),
      action
    );
  };
  if (!appId) {
    return (
      <ScrollPanel>
        <div style={{ padding: 24, paddingBottom: 120 }}>
          <PanelSection title="ThemeDeck">
            <PanelSectionRow>Invalid game id.</PanelSectionRow>
          </PanelSection>
        </div>
      </ScrollPanel>
    );
  }

  return (
    <ScrollPanel>
      <div
        ref={pageRef}
        className="themedeck-music-picker"
        style={{
          padding: 24,
          paddingTop: 64,
          paddingBottom: 70,
          minHeight: "100vh",
          boxSizing: "border-box",
        }}
      >
        <style>{`
          .themedeck-music-picker button.DialogButton { flex: 0 0 auto !important; width: auto !important; min-width: 0 !important; min-height: 28px !important; padding: 5px 10px !important; font-size: 12px !important; line-height: 1.2 !important; }
          .themedeck-compact-slider { padding: 6px 10px !important; min-height: 0 !important; margin: 0 !important; }
          .themedeck-compact-slider > div { display: flex !important; align-items: center !important; gap: 10px !important; padding: 0 !important; }
          .themedeck-compact-slider > div > div { margin: 0 !important; padding: 0 !important; min-width: 0 !important; }
          .themedeck-compact-slider > div > div:first-child { flex: 0 0 110px !important; }
          .themedeck-compact-slider > div > div:last-child { flex: 1 1 auto !important; }
          .themedeck-compact-slider [id$="_Label"] { display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 8px !important; font-size: 12px !important; line-height: 18px !important; margin: 0 !important; }
          .themedeck-compact-slider [id$="_Label"] * { font-size: 12px !important; line-height: 18px !important; }
          .themedeck-compact-slider .SliderControlPanelGroup, .themedeck-compact-slider [role="slider"], .themedeck-compact-slider .SliderControl { min-height: 24px !important; height: 24px !important; padding-top: 0 !important; padding-bottom: 0 !important; }
          .themedeck-compact-slider .SliderHandle { width: 8px !important; height: 16px !important; top: 4px !important; border-radius: 3px !important; transform: none !important; scale: 1 !important; box-shadow: none !important; }
          .themedeck-compact-slider .SliderTrack { position: absolute !important; height: 4px !important; top: 10px !important; margin: 0 !important; }
          .themedeck-compact-slider .SliderHandleContainer { height: 24px !important; top: 0 !important; margin: 0 !important; }
          .themedeck-music-picker input { font-size: 14px !important; }
        `}</style>
        <div style={{display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 12}}>
          <div style={{fontSize: 19, fontWeight: 700}}>Music for {selectionName}</div>
          <ControllerButton onClick={navigateBack} onCancel={navigateBack}>Done</ControllerButton>
        </div>
        <PanelSection title="Search YouTube • Add music">
          <PanelSectionRow><div style={{display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", gap: 12}}>
            <span style={{fontSize: 12, opacity: .75}}>{track ? "Download & Add keeps your existing songs." : "Find a soundtrack, preview it, then download."}</span>
            <ControllerButton onClick={() => setShowYouTubeSetup(!showYouTubeSetup)} onCancel={navigateBack}>{showYouTubeSetup ? "Hide setup" : "YouTube setup"}</ControllerButton>
          </div></PanelSectionRow>
          {showYouTubeSetup && <>          <PanelSectionRow>
            <div
              style={{
                width: "100%",
                display: "flex",
                flexDirection: "column",
                gap: "0.35rem",
              }}
            >
              <div style={{ fontWeight: 600 }}>
                {ytDlpStatus.installed
                  ? `yt-dlp ${formatYtDlpVersion(ytDlpStatus.version) || ""}`.trim()
                  : "yt-dlp not installed"}
              </div>
              {ytDlpStatus.path ? (
                <div style={{ fontFamily: "monospace", fontSize: "0.8rem", opacity: 0.8 }}>
                  {ytDlpStatus.path}
                </div>
              ) : null}
              <div style={{ fontSize: "0.82rem", opacity: 0.8 }}>
                {ytDlpStatus.deno_installed
                  ? `Deno ${ytDlpStatus.deno_version || "ready"}`
                  : "Deno not configured"}
                {` • Firefox cookies ${
                  ytDlpStatus.firefox_cookies_enabled ? "enabled" : "disabled"
                }`}
              </div>
              <div style={{ opacity: 0.8, fontSize: "0.85rem" }}>
                Search YouTube for game music, download audio locally, and assign it to
                this game. Enable Firefox cookies below if YouTube asks you to sign in.
              </div>
              {!ytDlpStatus.ready ? (
	                  <ControllerButton
	                    onCancel={navigateBack}
	                  onClick={async () => {
	                    if (ytDlpBusy) {
	                      return;
	                    }
	                    logClient("info", "yt_dlp_install_button_pressed", {
	                      appId,
	                      installed: ytDlpStatus.installed,
	                      version: ytDlpStatus.version || "",
	                      source: ytDlpStatus.source || "",
	                      path: ytDlpStatus.path || "",
	                    });
	                    setYtDlpBusy(true);
	                    toaster.toast({
	                      title: "ThemeDeck",
	                      body: "Installing/updating yt-dlp and Deno. This can take a minute.",
	                    });
	                    try {
	                      const status = await updateYtDlp();
	                      setYtDlpStatus(status);
	                      logClient("info", "yt_dlp_install_success", {
	                        appId,
	                        version: status.version || "",
	                        source: status.source || "",
	                        path: status.path || "",
	                        denoVersion: status.deno_version || "",
	                        denoPath: status.deno_path || "",
	                      });
	                      toaster.toast({
	                        title: "ThemeDeck",
	                        body: `YouTube support ready (yt-dlp ${
	                          formatYtDlpVersion(status.version) || "latest"
	                        }, Deno ${status.deno_version || "ready"})`,
	                      });
	                    } catch (error) {
	                      logClient("error", "yt_dlp_install_failed", {
	                        appId,
	                        error: getErrorMessage(error, "Unknown update error"),
	                      });
	                      toaster.toast({
	                        title: "ThemeDeck",
                        body: `Failed to install YouTube support: ${getErrorMessage(
                          error,
                          "Unknown update error"
                        )}`,
                      });
                    } finally {
                      setYtDlpBusy(false);
                      refreshYtDlpStatus(true);
                    }
                  }}
                  disabled={ytDlpBusy}
                  style={{ width: "fit-content" }}
                >
                  {ytDlpBusy
                    ? "Installing..."
                    : ytDlpStatus.installed
                      ? "Set up YouTube support"
                      : "Install YouTube support"}
                </ControllerButton>
              ) : null}
            </div>
          </PanelSectionRow>
          <PanelSectionRow>
            <ToggleField
              checked={Boolean(ytDlpStatus.firefox_cookies_enabled)}
              label="Use Firefox cookies for YouTube"
              description="Firefox must be installed and signed into YouTube. Leave this disabled unless YouTube requires authentication."
              onChange={handleFirefoxCookiesChange}
            />
          </PanelSectionRow>
</>}
          <PanelSectionRow>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr auto",
                width: "100%",
                gap: "0.5rem",
                alignItems: "center",
              }}
            >
              <TextField
                value={youtubeQuery}
                onChange={(event) => setYoutubeQuery(event.target.value)}
                style={{ width: "100%", minWidth: 0 }}
              />
              <ControllerButton
                buttonRef={(element) => {
                  youtubeSearchButtonRef.current = element;
                }}
                onCancel={navigateBack}
                onClick={() => handleYouTubeSearch()}
                disabled={youtubeLoading || ytDlpBusy}
                style={{ minWidth: 90 }}
              >
                {youtubeLoading ? "Searching..." : "Search YouTube"}
              </ControllerButton>
            </div>
          </PanelSectionRow>
          <PanelSectionRow>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr auto",
                width: "100%",
                gap: "0.5rem",
                alignItems: "center",
              }}
            >
              <TextField
                value={directMediaUrl}
                onChange={(event) => setDirectMediaUrl(event.target.value)}
                style={{ width: "100%", minWidth: 0 }}
              />
              <ControllerButton
                onCancel={navigateBack}
                onClick={() => handleDirectMediaDownload()}
                disabled={!directMediaUrl.trim() || downloadingVideoId !== null || ytDlpBusy}
                style={{ minWidth: 90 }}
              >
                {downloadingVideoId === "direct-media-url"
                  ? "Downloading..."
                  : "Download URL"}
              </ControllerButton>
            </div>
            <div style={{ fontSize: 12, opacity: 0.72, marginTop: 4 }}>
              Paste a YouTube, Bandcamp, or other supported yt-dlp media page URL.
              Local/private network URLs are rejected.
            </div>
          </PanelSectionRow>
          <PanelSectionRow>
            {youtubeError ? (
                <div
                  style={{
                    width: "100%",
                    padding: "0.55rem 0.7rem",
                    borderRadius: "0.35rem",
                    background: "rgba(255, 90, 90, 0.13)",
                    color: "#ffd7d7",
                    fontSize: "0.85rem",
                    lineHeight: 1.35,
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                  }}
                >
                  {youtubeError}
                </div>
            ) : null}
          </PanelSectionRow>
          <PanelSectionRow>
            {youtubeLoading ? (
              <Spinner />
            ) : (
              <div
                style={{
                  width: "100%",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.6rem",
                }}
              >
                <div
                  style={{
                    width: "100%",
                    display: "grid",
                    gap: "0.5rem",
                    gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
                    gridAutoRows: youtubeResults.length ? "14.5rem" : "auto",
                  }}
                >
                  {youtubeResults.map((result, resultIndex) => {
                    const duration = formatDuration(result.duration);
                    const thumbnailUrl = `https://i.ytimg.com/vi/${encodeURIComponent(
                      result.id
                    )}/hqdefault.jpg`;
                    const isCurrentlyAssigned = assignedVideoIds.has(result.id);
                    const isSelected = selectedYouTubeId === result.id;
                    return (
                      <div
                        key={result.id}
                        data-themedeck-youtube-result-card="true"
                        style={{
                          borderRadius: "0.4rem",
                          padding: "0.6rem",
                          background: isCurrentlyAssigned
                            ? "rgba(80, 190, 90, 0.22)"
                            : "rgba(255,255,255,0.05)",
                          border: isCurrentlyAssigned
                            ? "1px solid rgba(120, 230, 130, 0.75)"
                            : isSelected
                            ? "1px solid rgba(120, 180, 255, 0.85)"
                            : "1px solid transparent",
                          display: "flex",
                          flexDirection: "column",
                          gap: "0.28rem",
                          height: "calc(100% - 0.25rem)",
                          marginTop: "0.25rem",
                          minHeight: 0,
                          overflow: "hidden",
                          scrollMarginTop: "12rem",
                          scrollMarginBottom: "2rem",
                        }}
                      >
                        <div
                          style={{
                            minHeight: "1.1rem",
                            display: "flex",
                            gap: "0.25rem",
                            alignItems: "center",
                            flexWrap: "nowrap",
                            overflow: "hidden",
                          }}
                        >
                          {isSelected ? (
                            <span style={{ fontSize: "0.7rem", opacity: 0.92 }}>
                              Selected
                            </span>
                          ) : null}
                          {isCurrentlyAssigned ? (
                            <span
                              style={{
                                display: "inline-block",
                                maxWidth: "100%",
                                padding: "0.1rem 0.3rem",
                                borderRadius: "0.25rem",
                                background: "rgba(120, 230, 130, 0.2)",
                                color: "#b9fbc1",
                                fontWeight: 700,
                                fontSize: "0.68rem",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              }}
                            >
                              Currently assigned
                            </span>
                          ) : null}
                        </div>
                        <div
                          onClick={() => setSelectedYouTubeId(result.id)}
                          style={{ cursor: "pointer" }}
                        >
                          <img
                            src={thumbnailUrl}
                            alt={result.title}
                            style={{
                              width: "100%",
                              height: "4.5rem",
                              objectFit: "cover",
                              borderRadius: "0.35rem",
                              background: "rgba(0,0,0,0.25)",
                            }}
                          />
                        </div>
                        <div
                          style={{
                            fontWeight: 600,
                            fontSize: "0.82rem",
                            lineHeight: 1.18,
                            minHeight: "2rem",
                            maxHeight: "2rem",
                            overflow: "hidden",
                            display: "-webkit-box",
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: "vertical",
                            wordBreak: "break-word",
                          }}
                          title={result.title}
                        >
                          {result.title}
                        </div>
                        <div
                          style={{
                            opacity: 0.8,
                            fontSize: "0.72rem",
                            lineHeight: 1.15,
                            minHeight: "0.9rem",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {[result.uploader || "", duration].filter(Boolean).join("  |  ") ||
                            "YouTube"}
                        </div>
                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: "0.3rem",
                            marginTop: "auto",
                          }}
                        >
                          <ControllerButton
                            data-themedeck-youtube-result-index={resultIndex}
                            data-themedeck-youtube-action="preview"
                            buttonRef={(element) => {
                              youtubeActionRefs.current[`${resultIndex}:preview`] =
                                element;
                            }}
                            onCancel={navigateBack}
                            onGamepadFocus={(event: any) =>
                              handleYouTubeResultActionFocus(result, event?.target)
                            }
                            onButtonDown={(event: any) =>
                              handleYouTubeResultActionDirection(
                                event,
                                resultIndex,
                                "preview",
                                () => {
                                  setSelectedYouTubeId(result.id);
                                  handleYouTubePreview(result);
                                }
                              )
                            }
                            onGamepadDirection={(event: any) =>
                              handleYouTubeResultActionDirection(
                                event,
                                resultIndex,
                                "preview",
                                () => {
                                  setSelectedYouTubeId(result.id);
                                  handleYouTubePreview(result);
                                }
                              )
                            }
                            onClick={() => {
                              setSelectedYouTubeId(result.id);
                              handleYouTubePreview(result);
                            }}
                            disabled={
                              previewLoadingVideoId !== null || downloadingVideoId !== null
                            }
                            style={{
                              width: "100%",
                              minWidth: 0,
                              minHeight: "2rem",
                              whiteSpace: "nowrap",
                              fontSize: "0.75rem",
                              scrollMarginTop: "15rem",
                              scrollMarginBottom: "3rem",
                            }}
                          >
                            {previewLoadingVideoId === result.id
                              ? "Loading..."
                              : previewingVideoId === result.id
                              ? "Stop Preview"
                              : "Play Preview"}
                          </ControllerButton>
                          <ControllerButton
                            data-themedeck-youtube-result-index={resultIndex}
                            data-themedeck-youtube-action="download"
                            buttonRef={(element) => {
                              youtubeActionRefs.current[`${resultIndex}:download`] =
                                element;
                            }}
                            onCancel={navigateBack}
                            onGamepadFocus={(event: any) =>
                              handleYouTubeResultActionFocus(result, event?.target)
                            }
                            onButtonDown={(event: any) =>
                              handleYouTubeResultActionDirection(
                                event,
                                resultIndex,
                                "download",
                                () => {
                                  setSelectedYouTubeId(result.id);
                                  handleYouTubeDownload(result);
                                }
                              )
                            }
                            onGamepadDirection={(event: any) =>
                              handleYouTubeResultActionDirection(
                                event,
                                resultIndex,
                                "download",
                                () => {
                                  setSelectedYouTubeId(result.id);
                                  handleYouTubeDownload(result);
                                }
                              )
                            }
                            onClick={() => {
                              setSelectedYouTubeId(result.id);
                              handleYouTubeDownload(result);
                            }}
                            disabled={downloadingVideoId !== null}
                            style={{
                              width: "100%",
                              minWidth: 0,
                              minHeight: "2rem",
                              whiteSpace: "nowrap",
                              fontSize: "0.75rem",
                              scrollMarginTop: "15rem",
                              scrollMarginBottom: "3rem",
                            }}
                          >
                            {downloadingVideoId === result.id
                              ? "Downloading..."
                              : track ? "Download & Add" : "Download"}
                          </ControllerButton>
                        </div>
                      </div>
                    );
                  })}
                  {!youtubeResults.length && (
                    <div style={{ opacity: 0.7, whiteSpace: "nowrap" }}>
                      No results yet. Search for a game soundtrack above.
                    </div>
                  )}
                </div>
              </div>
            )}
          </PanelSectionRow>
        </PanelSection>

        <NavidromeMusic
          key={`${scope ?? "game"}-${appId}`}
          appId={appId}
          selectionName={selectionName}
          Button={ControllerButton}
          onCancel={navigateBack}
          hasExistingTrack={Boolean(track)}
          assignedSongIds={Array.from(assignedNavidromeIds)}
          onAssigned={(response) => {
            setTrack(normalizeSelection(response?.tracks));
            window.dispatchEvent(new Event(TRACKS_UPDATED_EVENT));
            void loadTrack();
            toaster.toast({
              title: "ThemeDeck",
              body: `Added "${response?.filename || "Navidrome song"}" for ${selectionName}. Existing songs kept.`,
            });
          }}
        />
        <AssignedPlaylist
          track={track}
          scope={assignmentKey}
          refresh={loadTrack}
          onLoopPointsChange={handleTrackLoopPointsChange}
        />
        <Focusable flow-children="row" style={{display: "flex", gap: 8, margin: "10px 0"}}>
          <ControllerButton onClick={() => setMusicPanel(musicPanel === "settings" ? null : "settings")} onCancel={navigateBack}>{musicPanel === "settings" ? "Hide playlist settings" : "Playlist settings"}</ControllerButton>
          <ControllerButton onClick={() => setMusicPanel(musicPanel === "files" ? null : "files")} onCancel={navigateBack}>{musicPanel === "files" ? "Hide local files" : "Browse local files"}</ControllerButton>
          <ControllerButton onClick={() => setMusicPanel(musicPanel === "storage" ? null : "storage")} onCancel={navigateBack}>{musicPanel === "storage" ? "Hide song storage" : "Song storage"}</ControllerButton>
        </Focusable>
        {musicPanel === "storage" && <SongStorage embedded Button={ControllerButton} onClose={() => setMusicPanel(null)} onChanged={() => { handleSongStorageChanged(); void loadTrack(); }} />}
        {musicPanel === "settings" && <div className="themedeck-compact-settings" style={{padding: 12, marginTop: 8, borderRadius: 6, background: "rgba(255,255,255,.04)"}}>
          <div style={{fontSize: 14, fontWeight: 700, marginBottom: 8}}>Playlist settings</div>
          {loading ? <Spinner /> : track ? <>
            <Focusable flow-children="row" style={{display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8}}>
              <ControllerButton onCancel={navigateBack} onClick={handleTrackPreviewToggle}>{playback.appId === appId && playback.status === "playing" ? "Pause" : "Play"}</ControllerButton>
              <ControllerButton onCancel={navigateBack} onClick={handleRemove}>Unassign all songs</ControllerButton>
              <DeleteAssignedSong assignment={assignmentKey} path={track.path} Button={ControllerButton} onDeleted={() => { handleSongStorageChanged(); void loadTrack(); }} />
            </Focusable>
            <Focusable style={{display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 24px"}}>
              <SliderField className="themedeck-compact-slider" value={Math.round(track.volume * 100)} label="Volume" min={0} max={100} step={5} valueSuffix="%" showValue onChange={handleTrackVolumeChange} />
              <SliderField className="themedeck-compact-slider" value={track.startOffset} label="Start skip" min={0} max={30} step={0.25} valueSuffix="s" showValue onChange={handleTrackStartOffsetChange} />
              <div style={{gridColumn: "1 / -1"}}><ToggleField checked={track.loop} label="Loop playlist" description="When a song has loop points, its selected section repeats instead of advancing to the next song." onChange={handleTrackLoopChange} /></div>
            </Focusable>
          </> : <div style={{fontSize: 13}}>No music selected yet.</div>}
        </div>}
        {musicPanel === "files" && <div style={{padding: 12, marginTop: 8, borderRadius: 6, background: "rgba(255,255,255,.04)"}}>
          <DownloadedMusicPicker Button={ControllerButton} onSelect={saveFromPath} onCancel={navigateBack} />
          <div style={{fontSize: 14, fontWeight: 700, marginBottom: 8}}>Local audio files</div>
            <div
              style={{
                width: "100%",
                display: "flex",
                flexDirection: "column",
                gap: "0.5rem",
              }}
            >
              <div
                style={{
                  display: "flex",
                  width: "100%",
                  gap: "0.5rem",
                  alignItems: "center",
                  flexWrap: "wrap",
                }}
              >
                <ControllerButton
                  buttonRef={(element) => {
                    localBrowseButtonRef.current = element;
                  }}
                  onCancel={navigateBack}
                  onClick={goUp}
                >
                  Up
                </ControllerButton>
                {directoryShortcuts.map((shortcut) => (
                  <ControllerButton
                    key={shortcut.label}
                    onCancel={navigateBack}
                    onClick={() => refreshDirectory(shortcut.path)}
                    style={{ minWidth: "6rem", whiteSpace: "nowrap" }}
                  >
                    {shortcut.label}
                  </ControllerButton>
                ))}
              </div>
              <div
                style={{
                  fontFamily: "monospace",
                  fontSize: "0.78rem",
                  lineHeight: 1.35,
                  opacity: 0.85,
                  wordBreak: "break-word",
                }}
              >
                {currentDir}
              </div>
            </div>
          <div style={{marginTop: 8, maxHeight: 240, overflowY: "auto"}}>
            {browserLoading ? (
              <Spinner />
            ) : (
              <div
                style={{
                  width: "100%",
                  display: "grid",
                  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                  gap: "4px",
                  paddingRight: "0.25rem",
                }}
              >
                {browser.dirs.map((dir) => (
                  <ControllerButton
                    key={`dir-${dir}`}
                    onCancel={navigateBack}
                    onClick={() => handleDirClick(dir)}
                    style={{
                      justifyContent: "flex-start",
                      minHeight: 28,
                      width: "100%",
                      textAlign: "left",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    📁 {dir}
                  </ControllerButton>
                ))}
                {audioFiles.map((file) => (
                  <ControllerButton
                    key={`file-${file}`}
                    onCancel={navigateBack}
                    onClick={() => handleFileClick(file)}
                    style={{
                      justifyContent: "flex-start",
                      minHeight: 28,
                      width: "100%",
                      textAlign: "left",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {track ? "Add" : "Assign"}: {file}
                  </ControllerButton>
                ))}
                {!browser.dirs.length && !audioFiles.length ? (
                  <div style={{ opacity: 0.6 }}>No folders or audio files here.</div>
                ) : null}
              </div>
            )}
          </div>
        </div>}
      </div>
    </ScrollPanel>
  );
};

const ChangeGlobalTheme = () => <ChangeTheme scope="global" />;
const ChangeStoreTheme = () => <ChangeTheme scope="store" />;

const handleSongStorageChanged = () => {
  // Drop stale references before stopPlayback schedules another autoplay pass.
  latestTracksForAutoPlay = {};
  latestGlobalTrackForAutoPlay = null;
  latestStoreTrackForAutoPlay = null;
  ++playInvocationCounter;
  stopPlayback(false, "storage_changed");
  clearAudioCache();
  window.dispatchEvent(new Event(TRACKS_UPDATED_EVENT));
};

export default definePlugin(() => {
  routerHook.addGlobalComponent("ThemeDeckNowPlaying", NowPlayingCard);
  const stopDeckShelves = startDeckShelvesIntegration(fetchTracks, getSteamLibraryGames);
  startLocationWatcher();
  startSteamAppWatchers();
  startAutoPlaybackCoordinator();
  const gamePatches = GAME_DETAIL_ROUTES.map((path) =>
    injectBridgeIntoRoute(path)
  );
  const appMenuCreationUnpatch = patchAppMenuCreation();
  const contextMenuUnpatch = patchContextMenuFocus();
  const showContextMenuUnpatch = patchShowContextMenu();
  routerHook.addRoute(
    "/themedeck/storage",
    () => <SongStorage Button={ControllerButton} onChanged={handleSongStorageChanged} />,
    { exact: true }
  );
  routerHook.addRoute(
    "/themedeck/global",
    () => <ChangeGlobalTheme />,
    { exact: true }
  );
  routerHook.addRoute(
    "/themedeck/store",
    () => <ChangeStoreTheme />,
    { exact: true }
  );
  routerHook.addRoute(
    "/themedeck/:appid",
    () => <ChangeTheme />,
    { exact: true }
  );

  return {
    name: "ThemeDeck",
    titleView: (
      <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.1 }}>
        <div className={staticClasses.Title}>ThemeDeck</div>
        <div style={{ fontSize: "0.68rem", opacity: 0.72, marginTop: "0.1rem" }}>
          {BUILD_LABEL.replace(/^ThemeDeck Build\s*/, "")}
        </div>
      </div>
    ),
    icon: <FaMusic />,
    content: <Content />,
    onDismount() {
      routerHook.removeGlobalComponent("ThemeDeckNowPlaying");
      stopDeckShelves();
      stopLocationWatcher();
      stopSteamAppWatchers();
      stopAutoPlaybackCoordinator();
      stopPlayback(false, "onDismount");
      clearAudioCache();
      appMenuCreationUnpatch?.();
      contextMenuUnpatch?.();
      showContextMenuUnpatch?.();
      gamePatches.forEach((patch, index) => {
        try {
          routerHook.removePatch(GAME_DETAIL_ROUTES[index], patch);
        } catch (error) {
          console.error("[ThemeDeck] remove patch failed", error);
        }
      });
      try {
        routerHook.removeRoute("/themedeck/:appid");
      } catch (error) {
        console.error("[ThemeDeck] remove route failed", error);
      }
      try {
        routerHook.removeRoute("/themedeck/global");
      } catch (error) {
        console.error("[ThemeDeck] remove global route failed", error);
      }
      try {
        routerHook.removeRoute("/themedeck/store");
        routerHook.removeRoute("/themedeck/storage");
      } catch (error) {
        console.error("[ThemeDeck] remove store route failed", error);
      }
    },
  };
});
