
"use client";

import Icon from "@/components/ui/Icon";

interface SidebarProps {
  active: string;
  onNavigate: (page: string) => void;
  mobileOpen: boolean;
  onClose: () => void;
}

const navigation = [
  {
    title: "MAIN",
    items: [
      { name: "Dashboard", icon: "dashboard" },
      { name: "AI Chat", icon: "message" },
      { name: "Voice Assistant", icon: "mic" },
    ],
  },
  {
    title: "AUTOMATION",
    items: [
      { name: "System Monitor", icon: "monitor" },
      { name: "Applications", icon: "appWindow" },
      { name: "Browser Automation", icon: "globe" },
    ],
  },
  {
    title: "AI WORKSPACE",
    items: [
      { name: "Developer Studio", icon: "code" },
      { name: "Image Studio", icon: "image" },
      { name: "History", icon: "history" },
      { name: "Memory", icon: "brain" },
    ],
  },
  {
    title: "CONFIGURATION",
    items: [
      { name: "AI Settings", icon: "settings" },
      { name: "Security", icon: "shield" },
    ],
  },
] as const;

export default function Sidebar({
  active,
  onNavigate,
  mobileOpen,
  onClose,
}: SidebarProps) {
  return (
    <>
      {mobileOpen && (
        <button
          aria-label="Close navigation overlay"
          onClick={onClose}
          className="fixed inset-0 z-20 bg-black/60 md:hidden"
        />
      )}

      <aside
        className={`sidebar ${mobileOpen ? "mobile-open" : ""}`}
      >
        <div className="flex items-center justify-between mb-10 px-2">
          <div>
            <h1 className="text-2xl font-bold tracking-[5px] accent-text">
              FRIDAY
            </h1>
            <p className="text-[9px] text-slate-500 tracking-[3px] mt-1">
              AI INTELLIGENCE
            </p>
          </div>

          <button
            className="md:hidden text-slate-400"
            onClick={onClose}
            aria-label="Close sidebar"
          >
            <Icon name="close" size={20} />
          </button>
        </div>

        <div className="space-y-7">
          {navigation.map((group) => (
            <div key={group.title}>
              <p className="text-[9px] tracking-[2px] text-slate-600 px-3 mb-3">
                {group.title}
              </p>

              <div className="space-y-1">
                {group.items.map((item) => {
                  return (
                    <button
                      key={item.name}
                      onClick={() => {
                        onNavigate(item.name);
                        onClose();
                      }}
                      className={`nav-item ${
                        active === item.name ? "active" : ""
                      }`}
                    >
                      <Icon name={item.icon} size={17} />
                      <span>{item.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="absolute bottom-6 left-4 right-4 glass-card p-3">
          <div className="flex items-center gap-2">
            <Icon name="heart" size={15} className="accent-text" />
            <span className="text-xs text-slate-300">
              Always here to help
            </span>
          </div>
          <p className="text-[9px] text-slate-500 mt-2">
            FRIDAY PERSONAL AI SYSTEM
          </p>
        </div>
      </aside>
    </>
  );
}
