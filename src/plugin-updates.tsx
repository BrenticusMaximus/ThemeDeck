import { ComponentType, useEffect, useState } from "react";
import { callable } from "@decky/api";
import { PanelSection, PanelSectionRow } from "@decky/ui";
import { getErrorMessage } from "./error-message";

export type PluginUpdateStatus = {
  current_version: string;
  latest_version: string;
  update_available: boolean;
  release_name: string;
  release_url: string;
  published_at: string;
  notes: string;
  asset_name: string;
  asset_url: string;
  asset_digest: string;
  error: string;
};
type PluginUpdateResult = PluginUpdateStatus & {
  prepared?: boolean;
  updated?: boolean;
  message?: string;
  backup_path?: string;
  artifact?: string;
  install_type?: number;
};

const checkPluginUpdate = callable<[], PluginUpdateStatus>("check_plugin_update");
const preparePluginUpdate = callable<[], PluginUpdateResult>("prepare_plugin_update");
const INSTALL_PROMPT_EVENT = "loader/add_plugin_install_prompt";

/** Hand the validated ZIP to Decky Loader, which can install root-owned plugins. */
const installWithDeckyLoader = async (prepared: PluginUpdateResult) => {
  const loader = (window as any).DeckyBackend;
  if (!loader?.call || !prepared.artifact || !prepared.latest_version) {
    throw new Error("Decky Loader's installer is unavailable.");
  }
  let requestId = "";
  let resolvePrompt: (id: string) => void = () => undefined;
  let rejectPrompt: (error: Error) => void = () => undefined;
  const prompt = new Promise<string>((resolve, reject) => {
    resolvePrompt = resolve;
    rejectPrompt = reject;
  });
  const listener = (...args: any[]) => {
    const id = args[2];
    if (typeof id === "string" && id) resolvePrompt(id);
  };
  const listeners = loader.eventListeners;
  const hadEvent = Boolean(listeners?.has?.(INSTALL_PROMPT_EVENT));
  const originalListeners = listeners?.get?.(INSTALL_PROMPT_EVENT);
  const timeout = window.setTimeout(
    () => rejectPrompt(new Error("Decky Loader did not accept the update request.")),
    30000
  );
  try {
    if (listeners?.set) {
      listeners.set(INSTALL_PROMPT_EVENT, new Set([listener]));
    } else {
      loader.addEventListener(INSTALL_PROMPT_EVENT, listener);
    }
    const hash = prepared.asset_digest?.startsWith("sha256:")
      ? prepared.asset_digest.slice("sha256:".length)
      : "";
    await loader.call(
      "utilities/install_plugin",
      prepared.artifact,
      "ThemeDeck",
      prepared.latest_version,
      hash,
      prepared.install_type ?? 2
    );
    requestId = await prompt;
    await loader.call("utilities/confirm_plugin_install", requestId);
  } finally {
    window.clearTimeout(timeout);
    if (listeners?.set) {
      if (hadEvent && originalListeners) listeners.set(INSTALL_PROMPT_EVENT, originalListeners);
      else listeners.delete?.(INSTALL_PROMPT_EVENT);
    } else {
      loader.removeEventListener?.(INSTALL_PROMPT_EVENT, listener);
    }
  }
};

const CHECK_INTERVAL_MS = 5 * 60 * 1000;
let cachedStatus: PluginUpdateStatus | null = null;
let lastChecked = 0;
let inFlight: Promise<PluginUpdateStatus> | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(listener => listener());

export const refreshPluginUpdate = async (force = false): Promise<PluginUpdateStatus | null> => {
  if (!force && cachedStatus && Date.now() - lastChecked < CHECK_INTERVAL_MS) {
    return cachedStatus;
  }
  if (inFlight) return inFlight;
  inFlight = checkPluginUpdate()
    .then(status => {
      cachedStatus = status;
      lastChecked = Date.now();
      notify();
      return status;
    })
    .catch(error => {
      cachedStatus = {
        current_version: cachedStatus?.current_version || "",
        latest_version: "",
        update_available: false,
        release_name: "",
        release_url: "",
        published_at: "",
        notes: "",
        asset_name: "",
        asset_url: "",
        asset_digest: "",
        error: getErrorMessage(error, "Unable to check for updates"),
      };
      lastChecked = Date.now();
      notify();
      return cachedStatus;
    })
    .finally(() => { inFlight = null; });
  return inFlight;
};

const usePluginUpdateStatus = (): PluginUpdateStatus | null => {
  const [status, setStatus] = useState<PluginUpdateStatus | null>(cachedStatus);
  useEffect(() => {
    const update = () => setStatus(cachedStatus);
    listeners.add(update);
    update();
    if (!cachedStatus || Date.now() - lastChecked >= CHECK_INTERVAL_MS) {
      void refreshPluginUpdate();
    }
    return () => { listeners.delete(update); };
  }, []);
  return status;
};

