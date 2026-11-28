export type Theme = "light" | "dark";

const STORAGE_KEY = "outreach-tracker-theme";

/** Light is always the default; the system preference is never followed. */
export function readTheme(): Theme {
  try {
    return localStorage.getItem(STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // storage can be unavailable; the theme still applies for this page
  }
}
