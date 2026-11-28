import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { Login } from "./components/Login";
import { Tracker } from "./components/Tracker";
import { applyTheme, readTheme, type Theme } from "./theme";

type Phase = "loading" | "signed-out" | "signed-in";

export default function App() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [theme, setTheme] = useState<Theme>(() => readTheme());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    let active = true;
    api
      .me()
      .then(() => {
        if (active) setPhase("signed-in");
      })
      .catch(() => {
        if (active) setPhase("signed-out");
      });
    return () => {
      active = false;
    };
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((current) => (current === "dark" ? "light" : "dark"));
  }, []);

  if (phase === "loading") {
    return (
      <main className="login">
        <p className="muted">Loading…</p>
      </main>
    );
  }

  if (phase === "signed-out") {
    return (
      <Login
        theme={theme}
        onToggleTheme={toggleTheme}
        onSignedIn={() => setPhase("signed-in")}
      />
    );
  }

  return (
    <Tracker
      theme={theme}
      onToggleTheme={toggleTheme}
      onSignedOut={() => setPhase("signed-out")}
    />
  );
}
