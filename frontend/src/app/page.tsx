
"use client";

import { useEffect, useState } from "react";

import Sidebar, { type Section } from "@/components/Sidebar";
import Header from "@/components/Header";
import Dashboard from "@/components/Dashboard";
import Research from "@/components/Research";
import Security from "@/components/Security";
import Monitor from "@/components/Monitor";

type ResearchTab = "workspace" | "library" | "reports";

const pageDetails: Record<
  Section,
  { title: string; subtitle: string }
> = {
  dashboard: {
    title: "Dashboard",
    subtitle: "Your research intelligence at a glance.",
  },
  research: {
    title: "Research Workspace",
    subtitle: "Discover and analyse academic research.",
  },
  library: {
    title: "Research Library",
    subtitle: "Your organised collection of scholarly work.",
  },
  security: {
    title: "Security Centre",
    subtitle: "Research document safety and system protection.",
  },
  monitor: {
    title: "Agent Monitor",
    subtitle: "Observe agent execution and research activity.",
  },
  reports: {
    title: "Research Reports",
    subtitle: "Review your saved research results.",
  },
};

export default function Home() {
  const [active, setActive] = useState<Section>("dashboard");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  useEffect(() => {
    const savedTheme = localStorage.getItem("scholarflow-theme");

    if (savedTheme === "light" || savedTheme === "dark") {
      setTheme(savedTheme);
    }
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("scholarflow-theme", theme);
  }, [theme]);

  const handleNavigate = (section: Section) => {
    setActive(section);
    setMobileMenu(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const researchTab: ResearchTab =
    active === "library"
      ? "library"
      : active === "reports"
        ? "reports"
        : "workspace";

  const details = pageDetails[active];

  return (
    <main className={`app-shell ${collapsed ? "sidebar-collapsed" : ""}`}>
      {mobileMenu && (
        <button
          type="button"
          className="mobile-overlay"
          aria-label="Close navigation"
          onClick={() => setMobileMenu(false)}
        />
      )}

      <Sidebar
        active={active}
        onNavigate={handleNavigate}
        collapsed={collapsed}
        onToggle={() => setCollapsed((value) => !value)}
        mobileOpen={mobileMenu}
      />

      <div className="app-main">
        <Header
          title={details.title}
          subtitle={details.subtitle}
          theme={theme}
          onThemeToggle={() =>
            setTheme((value) => value === "dark" ? "light" : "dark")
          }
          onMenuToggle={() => setMobileMenu((value) => !value)}
          onNewResearch={() => handleNavigate("research")}
        />

        <div className="page-content" key={active}>
          {active === "dashboard" && (
            <Dashboard onNavigate={handleNavigate} />
          )}

          {(active === "research" ||
            active === "library" ||
            active === "reports") && (
            <Research
              initialTab={researchTab}
              onNavigate={handleNavigate}
            />
          )}

          {active === "security" && <Security />}

          {active === "monitor" && <Monitor />}
        </div>

        <footer className="app-footer">
          <span>ScholarFlow AI</span>
          <span>Autonomous Research Intelligence</span>
          <span>Phase 1–3</span>
        </footer>
      </div>
    </main>
  );
}
