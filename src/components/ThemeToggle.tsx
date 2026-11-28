import type { Theme } from "../theme";

interface Props {
  theme: Theme;
  onToggleTheme: () => void;
}

export function ThemeToggle({ theme, onToggleTheme }: Props) {
  return (
    <button
      type="button"
      className="btn btn-ghost"
      onClick={onToggleTheme}
      aria-pressed={theme === "dark"}
      title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
    >
      {theme === "dark" ? "Light mode" : "Dark mode"}
    </button>
  );
}
