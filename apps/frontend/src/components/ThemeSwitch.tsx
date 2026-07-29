import type { ReactElement } from "react";
import { MonitorSmartphone, Moon, Sun } from "lucide-react";
import type { Theme } from "../appTypes";

export function ThemeSwitch({
  theme,
  setTheme,
}: {
  theme: Theme;
  setTheme: (theme: Theme) => void;
}): ReactElement {
  const nextTheme: Record<Theme, Theme> = {
    system: "light",
    light: "dark",
    dark: "system",
  };
  return (
    <button
      className="icon-button"
      onClick={() => setTheme(nextTheme[theme])}
      title="Theme"
    >
      {theme === "dark" ? (
        <Moon size={20} />
      ) : theme === "light" ? (
        <Sun size={20} />
      ) : (
        <MonitorSmartphone size={20} />
      )}
    </button>
  );
}
