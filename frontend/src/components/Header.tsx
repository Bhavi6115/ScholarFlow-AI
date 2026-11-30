
"use client";

import {
  Command,
  Menu,
  Moon,
  Plus,
  Sparkles,
  Sun,
} from "lucide-react";

type Props = {
  title: string;
  subtitle: string;
  theme: "dark" | "light";
  onThemeToggle: () => void;
  onMenuToggle: () => void;
  onNewResearch: () => void;
};

export default function Header({
  title,
  subtitle,
  theme,
  onThemeToggle,
  onMenuToggle,
  onNewResearch,
}: Props) {
  return (
    <header className="top-header">
      <div className="header-left">
        <button
          className="icon-button mobile-menu-button"
          onClick={onMenuToggle}
          aria-label="Open menu"
        >
          <Menu size={20} />
        </button>

        <div className="breadcrumb">
          <span>ScholarFlow</span>
          <span className="breadcrumb-divider">/</span>
          <strong>{title}</strong>
          <p>{subtitle}</p>
        </div>
      </div>

      <div className="header-actions">
        <div className="header-engine-status">
          <span className="status-pulse" />
          Gemini + LangGraph
        </div>

        <button
          className="icon-button theme-button"
          onClick={onThemeToggle}
          aria-label="Toggle theme"
          title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
        >
          {theme === "dark" ? <Sun size={19} /> : <Moon size={19} />}
        </button>

        <button
          className="primary-button header-new-button"
          onClick={onNewResearch}
        >
          <Plus size={17} />
          <span>New research</span>
        </button>

        <div className="header-avatar">BV</div>
      </div>
    </header>
  );
}
