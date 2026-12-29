import { ComponentType, useEffect, useRef, useState } from "react";
import { callable } from "@decky/api";
import { getErrorMessage } from "./error-message";

type StoredFile = { id: string; name: string; path: string; category: string };
const getStorage = callable<[], { files: StoredFile[] }>("get_song_storage");

export const downloadedAudioChoices = (files: StoredFile[]): StoredFile[] =>
  files.filter(file => file.category === "downloads" &&
    /\.(mp3|wav|ogg|flac|m4a|aac)$/i.test(file.name))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

/** Reuses existing local downloads only; never downloads or deletes media. */
export const DownloadedMusicPicker = ({
  Button, onSelect, onCancel,
}: {
  Button: ComponentType<any>;
  onSelect: (path: string) => void | Promise<void>;
  onCancel: () => void;
}) => {
  const [files, setFiles] = useState<StoredFile[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(20);
  const mounted = useRef(true);
  const selecting = useRef(false);
  const refreshing = useRef(false);
  const refresh = async () => {
    if (refreshing.current || selecting.current) return;
    refreshing.current = true;
    setLoading(true); setError("");
    try {
      const result = await getStorage();
      if (mounted.current) setFiles(downloadedAudioChoices(result.files));
    } catch (error) {
      if (mounted.current) setError(getErrorMessage(error, "Unable to list downloaded music"));
    } finally {
      refreshing.current = false;
      if (mounted.current) setLoading(false);
    }
  };
  useEffect(() => {
    mounted.current = true;
    void refresh();
    return () => { mounted.current = false; };
  }, []);
  const select = async (path: string) => {
    if (!mounted.current || selecting.current || refreshing.current) return;
    selecting.current = true; setBusy(true); setError("");
    try { await onSelect(path); }
    catch (error) {
      if (mounted.current) setError(getErrorMessage(error, "Unable to assign downloaded music"));
    } finally {
      selecting.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  return <div style={{ marginBottom: 12 }}>
    <div style={{ fontWeight: 700 }}>Reuse downloaded music</div>
    <div style={{ opacity: 0.8, fontSize: 12 }}>Add an existing download to this playlist without browsing folders.</div>
    <Button onCancel={onCancel} disabled={loading || busy} onClick={() => void refresh()}>Refresh downloads</Button>
    {loading ? <div>Loading downloads…</div> : !files.length && <div>No downloaded audio found.</div>}
    {error && <div role="alert">{error}</div>}
    {!loading && files.slice(0, limit).map(file =>
      <Button key={file.id} disabled={busy} onCancel={onCancel}
        onClick={() => void select(file.path)}
        style={{ width: "100%", textAlign: "left", whiteSpace: "normal" }}>
        {file.name} <span style={{ opacity: 0.65, fontSize: 11 }}>({file.id})</span>
      </Button>)}
    {!loading && files.length > limit &&
      <Button onCancel={onCancel} onClick={() => setLimit(value => value + 20)}>Show more downloads</Button>}
  </div>;
};
