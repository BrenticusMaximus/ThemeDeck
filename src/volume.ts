// Pure volume mixing helpers for ThemeDeck.
// All inputs and outputs are normalized 0..1 (percent values are converted by the UI).

export type VolumeMode = "override" | "multiply" | "track-priority";
export type VolumeScope = "game" | "ambient" | "store";

export const DEFAULT_VOLUME_MODE: VolumeMode = "override";

export const parseVolumeMode = (value: unknown): VolumeMode => {
  if (value === "override" || value === "multiply" || value === "track-priority") {
    return value;
  }
  return DEFAULT_VOLUME_MODE;
};

export const normalizeVolume = (value: number | undefined, fallback = 1): number => {
  const numeric =
    typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return Math.max(0, Math.min(1, numeric));
};

export const getVolumeScopeForAppId = (
  appId: number | null | undefined
): VolumeScope => {
  if (appId === -1) return "ambient";
  if (appId === -2) return "store";
  return "game";
};

/**
 * Combines the selected base mode with the scope multiplier.
 *
 * - override: legacy Master Volume Override; master below 100% replaces the
 *   playlist volume, otherwise the playlist volume is used.
 * - multiply: master * playlist volume.
 * - track-priority: a playlist volume below 100% replaces master; at 100%,
 *   master is used.
 *
 * The selected game/ambient/store scope level is applied last in every mode.
 * Output is capped at 1 (100%); boost above 100% is intentionally unsupported.
 */
export const computeEffectiveVolume = (
  mode: VolumeMode,
  masterVolume: number,
  trackVolume: number | undefined,
  scopeLevel: number
): number => {
  const master = normalizeVolume(masterVolume);
  const track = normalizeVolume(trackVolume);
  const scope = normalizeVolume(scopeLevel);
  let base: number;
  if (mode === "multiply") {
    base = master * track;
  } else if (mode === "track-priority") {
    base = track < 1 ? track : master;
  } else {
    base = master < 1 ? master : track;
  }
  return normalizeVolume(base * scope);
};
