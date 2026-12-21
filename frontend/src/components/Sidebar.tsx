
"use client";

import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileSearch,
  FileText,
  LayoutDashboard,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";

export type Section =
  | "dashboard"
  | "research"
  | "library"
  | "reports"
  | "security"
  | "evidence";

type Props = {
  active: Section;
  onNavigate: (section: Section) => void;
  collapsed: boolean;
  onToggle: () => void;
  mobileOpen: boolean;
};

const groups = [
  {
    label: "YOUR WORK",
    items: [
      {
        label: "Research Desk",
        id: "dashboard" as Section,
        icon: LayoutDashboard,
      },
      {
        label: "Explore Literature",
        id: "research" as Section,
        icon: Search,
      },
      {
        label: "My Library",
        id: "library" as Section,
        icon: BookOpen,
      },
    ],
  },
  {
    label: "RESEARCH RECORD",
    items: [
      {
        label: "Saved Reports",
        id: "reports" as Section,
        icon: FileText,
      },
      {
        label: "Evidence History",
        id: "evidence" as Section,
        icon: FileSearch,
      },
    ],
  },
  {
    label: "PREFERENCES",
    items: [
      {
        label: "Document Safety",
        id: "security" as Section,
        icon: ShieldCheck,
      },
    ],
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
      className={`sidebar desk-sidebar ${
        collapsed ? "sidebar-mini" : ""
      } ${mobileOpen ? "sidebar-mobile-open" : ""}`}
    >
      <div className="sidebar-brand">
        <div className="brand-mark desk-brand-mark">
          <BookOpen size={23} strokeWidth={1.7} />
        </div>

        {!collapsed && (
          <div className="brand-copy">
            <strong>ScholarFlow</strong>
            <span>THE RESEARCH DESK</span>
          </div>
        )}

        <button
          className="mobile-close"
          onClick={() => onNavigate(active)}
          aria-label="Close navigation"
        >
          <X size={18} />
        </button>
      </div>

      <div className="desk-sidebar-rule" />

      <nav className="sidebar-navigation desk-navigation">
        {groups.map((group) => (
          <div
            className="desk-nav-group"
            key={group.label}
          >
            {!collapsed && (
              <div className="sidebar-section-label">
                {group.label}
              </div>
            )}

            {group.items.map((item) => {
              const Icon = item.icon;
              const selected = active === item.id;

              return (
                <button
                  key={item.id}
                  className={`nav-item desk-nav-item ${
                    selected ? "nav-item-active" : ""
                  }`}
                  onClick={() => onNavigate(item.id)}
                  title={collapsed ? item.label : undefined}
                  aria-current={selected ? "page" : undefined}
                >
                  <Icon size={18} strokeWidth={1.7} />

                  {!collapsed && <span>{item.label}</span>}

                  {selected && (
                    <span className="nav-active-dot" />
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {!collapsed && (
        <div className="desk-sidebar-bottom">
          <div className="desk-sidebar-note">
            <span>RESEARCH PRINCIPLE</span>

            <p>
              Keep your questions clear and your sources traceable.
            </p>

            <div className="desk-note-decoration">
              <BookOpen size={19} />
              <span>READ · REFLECT · RECORD</span>
            </div>
          </div>
        </div>
      )}

      <button
        className="sidebar-collapse desk-collapse"
        onClick={onToggle}
        title={collapsed ? "Expand navigation" : "Collapse navigation"}
        aria-label="Toggle navigation"
      >
        {collapsed ? (
          <ChevronRight size={17} />
        ) : (
          <>
            <ChevronLeft size={16} />
            <span>Collapse navigation</span>
          </>
        )}
      </button>
    </aside>
  );
}
