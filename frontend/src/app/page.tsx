
"use client";

import { useEffect, useState } from "react";

import Sidebar, { type Section } from "@/components/Sidebar";
import Header from "@/components/Header";
import Dashboard from "@/components/Dashboard";
import Research from "@/components/Research";
import Security from "@/components/Security";
import EvidenceDrift from "@/components/EvidenceDrift";
import SavedReports from "@/components/SavedReports";
import PageFooter from "@/components/PageFooter";
import AuthGate from "@/components/AuthGate";
import AuthAccountButton from "@/components/AuthAccountButton";
type ResearchTab = "workspace" | "library";

const pageDetails: Record<
  Section,
  { title: string; subtitle: string }
> = {
  dashboard: {
    title: "Research Desk",
    subtitle: "Your questions, literature and discoveries.",
  },
  research: {
    title: "Explore Literature",
    subtitle: "Investigate a topic and collect academic sources.",
  },
  library: {
    title: "My Library",
    subtitle: "Your organised collection of scholarly literature.",
  },
  reports: {
    title: "Saved Reports",
    subtitle: "Browse and export your previous investigations.",
  },
  security: {
    title: "Document Safety",
    subtitle: "Protection and trust boundaries for research sources.",
  },
  evidence: {
    title: "Evidence History",
    subtitle: "Explore how claims and source evidence evolve.",
  },
};

export default function Home() {
  const [active, setActive] = useState<Section>("dashboard");
  const [visitedSections, setVisitedSections] = useState<Set<Section>>(
    () => new Set<Section>(["dashboard"])
  );
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("light");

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

    setVisitedSections((current) => {
      if (current.has(section)) return current;

      const next = new Set(current);
      next.add(section);
      return next;
    });

    setMobileMenu(false);

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };

  const researchTab: ResearchTab =
    active === "library" ? "library" : "workspace";

  const details = pageDetails[active];

  return (
    <AuthGate>
      <main
      className={`app-shell desk-app-shell ${
        collapsed ? "sidebar-collapsed" : ""
      }`}
    >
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
        onToggle={() =>
          setCollapsed((value) => !value)
        }
        mobileOpen={mobileMenu}
      />

      <div className="app-main desk-app-main">
        <Header
          title={details.title}
          subtitle={details.subtitle}
          theme={theme}
          onThemeToggle={() =>
            setTheme((value) =>
              value === "dark" ? "light" : "dark"
            )
          }
          onMenuToggle={() =>
            setMobileMenu((value) => !value)
          }
          onNewResearch={() =>
            handleNavigate("research")
          }
        />
        <AuthAccountButton />

        <div className="page-content desk-page-content">
          {visitedSections.has("dashboard") && (
            <div hidden={active !== "dashboard"}>
              <Dashboard onNavigate={handleNavigate} />
            </div>
          )}

          {(visitedSections.has("research") || visitedSections.has("library")) && (
            <div hidden={active !== "research" && active !== "library"}>
              <Research
                initialTab={researchTab}
                onNavigate={handleNavigate}
              />
            </div>
          )}

          {visitedSections.has("reports") && (
            <div hidden={active !== "reports"}>
              <SavedReports />
            </div>
          )}

          {visitedSections.has("security") && (
            <div hidden={active !== "security"}>
              <Security />
            </div>
          )}

          {visitedSections.has("evidence") && (
            <div hidden={active !== "evidence"}>
              <EvidenceDrift />
            </div>
          )}
        </div>

     <PageFooter />
      </div>
      </main>
    </AuthGate>
  );
}
