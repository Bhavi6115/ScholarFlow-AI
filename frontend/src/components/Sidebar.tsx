
"use client";

import {
  Activity,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileText,
  LayoutDashboard,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";

export type Section =
  | "dashboard"
  | "research"
  | "library"
  | "reports"
  | "security"
  | "monitor";

type Props = {
  active: Section;
  onNavigate: (section: Section) => void;
  collapsed: boolean;
  onToggle: () => void;
  mobileOpen: boolean;
};

const navItems = [
  {
    label: "Dashboard",
    id: "dashboard" as Section,
    icon: LayoutDashboard,
    group: "WORKSPACE",
  },
  {
    label: "Research Workspace",
    id: "research" as Section,
    icon: Search,
  },
  {
    label: "Research Library",
    id: "library" as Section,
    icon: BookOpen,
  },
  {
    label: "Research Reports",
    id: "reports" as Section,
    icon: FileText,
  },
  {
    label: "Security Centre",
    id: "security" as Section,
    icon: ShieldCheck,
    group: "INTELLIGENCE",
  },
  {
    label: "Agent Monitor",
    id: "monitor" as Section,
    icon: Activity,
  },
];

export default function Sidebar({
  active,
  onNavigate,
  collapsed,
  onToggle,
  mobileOpen,
}: Props) {
  return (
    <aside
      className={`sidebar ${collapsed ? "sidebar-mini" : ""} ${
        mobileOpen ? "sidebar-mobile-open" : ""
      }`}
    >
      <div className="sidebar-brand">
        <div className="brand-mark">
          <Sparkles size={25} />
        </div>

        {!collapsed && (
          <div className="brand-copy">
            <strong>ScholarFlow</strong>
            <span>RESEARCH INTELLIGENCE</span>
          </div>
        )}

        <button
          className="mobile-close"
          onClick={() => onNavigate(active)}
          aria-label="Close menu"
        >
          <X size={19} />
        </button>
      </div>

      <div className="sidebar-navigation">
        {!collapsed && (
          <div className="sidebar-section-label">WORKSPACE</div>
        )}

        {navItems.map((item, index) => {
          const Icon = item.icon;
          const selected = active === item.id;

          return (
            <div key={item.id}>
              {!collapsed && item.group === "INTELLIGENCE" && (
                <div className="sidebar-section-label section-spaced">
                  INTELLIGENCE
                </div>
              )}

              <button
                className={`nav-item ${selected ? "nav-item-active" : ""}`}
                onClick={() => onNavigate(item.id)}
                title={collapsed ? item.label : undefined}
              >
                <Icon size={19} strokeWidth={1.8} />
                {!collapsed && <span>{item.label}</span>}
                {selected && <span className="nav-active-dot" />}
              </button>
            </div>
          );
        })}
      </div>

      {!collapsed && (
        <div className="sidebar-bottom">
          <div className="engine-card">
            <div className="engine-icon">
              <Sparkles size={19} />
            </div>
            <strong>AI Research Engine</strong>
            <span>Powered by Gemini and LangGraph.</span>
            <div className="engine-status">
              <i />
              Research engine configured locally
            </div>
          </div>

          <div className="sidebar-account">
            <div className="account-avatar">BV</div>
            <div>
              <strong>Research Workspace</strong>
              <span>Personal account</span>
            </div>
          </div>
        </div>
      )}

      <button
        className="sidebar-collapse"
        onClick={onToggle}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-label="Toggle sidebar"
      >
        {collapsed ? (
          <ChevronRight size={17} />
        ) : (
          <>
            <ChevronLeft size={17} />
            <span>Collapse navigation</span>
          </>
        )}
      </button>
    </aside>
  );
}
