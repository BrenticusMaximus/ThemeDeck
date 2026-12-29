import { ComponentType, useEffect, useRef, useState } from "react";
import {
  Focusable,
  PanelSection,
  PanelSectionRow,
  Spinner,
  TextField,
  ToggleField,
} from "@decky/ui";
import { callable } from "@decky/api";
import { getErrorMessage } from "./error-message";

type NavidromeStatus = {
  configured: boolean;
  url: string;
  username: string;
  insecure_http: boolean;
  http_warning: string;
  connected?: boolean;
  ok?: boolean;
  server_version?: string;
  server_type?: string;
};

type NavidromeSong = {
  id: string;
  title: string;
  artist?: string;
  album?: string;
  duration?: number;
  suffix?: string;
  content_type?: string;
  size?: number;
  bit_rate?: number;
};

type NavidromeSearchResponse = {
  results: NavidromeSong[];
  limit: number;
  offset: number;
  has_more: boolean;
};

type NavidromeBackendTrack = {
  path: string;
  filename?: string;
  volume?: number;
  start_offset?: number;
  loop?: boolean;
  youtube_id?: string;
  navidrome_id?: string;
  app_id?: number;
  assigned_at?: number;
  additional_tracks?: NavidromeBackendTrack[];
};

export type NavidromeDownloadResponse = {
  tracks: Record<string, NavidromeBackendTrack>;
  path: string;
  filename: string;
  song_id: string;
  cached?: boolean;
};

const getNavidromeStatus = callable<[], NavidromeStatus>("get_navidrome_status");
const configureNavidrome = callable<
  [url: string, username: string, password: string, allowInsecureHttp: boolean],
  NavidromeStatus
>("configure_navidrome");
const testNavidromeConnection = callable<[], NavidromeStatus>(
  "test_navidrome_connection"
);
const clearNavidromeSettings = callable<[], NavidromeStatus>(
  "clear_navidrome_settings"
);
const searchNavidrome = callable<
  [query: string, limit?: number, offset?: number],
  NavidromeSearchResponse
>("search_navidrome");
const downloadNavidromeSong = callable<
  [appId: number, songId: string],
  NavidromeDownloadResponse
>("download_navidrome_song");

const PAGE_SIZE = 20;
const INSECURE_WARNING =
  "Warning: unencrypted HTTP sends credentials and music without TLS protection. Use HTTPS when possible and only connect to servers you trust.";

