export const themeDefaults = {
  layout: "auto", mode: "light", themeName: "default", size: "default",
  btnVariant: "default", btnSize: "md", accent: "#0078ae",
  accentText: "", success: "", error: "", background: "", foreground: "",
  muted: "", surface: "", surfaceHover: "", border: "", overlay: "", overlayBlur: 0,
  radius: "14px", walletRadius: "10px", spinnerTrail: "", headerBackground: "", fontFamily: "",
};

const choices = {
  layout: ["auto", "list", "card", "icon"], mode: ["light", "dark", "auto"],
  themeName: ["default", "light", "dark", "xrpl", "minimal", "midnight", "glass", "rounded", "crisp", "soft"],
  size: ["compact", "default", "wide"], btnVariant: ["default", "pill", "minimal", "outline"], btnSize: ["sm", "md", "lg"],
} as const;

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected a theme JSON object.");
  return value as Record<string, unknown>;
}

export function parseThemeFile(text: string): typeof themeDefaults {
  if (text.length > 16_384) throw new Error("Theme JSON exceeds 16 KB.");
  const file = object(JSON.parse(text));
  if (file.version !== 1 || Object.keys(file).some(key => key !== "version" && key !== "theme")) {
    throw new Error("Expected a version 1 theme file.");
  }
  const theme: Record<string, unknown> = { ...themeDefaults };
  for (const [key, value] of Object.entries(object(file.theme))) {
    if (!Object.hasOwn(themeDefaults, key)) throw new Error(`Unknown theme field: ${key}`);
    let valid: boolean;
    if (Object.hasOwn(choices, key)) {
      valid = (choices[key as keyof typeof choices] as readonly unknown[]).includes(value);
    } else if (key === "overlayBlur") {
      valid = typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 24;
    } else if (key === "radius" || key === "walletRadius") {
      valid = typeof value === "string" && /^\d{1,2}px$/.test(value) && parseInt(value, 10) <= (key === "radius" ? 24 : 20);
    } else if (key === "fontFamily") {
      valid = typeof value === "string" && /^[\w ,'"-]{0,160}$/.test(value);
    } else {
      valid = typeof value === "string" && (value === "" || /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value) ||
        (key === "overlay" && /^rgba?\([\d.,% ]{5,32}\)$/.test(value)));
    }
    if (!valid) throw new Error(`Invalid value for ${key}.`);
    theme[key] = value;
  }
  return theme as typeof themeDefaults;
}
