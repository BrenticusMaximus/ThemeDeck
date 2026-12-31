import { ReactNode, useEffect, useRef, useState } from "react";
import { DialogButton, DropdownItem, Focusable, Navigation, ScrollPanel } from "@decky/ui";

export const SETTINGS_CATEGORIES = [
  ["playback", "Playback"],
  ["appearance", "Appearance"],
  ["volume", "Volume"],
  ["music", "Music & library"],
  ["backup", "Backup & restore"],
  ["updates", "Updates"],
  ["support", "Support & about"],
] as const;
export type SettingsCategory = typeof SETTINGS_CATEGORIES[number][0];

/** Single-choice settings use Steam's controller-aware dropdown throughout. */
export const SettingsChoice = <T extends string,>({
  label, description, value, options, onChange, disabled,
}: {
  label: string;
  description?: ReactNode;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
  disabled?: boolean;
}) => <DropdownItem
  label={label}
  description={description}
  selectedOption={value}
  rgOptions={options.map(option => ({ data: option.value, label: option.label }))}
  onChange={option => onChange(option.data as T)}
  disabled={disabled}
  contextMenuPositionOptions={{ bMatchWidth: true }}
/>;

export const SettingsHelp = ({ children }: { children: ReactNode }) => {
  const [open, setOpen] = useState(false);
  return <div style={{ marginTop: 8 }}>
    <DialogButton onClick={() => setOpen(!open)} aria-expanded={open}
      style={{ width: "auto", fontSize: 12, padding: "6px 12px", minHeight: 28 }}>
      {open ? "Less info" : "More info"}
    </DialogButton>
    {open && <div style={{ opacity: 0.8, fontSize: 13, marginTop: 8, lineHeight: 1.45 }}>{children}</div>}
  </div>;
};

export const SettingsLayout = ({ children, initialSection = "playback" }: {
  children: (section: SettingsCategory) => ReactNode;
  initialSection?: SettingsCategory;
}) => {
  const [section, setSection] = useState<SettingsCategory>(initialSection);
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Keep the controller on the category button, but start each pane at its top.
    const root = scrollRef.current;
    if (root) {
      root.scrollTop = 0;
      root.querySelectorAll<HTMLElement>("*").forEach(element => {
        if (element.scrollTop) element.scrollTop = 0;
      });
    }
  }, [section]);
  return <Focusable className="themedeck-settings-page" onCancel={() => Navigation.NavigateBack()}
    style={{ position: "absolute", inset: 0, padding: "48px 28px 48px", background: "#101923", display: "flex", flexDirection: "column", gap: 16 }}>
    <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
      <DialogButton onClick={() => Navigation.NavigateBack()} style={{ width: 90 }}>Back</DialogButton>
      <h1 style={{ fontSize: 24, margin: 0 }}>ThemeDeck settings</h1>
    </div>
    <Focusable style={{ display: "flex", gap: 24, flex: 1, minHeight: 0 }}>
      <Focusable style={{ width: 176, flexShrink: 0, display: "flex", flexDirection: "column", gap: 8 }}>
        {SETTINGS_CATEGORIES.map(([id, label]) => <DialogButton key={id}
          aria-current={section === id ? "page" : undefined}
          onClick={() => setSection(id)}
          style={{ textAlign: "left", width: "100%", padding: "12px 14px",
            background: section === id ? "#245d85" : undefined,
            borderLeft: section === id ? "3px solid #66c0f4" : "3px solid transparent" }}>
          {label}
        </DialogButton>)}
      </Focusable>
      <div ref={scrollRef} style={{ flex: 1, minWidth: 0, height: "100%", overflowY: "auto" }}><ScrollPanel>
        <div style={{ paddingBottom: 48 }}>{children(section)}</div>
      </ScrollPanel></div>
    </Focusable>
  </Focusable>;
};
