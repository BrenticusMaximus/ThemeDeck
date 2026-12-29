export type MediaInterruptionMode = "off" | "pause" | "mute";

export type MediaElementLike = {
  paused?: boolean;
  ended?: boolean;
  muted?: boolean;
  volume?: number;
};

export type MediaDocumentLike = {
  querySelectorAll(selectors: string): ArrayLike<unknown>;
  addEventListener(type: string, listener: EventListener, capture?: boolean): void;
  removeEventListener(type: string, listener: EventListener, capture?: boolean): void;
  documentElement?: unknown;
  defaultView?: unknown;
};

export type ExternalMediaObserverOptions = {
  getRootDocuments: () => Array<unknown>;
  isOwnMedia: (media: unknown) => boolean;
  onChange: (audible: boolean) => void;
  pollIntervalMs?: number;
  onError?: (phase: string, error: unknown) => void;
  setIntervalFn?: (handler: () => void, timeout: number) => unknown;
  clearIntervalFn?: (handle: unknown) => void;
  MutationObserverCtor?: new (callback: () => void) => {
    observe(target: unknown, options: Record<string, unknown>): void;
    disconnect(): void;
  };
};

const MEDIA_SELECTOR = "audio, video";
const MEDIA_EVENTS = [
  "play",
  "playing",
  "pause",
  "ended",
  "volumechange",
  "emptied",
  "loadedmetadata",
  "canplay",
];

// A media element counts as external playback only while it is actually
// audible: playing, not ended, not muted and with a non-zero volume.
export const isAudibleMediaElement = (media: unknown): boolean => {
  if (!media || typeof media !== "object") {
    return false;
  }
  const element = media as MediaElementLike;
  if (element.paused !== false) {
    return false;
  }
  if (element.ended === true) {
    return false;
  }
  if (element.muted === true) {
    return false;
  }
  const volume = Number(element.volume);
  return Number.isFinite(volume) && volume > 0;
};

const isMediaDocument = (doc: unknown): doc is MediaDocumentLike => {
  if (!doc || typeof doc !== "object") {
    return false;
  }
  const candidate = doc as Partial<MediaDocumentLike>;
  return (
    typeof candidate.querySelectorAll === "function" &&
    typeof candidate.addEventListener === "function" &&
    typeof candidate.removeEventListener === "function"
  );
};

// Walk same-origin frames only. Cross-origin documents return null or throw
// when accessed; either case is safely skipped without probing other tabs.
export const collectAccessibleDocuments = (
  roots: Array<unknown>
): MediaDocumentLike[] => {
  const documents: MediaDocumentLike[] = [];
  const seen = new Set<MediaDocumentLike>();
  const add = (candidate: unknown) => {
    let doc: MediaDocumentLike;
    try {
      if (!isMediaDocument(candidate)) {
        return;
      }
      doc = candidate;
    } catch {
      return;
    }
    if (seen.has(doc)) {
      return;
    }
    seen.add(doc);
    documents.push(doc);
    let frames: ArrayLike<unknown> = [];
    try {
      frames = doc.querySelectorAll("iframe, frame");
    } catch {
      return;
    }
    for (let index = 0; index < frames.length; index += 1) {
      let child: unknown = null;
      try {
        child = (frames[index] as { contentDocument?: unknown } | null)
          ?.contentDocument;
      } catch {
        // Cross-origin frame access is expected to fail; ignore it.
        continue;
      }
      if (child) {
        add(child);
      }
    }
  };
  for (const root of roots) {
    add(root);
  }
  return documents;
};