export const formatNavidromeDuration = (seconds?: number): string => {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) {
    return "";
  }
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remaining = total % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(remaining).padStart(2, "0")}`;
  }
  return `${minutes}:${String(remaining).padStart(2, "0")}`;
};

const errorTextStyle = {
  width: "100%",
  padding: "0.55rem 0.7rem",
  borderRadius: "0.35rem",
  background: "rgba(255, 90, 90, 0.13)",
  color: "#ffd7d7",
  fontSize: "0.85rem",
  lineHeight: 1.35,
  whiteSpace: "pre-wrap" as const,
  wordBreak: "break-word" as const,
};

type NavidromeMusicProps = {
  appId: number;
  selectionName: string;
  Button: ComponentType<any>;
  onCancel?: () => void;
  onAssigned: (response: NavidromeDownloadResponse) => void | Promise<void>;
  hasExistingTrack?: boolean;
  assignedSongIds?: string[];
};

export const NavidromeMusic = ({
  appId,
  selectionName,
  Button,
  onCancel,
  onAssigned,
  hasExistingTrack = false,
  assignedSongIds = [],
}: NavidromeMusicProps) => {
  const [status, setStatus] = useState<NavidromeStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [formUrl, setFormUrl] = useState("");
  const [formUsername, setFormUsername] = useState("");
  const [formPassword, setFormPassword] = useState("");
  const [allowInsecure, setAllowInsecure] = useState(false);
  const [settingsBusy, setSettingsBusy] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState("");
  const [settingsNotice, setSettingsNotice] = useState("");
  const [query, setQuery] = useState("");
  const [searchBusy, setSearchBusy] = useState(false);
  const [searched, setSearched] = useState(false);
  const [results, setResults] = useState<NavidromeSong[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [downloadSongId, setDownloadSongId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState("");
  const [downloadNotice, setDownloadNotice] = useState("");

  const mountedRef = useRef(true);
  const statusInFlightRef = useRef(false);
  const settingsInFlightRef = useRef(false);
  const searchInFlightRef = useRef(false);
  const downloadInFlightRef = useRef(false);
  const generationRef = useRef(0);

  const applyStatus = (next: NavidromeStatus) => {
    setStatus(next);
    setFormUrl(next.url || "");
    setFormUsername(next.username || "");
    setAllowInsecure(Boolean(next.insecure_http));
    setShowSettings(!next.configured);
  };

  const loadStatus = async (showError = true) => {
    if (statusInFlightRef.current) return;
    statusInFlightRef.current = true;
    setStatusLoading(true);
    if (showError) setStatusError("");
    try {
      const next = await getNavidromeStatus();
      if (!mountedRef.current) return;
      applyStatus(next);
      setFormPassword("");
    } catch (error) {
      if (!mountedRef.current) return;
      if (showError) {
        setStatusError(
          getErrorMessage(error, "Unable to read Navidrome connection status")
        );
        setShowSettings(true);
      }
    } finally {
      if (mountedRef.current) setStatusLoading(false);
      statusInFlightRef.current = false;
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    void loadStatus(true);
    return () => {
      mountedRef.current = false;
      generationRef.current += 1;
    };
  }, []);

  useEffect(() => {
    generationRef.current += 1;
    setQuery("");
    setResults([]);
    setHasMore(false);
    setSearched(false);
    setSearchError("");
    setDownloadError("");
    setDownloadNotice("");
    return () => {
      generationRef.current += 1;
    };
  }, [appId]);

  const handleConnect = async () => {
    if (settingsInFlightRef.current) return;
    const url = formUrl.trim();
    const username = formUsername.trim();
    const password = formPassword;
    if (!url) {
      setSettingsError("Navidrome server URL is required");
      return;
    }
    if (!username) {
      setSettingsError("Navidrome username is required");
      return;
    }
    if (!password) {
      setSettingsError(
        "Password is required. Enter it again to save Navidrome settings."
      );
      return;
    }
    settingsInFlightRef.current = true;
    setSettingsBusy("connect");
    setSettingsError("");
    setSettingsNotice("");
    let savedStatus: NavidromeStatus | null = null;
    try {
      const configured = await configureNavidrome(
        url,
        username,
        password,
        allowInsecure
      );
      savedStatus = configured;
      if (!mountedRef.current) return;
      setStatus(configured);
      setFormUrl(configured.url || url);
      setFormUsername(configured.username || username);
      setFormPassword("");
      setAllowInsecure(Boolean(configured.insecure_http));
      setSettingsNotice("Settings saved. Testing connection...");
      const tested = await testNavidromeConnection();
      if (!mountedRef.current) return;
      setStatus(tested);
      setShowSettings(false);
      setSettingsNotice("Connected to Navidrome.");
    } catch (error) {
      if (!mountedRef.current) return;
      if (savedStatus) {
        setStatus(savedStatus);
        setFormPassword("");
      }
      setSettingsError(
        getErrorMessage(error, "Navidrome connection failed")
      );
    } finally {
      if (mountedRef.current) setSettingsBusy(null);
      settingsInFlightRef.current = false;
    }
  };

  const handleTest = async () => {
    if (settingsInFlightRef.current) return;
    if (!status?.configured) {
      setSettingsError("Save Navidrome settings and a password first");
      return;
    }
    settingsInFlightRef.current = true;
    setSettingsBusy("test");
    setSettingsError("");
    setSettingsNotice("");
    try {
      const tested = await testNavidromeConnection();
      if (!mountedRef.current) return;
      setStatus(tested);
      setSettingsNotice("Connection successful.");
    } catch (error) {
      if (!mountedRef.current) return;
      setStatus((current) =>
        current ? { ...current, connected: false } : current
      );
      setSettingsError(
        getErrorMessage(error, "Navidrome connection test failed")
      );
    } finally {
      if (mountedRef.current) setSettingsBusy(null);
      settingsInFlightRef.current = false;
    }
  };

  const handleDisconnect = async () => {
    if (settingsInFlightRef.current) return;
    settingsInFlightRef.current = true;
    setSettingsBusy("disconnect");
    setSettingsError("");
    setSettingsNotice("");
    try {
      const cleared = await clearNavidromeSettings();
      if (!mountedRef.current) return;
      setStatus(cleared);
      setFormPassword("");
      setFormUrl("");
      setFormUsername("");
      setAllowInsecure(false);
      setShowSettings(true);
      setQuery("");
      setResults([]);
      setHasMore(false);
      setSearched(false);
      setSearchError("");
      setDownloadError("");
      setDownloadNotice("");
      setSettingsNotice("Disconnected. Saved credentials were removed.");
    } catch (error) {
      if (!mountedRef.current) return;
      setSettingsError(
        getErrorMessage(error, "Unable to clear Navidrome settings")
      );
    } finally {
      if (mountedRef.current) setSettingsBusy(null);
      settingsInFlightRef.current = false;
    }
  };

  const handleSearch = async (offset: number) => {
    if (searchInFlightRef.current) return;
    if (!status?.configured) {
      setSearchError("Connect a Navidrome server first.");
      return;
    }
    const cleanQuery = query.trim();
    if (!cleanQuery) {
      setSearchError("Enter a song, artist, or album to search.");
      return;
    }
    searchInFlightRef.current = true;
    setSearchBusy(true);
    setSearchError("");
    const generation = generationRef.current;
    try {
      const response = await searchNavidrome(cleanQuery, PAGE_SIZE, offset);
      if (!mountedRef.current || generation !== generationRef.current) return;
      const incoming = Array.isArray(response?.results) ? response.results : [];
      const nextResults =
        offset === 0
          ? incoming
          : [
              ...results,
              ...incoming.filter(
                (item) => !results.some((existing) => existing.id === item.id)
              ),
            ];
      setResults(nextResults);
      setHasMore(Boolean(response?.has_more));
      setSearched(true);
    } catch (error) {
      if (!mountedRef.current || generation !== generationRef.current) return;
      setSearchError(getErrorMessage(error, "Navidrome search failed"));
    } finally {
      if (mountedRef.current) setSearchBusy(false);
      searchInFlightRef.current = false;
    }
  };

  const handleDownload = async (song: NavidromeSong) => {
    if (downloadInFlightRef.current) return;
    if (!status?.configured) {
      setDownloadError("Connect a Navidrome server first.");
      return;
    }
    downloadInFlightRef.current = true;
    setDownloadSongId(song.id);
    setDownloadError("");
    setDownloadNotice("");
    const generation = generationRef.current;
    try {
      const response = await downloadNavidromeSong(appId, song.id);
      if (!mountedRef.current || generation !== generationRef.current) return;
      setDownloadNotice(
        `Added "${response?.filename || song.title}" for ${selectionName}. Existing songs kept.`
      );
      await onAssigned(response);
    } catch (error) {
      if (!mountedRef.current || generation !== generationRef.current) return;
      setDownloadError(getErrorMessage(error, "Navidrome download failed"));
    } finally {
      if (mountedRef.current) setDownloadSongId(null);
      downloadInFlightRef.current = false;
    }
  };

  const settingsLocked = settingsBusy !== null;
  const searchLocked = searchBusy || downloadSongId !== null;
  const downloadLocked = downloadSongId !== null || searchBusy;
  const httpWarning =
    formUrl.trim().toLowerCase().startsWith("http://") ||
    Boolean(status?.insecure_http);
  const statusSummary = statusLoading && !status
    ? "Checking Navidrome settings..."
    : status?.configured
    ? status.connected
      ? `Connected to ${status.url}`
      : `Navidrome configured: ${status.url}`
    : "Navidrome not configured. Add a Subsonic/Navidrome server below.";

  return (
    <PanelSection title="Navidrome library • Add music">
      <PanelSectionRow>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
            gap: 12,
          }}
        >
          <span style={{ fontSize: 12, opacity: 0.75 }}>{statusSummary}</span>
          <Button
            onCancel={onCancel}
            disabled={settingsLocked}
            onClick={() => setShowSettings(!showSettings)}
            data-themedeck-navidrome-toggle-settings="true"
          >
            {showSettings ? "Hide Navidrome settings" : "Navidrome settings"}
          </Button>
        </div>
      </PanelSectionRow>

      {statusError ? (
        <PanelSectionRow>
          <div role="alert" data-themedeck-navidrome-status-error="true" style={errorTextStyle}>
            {statusError}
          </div>
        </PanelSectionRow>
      ) : null}
      {!status && statusLoading ? (
        <PanelSectionRow>
          <Spinner />
        </PanelSectionRow>
      ) : null}
      {status?.insecure_http && status.http_warning && !showSettings ? (
        <PanelSectionRow>
          <div role="alert" data-themedeck-navidrome-http-warning="true" style={errorTextStyle}>
            {status.http_warning}
          </div>
        </PanelSectionRow>
      ) : null}

      {showSettings ? (
        <>
          <PanelSectionRow>
            <div
              style={{
                width: "100%",
                display: "flex",
                flexDirection: "column",
                gap: "0.4rem",
              }}
            >
              <TextField
                label="Navidrome server URL"
                value={formUrl}
                onChange={(event) => setFormUrl(event.target.value)}
                disabled={settingsLocked}
              />
              <TextField
                label="Username"
                value={formUsername}
                onChange={(event) => setFormUsername(event.target.value)}
                disabled={settingsLocked}
              />
              <TextField
                label="Password"
                bIsPassword
                value={formPassword}
                onChange={(event) => setFormPassword(event.target.value)}
                disabled={settingsLocked}
                description="Stored only in ThemeDeck settings on this device. Never shown in diagnostics."
              />
              <ToggleField
                checked={allowInsecure}
                label="Allow insecure HTTP"
                description="HTTP sends credentials and music without TLS protection. Only enable for servers you trust; localhost/LAN servers also show a warning."
                disabled={settingsLocked}
                onChange={(checked) => setAllowInsecure(Boolean(checked))}
              />
              {httpWarning ? (
                <div
                  role="alert"
                  data-themedeck-navidrome-http-warning="true"
                  style={errorTextStyle}
                >
                  {status?.http_warning || INSECURE_WARNING}
                </div>
              ) : null}
            </div>
          </PanelSectionRow>
          <PanelSectionRow>
            <Focusable
              flow-children="row"
              style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
            >
              <Button
                onCancel={onCancel}
                disabled={settingsLocked}
                onClick={handleConnect}
                data-themedeck-navidrome-connect="true"
              >
                {settingsBusy === "connect"
                  ? "Connecting..."
                  : status?.configured
                  ? "Save & test"
                  : "Connect & save"}
              </Button>
              <Button
                onCancel={onCancel}
                disabled={settingsLocked || !status?.configured}
                onClick={handleTest}
                data-themedeck-navidrome-test="true"
              >
                {settingsBusy === "test" ? "Testing..." : "Test connection"}
              </Button>
              <Button
                onCancel={onCancel}
                disabled={settingsLocked || (!status?.configured && !status?.url)}
                onClick={handleDisconnect}
                data-themedeck-navidrome-disconnect="true"
              >
                {settingsBusy === "disconnect"
                  ? "Disconnecting..."
                  : "Disconnect & remove credentials"}
              </Button>
            </Focusable>
          </PanelSectionRow>
        </>
      ) : null}

      {settingsError ? (
        <PanelSectionRow>
          <div role="alert" data-themedeck-navidrome-settings-error="true" style={errorTextStyle}>
            {settingsError}
          </div>
        </PanelSectionRow>
      ) : null}
      {settingsNotice ? (
        <PanelSectionRow>
          <div role="status" data-themedeck-navidrome-settings-notice="true">
            {settingsNotice}
          </div>
        </PanelSectionRow>
      ) : null}

      <PanelSectionRow>
        <div style={{ fontSize: 12, opacity: 0.75 }}>
          {status?.configured
            ? "Search your Navidrome library. Songs are cached locally and added to this playlist."
            : "Navidrome is optional. Local files and YouTube continue to work without it."}
        </div>
      </PanelSectionRow>

      {status?.configured ? (
        <>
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
                label="Search songs, artists, or albums"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                disabled={searchLocked}
              />
              <Button
                onCancel={onCancel}
                disabled={searchLocked}
                onClick={() => handleSearch(0)}
                data-themedeck-navidrome-search="true"
              >
                {searchBusy && !downloadSongId ? "Searching..." : "Search Navidrome"}
              </Button>
            </div>
          </PanelSectionRow>
          {searchError ? (
            <PanelSectionRow>
              <div role="alert" data-themedeck-navidrome-search-error="true" style={errorTextStyle}>
                {searchError}
              </div>
            </PanelSectionRow>
          ) : null}
          {searchBusy ? (
            <PanelSectionRow>
              <Spinner />
            </PanelSectionRow>
          ) : null}
          {!searchBusy && searched && results.length === 0 && !searchError ? (
            <PanelSectionRow>
              <div style={{ opacity: 0.7 }}>No Navidrome songs found. Try a different search.</div>
            </PanelSectionRow>
          ) : null}
          {!searched && !searchBusy && results.length === 0 ? (
            <PanelSectionRow>
              <div style={{ opacity: 0.7 }}>Search your Navidrome library above.</div>
            </PanelSectionRow>
          ) : null}
          {results.length > 0 ? (
            <PanelSectionRow>
              <div
                style={{
                  width: "100%",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.5rem",
                }}
              >
                {results.map((song) => {
                  const assigned = assignedSongIds.includes(song.id);
                  const duration = formatNavidromeDuration(song.duration);
                  const busy = downloadSongId === song.id;
                  const details = [song.artist || "", song.album || "", duration]
                    .filter(Boolean)
                    .join(" • ");
                  return (
                    <div
                      key={song.id}
                      data-themedeck-navidrome-result-card="true"
                      data-themedeck-navidrome-song-id={song.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 12,
                        padding: "0.5rem 0.6rem",
                        borderRadius: "0.4rem",
                        background: assigned
                          ? "rgba(80, 190, 90, 0.22)"
                          : "rgba(255,255,255,0.05)",
                        border: assigned
                          ? "1px solid rgba(120, 230, 130, 0.75)"
                          : "1px solid transparent",
                      }}
                    >
                      <div style={{ flex: "1 1 auto", minWidth: 0 }}>
                        <div
                          style={{
                            fontWeight: 600,
                            fontSize: "0.82rem",
                            lineHeight: 1.2,
                            wordBreak: "break-word",
                          }}
                        >
                          {song.title}
                        </div>
                        <div
                          style={{
                            opacity: 0.8,
                            fontSize: "0.74rem",
                            lineHeight: 1.2,
                            wordBreak: "break-word",
                          }}
                        >
                          {details || "Navidrome"}
                        </div>
                        {assigned ? (
                          <div
                            style={{
                              display: "inline-block",
                              marginTop: "0.15rem",
                              padding: "0.1rem 0.3rem",
                              borderRadius: "0.25rem",
                              background: "rgba(120, 230, 130, 0.2)",
                              color: "#b9fbc1",
                              fontWeight: 700,
                              fontSize: "0.68rem",
                            }}
                          >
                            Currently assigned
                          </div>
                        ) : null}
                      </div>
                      <Focusable flow-children="row">
                        <Button
                          onCancel={onCancel}
                          disabled={downloadLocked}
                          onClick={() => handleDownload(song)}
                          data-themedeck-navidrome-download={song.id}
                          style={{ whiteSpace: "nowrap" }}
                        >
                          {busy
                            ? "Downloading..."
                            : hasExistingTrack
                            ? "Download & Add"
                            : "Download"}
                        </Button>
                      </Focusable>
                    </div>
                  );
                })}
                {hasMore ? (
                  <Button
                    onCancel={onCancel}
                    disabled={searchLocked}
                    onClick={() => handleSearch(results.length)}
                    data-themedeck-navidrome-load-more="true"
                    style={{ width: "fit-content" }}
                  >
                    {searchBusy ? "Loading..." : "Load more results"}
                  </Button>
                ) : null}
              </div>
            </PanelSectionRow>
          ) : null}
          {downloadError ? (
            <PanelSectionRow>
              <div role="alert" data-themedeck-navidrome-download-error="true" style={errorTextStyle}>
                {downloadError}
              </div>
            </PanelSectionRow>
          ) : null}
          {downloadNotice ? (
            <PanelSectionRow>
              <div role="status" data-themedeck-navidrome-download-notice="true">
                {downloadNotice}
              </div>
            </PanelSectionRow>
          ) : null}
        </>
      ) : null}
    </PanelSection>
  );
};