export const PluginUpdateBanner = ({ Button }: { Button: ComponentType<any> }) => {
  const status = usePluginUpdateStatus();
  const [updating, setUpdating] = useState(false);
  const [resultMessage, setResultMessage] = useState("");
  const [error, setError] = useState("");
  const updateAvailable = Boolean(status?.update_available && status.latest_version);
  if (!updateAvailable && !updating && !resultMessage && !error) return null;
  const install = async () => {
    if (updating) return;
    setUpdating(true);
    setError("");
    setResultMessage("");
    try {
      const prepared = await preparePluginUpdate();
      if (!prepared.prepared) {
        setResultMessage(prepared.message || "ThemeDeck is already up to date.");
        return;
      }
      setResultMessage(`Installing ThemeDeck v${prepared.latest_version} with Decky Loader…`);
      await installWithDeckyLoader(prepared);
      setResultMessage(`ThemeDeck v${prepared.latest_version} installed. Reloading plugin…`);
      if (cachedStatus) {
        cachedStatus = {
          ...cachedStatus,
          current_version: prepared.latest_version,
          latest_version: prepared.latest_version,
          update_available: false,
        };
        notify();
      }
    } catch (updateError) {
      setError(getErrorMessage(updateError, "Unable to update ThemeDeck"));
    } finally {
      setUpdating(false);
    }
  };
  return <PanelSection title={updateAvailable ? "Update available" : "ThemeDeck update"}>
    <PanelSectionRow><div style={{ width: "100%" }}>
      {updateAvailable && <div style={{ fontWeight: 600 }}>
        ThemeDeck v{status?.latest_version} is available — you have v{status?.current_version}.
      </div>}
      {updateAvailable && status?.release_name && <div style={{ fontSize: 13, opacity: 0.82, marginTop: 4 }}>
        {status.release_name}
      </div>}
      {resultMessage && <div role="status" style={{ fontSize: 13, marginTop: 6, whiteSpace: "pre-wrap" }}>{resultMessage}</div>}
      {error && <div role="alert" style={{ fontSize: 13, marginTop: 6, color: "#ffb4b4", whiteSpace: "pre-wrap" }}>{error}</div>}
    </div></PanelSectionRow>
    {updateAvailable && !resultMessage && <PanelSectionRow>
      <Button disabled={updating} onClick={install} onCancel={() => undefined}>
        {updating ? "Updating ThemeDeck…" : `Update to v${status?.latest_version}`}
      </Button>
    </PanelSectionRow>}
  </PanelSection>;
};

export const PluginUpdatePanel = ({
  Button,
  buildLabel,
  mode = "full",
  onOpenSettings,
}: {
  Button: ComponentType<any>;
  buildLabel?: string;
  mode?: "quick" | "full";
  onOpenSettings?: () => void;
}) => {
  const status = usePluginUpdateStatus();
  const [checking, setChecking] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [resultMessage, setResultMessage] = useState("");
  const [error, setError] = useState("");
  const updateAvailable = Boolean(status?.update_available && status.latest_version);
  const buildDate = buildLabel?.replace(/^ThemeDeck Build\s*/, "") || "";
  const version = status?.current_version || "…";
  const check = async () => {
    if (checking || updating) return;
    setChecking(true);
    setError("");
    setResultMessage("");
    try {
      await refreshPluginUpdate(true);
    } finally {
      setChecking(false);
    }
  };
  const install = async () => {
    if (updating) return;
    setUpdating(true);
    setError("");
    setResultMessage("");
    try {
      const prepared = await preparePluginUpdate();
      if (!prepared.prepared) {
        setResultMessage(prepared.message || "ThemeDeck is already up to date.");
        return;
      }
      setResultMessage(`Installing ThemeDeck v${prepared.latest_version} with Decky Loader…`);
      await installWithDeckyLoader(prepared);
      setResultMessage(`ThemeDeck v${prepared.latest_version} installed. Reloading plugin…`);
      if (cachedStatus) {
        cachedStatus = {
          ...cachedStatus,
          current_version: prepared.latest_version,
          latest_version: prepared.latest_version,
          update_available: false,
        };
        notify();
      }
    } catch (updateError) {
      setError(getErrorMessage(updateError, "Unable to update ThemeDeck"));
    } finally {
      setUpdating(false);
    }
  };
  const statusText = checking || (!status && !error)
    ? "Checking for updates…"
    : status?.error
      ? "Update check unavailable"
      : updateAvailable
        ? `Update available: v${status?.latest_version}`
        : "Up to date — latest version installed";
  return <PanelSection title="ThemeDeck version">
    <PanelSectionRow><div style={{ width: "100%" }}>
      <div style={{ fontWeight: 600 }}>ThemeDeck v{version}</div>
      {buildDate && <div style={{ fontSize: 13, opacity: 0.8, marginTop: 2 }}>Built {buildDate}</div>}
      <div role="status" style={{ fontSize: 13, marginTop: 6, whiteSpace: "pre-wrap" }}>{statusText}</div>
      {status?.error && !checking && <div style={{ fontSize: 12, opacity: 0.75, marginTop: 3, whiteSpace: "pre-wrap" }}>
        {status.error}
      </div>}
      {updateAvailable && status?.release_name && <div style={{ fontSize: 12, opacity: 0.75, marginTop: 3 }}>
        {status.release_name}
      </div>}
      {resultMessage && <div role="status" style={{ fontSize: 13, marginTop: 6, whiteSpace: "pre-wrap" }}>{resultMessage}</div>}
      {error && <div role="alert" style={{ fontSize: 13, marginTop: 6, color: "#ffb4b4", whiteSpace: "pre-wrap" }}>{error}</div>}
    </div></PanelSectionRow>
    <PanelSectionRow>
      {updateAvailable ? (
        mode === "quick" ? (
          <Button onClick={onOpenSettings} onCancel={() => undefined}>
            Update to v{status?.latest_version}…
          </Button>
        ) : (
          <Button disabled={updating} onClick={install} onCancel={() => undefined}>
            {updating ? "Updating ThemeDeck…" : `Update to v${status?.latest_version}`}
          </Button>
        )
      ) : (
        <Button disabled={checking || updating || (!status && !error)} onClick={check} onCancel={() => undefined}>
          {checking || (!status && !error) ? "Checking for updates…" : "Check for updates"}
        </Button>
      )}
    </PanelSectionRow>
  </PanelSection>;
};
