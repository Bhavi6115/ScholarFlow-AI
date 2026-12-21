
"use client";

import {
  Moon,
  PanelLeftOpen,
  Plus,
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
    <header className="top-header desk-header">
      <div className="header-left">
        <button
          className="icon-button desk-mobile-menu"
          onClick={onMenuToggle}
          aria-label="Open navigation"
          title="Open navigation"
        >
          <PanelLeftOpen size={19} />
        </button>

        <div className="breadcrumb">
          <span>ScholarFlow</span>
          <span className="breadcrumb-divider">/</span>
          <strong>{title}</strong>
          <p>{subtitle}</p>
        </div>
      </div>

      <div className="header-actions">
        <button
          className="icon-button theme-button desk-theme-button"
          onClick={onThemeToggle}
          aria-label={`Switch to ${
            theme === "dark" ? "light" : "dark"
          } appearance`}
          title={`Switch to ${
            theme === "dark" ? "light" : "dark"
          } appearance`}
        >
          {theme === "dark" ? (
            <Sun size={19} />
          ) : (
            <Moon size={19} />
          )}
        </button>

        <button
          className="desk-header-new"
          onClick={onNewResearch}
        >
          <Plus size={17} />
          <span>New inquiry</span>
        </button>
      </div>
    </header>
  );
}
