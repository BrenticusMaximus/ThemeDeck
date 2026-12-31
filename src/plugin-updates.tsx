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
  updated?: boolean;
  message?: string;
  backup_path?: string;
  restart_error?: string;
};

const checkPluginUpdate = callable<[], PluginUpdateStatus>("check_plugin_update");
const updatePlugin = callable<[], PluginUpdateResult>("update_plugin");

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
      const result = await updatePlugin();
      if (result.updated) {
        const message = result.message || `Updated ThemeDeck to v${result.latest_version}.`;
        setResultMessage(
          result.restart_error
            ? `${message} Restart Decky Loader to finish: ${result.restart_error}`
            : `${message} Restarting Decky Loader…`
        );
        if (cachedStatus) {
          cachedStatus = {
            ...cachedStatus,
            current_version: result.latest_version,
            latest_version: result.latest_version,
            update_available: false,
          };
          notify();
        }
      } else {
        setResultMessage(result.message || "ThemeDeck is already up to date.");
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