export const observeExternalMedia = (
  options: ExternalMediaObserverOptions
): (() => void) => {
  const pollIntervalMs = Math.max(100, options.pollIntervalMs ?? 500);
  const setIntervalFn =
    options.setIntervalFn ??
    ((handler: () => void, timeout: number) => setInterval(handler, timeout));
  const clearIntervalFn =
    options.clearIntervalFn ??
    ((handle: unknown) => clearInterval(handle as ReturnType<typeof setInterval>));
  const reportedErrors = new Set<string>();
  const report = (phase: string, error: unknown) => {
    if (!options.onError) {
      return;
    }
    // Avoid flooding the client log with the same probe failure every poll.
    const key = `${phase}:${String((error as { message?: unknown })?.message ?? error)}`;
    if (reportedErrors.has(key)) {
      return;
    }
    reportedErrors.add(key);
    try {
      options.onError(phase, error);
    } catch {
      // no-op
    }
  };

  type Attachment = {
    handler: EventListener;
    observer: { disconnect(): void } | null;
  };
  const attached = new Map<MediaDocumentLike, Attachment>();
  let stopped = false;
  let lastAudible = false;
  let intervalHandle: unknown = null;

  const detachDocument = (doc: MediaDocumentLike) => {
    const attachment = attached.get(doc);
    if (!attachment) {
      return;
    }
    attached.delete(doc);
    for (const eventName of MEDIA_EVENTS) {
      try {
        doc.removeEventListener(eventName, attachment.handler, true);
      } catch {
        // no-op
      }
    }
    try {
      attachment.observer?.disconnect();
    } catch {
      // no-op
    }
  };

  const attachDocument = (doc: MediaDocumentLike) => {
    const handler: EventListener = () => refresh();
    for (const eventName of MEDIA_EVENTS) {
      try {
        doc.addEventListener(eventName, handler, true);
      } catch (error) {
        report("listener", error);
      }
    }
    let observer: { disconnect(): void } | null = null;
    try {
      const view = doc.defaultView as
        | { MutationObserver?: ExternalMediaObserverOptions["MutationObserverCtor"] }
        | undefined;
      const Observer = options.MutationObserverCtor ?? view?.MutationObserver;
      const target = doc.documentElement ?? doc;
      if (Observer && target) {
        const created = new Observer(() => refresh());
        created.observe(target, { childList: true, subtree: true });
        observer = created;
      }
    } catch (error) {
      report("observer", error);
    }
    attached.set(doc, { handler, observer });
  };

  const scan = (documents: MediaDocumentLike[]): boolean => {
    for (const doc of documents) {
      let media: unknown[] = [];
      try {
        media = Array.from(doc.querySelectorAll(MEDIA_SELECTOR));
      } catch (error) {
        report("scan", error);
        continue;
      }
      for (const element of media) {
        let ownMedia = true;
        try {
          ownMedia = options.isOwnMedia(element);
        } catch {
          // Fail closed: an unidentifiable element is never allowed to
          // interrupt ThemeDeck playback.
          ownMedia = true;
        }
        if (!ownMedia && isAudibleMediaElement(element)) {
          return true;
        }
      }
    }
    return false;
  };

  function refresh() {
    if (stopped) {
      return;
    }
    let roots: unknown[] = [];
    try {
      roots = options.getRootDocuments();
    } catch (error) {
      report("documents", error);
    }
    let documents: MediaDocumentLike[] = [];
    try {
      documents = collectAccessibleDocuments(roots);
    } catch (error) {
      report("documents", error);
    }
    const nextDocuments = new Set(documents);
    for (const doc of Array.from(attached.keys())) {
      if (!nextDocuments.has(doc)) {
        detachDocument(doc);
      }
    }
    for (const doc of documents) {
      if (!attached.has(doc)) {
        attachDocument(doc);
      }
    }
    const audible = scan(documents);
    if (audible !== lastAudible) {
      lastAudible = audible;
      try {
        options.onChange(audible);
      } catch (error) {
        report("change", error);
      }
    }
  }

  refresh();
  try {
    intervalHandle = setIntervalFn(refresh, pollIntervalMs);
  } catch (error) {
    report("interval", error);
  }

  return () => {
    if (stopped) {
      return;
    }
    stopped = true;
    if (intervalHandle !== null && intervalHandle !== undefined) {
      try {
        clearIntervalFn(intervalHandle);
      } catch {
        // no-op
      }
      intervalHandle = null;
    }
    for (const doc of Array.from(attached.keys())) {
      detachDocument(doc);
    }
    attached.clear();
    lastAudible = false;
  };
};
