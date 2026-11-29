
"use client";

import Icon from "@/components/ui/Icon";

interface HeaderProps {
  title: string;
  backendStatus: "connected" | "disconnected" | "checking";
  onMenu: () => void;
  mode: string;
  onModeChange: (mode: string) => void;
}

export default function Header({
  title,
  backendStatus,
  onMenu,
  mode,
  onModeChange,
}: HeaderProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4 mb-8">
      <div className="flex items-center gap-3">
        <button
          className="md:hidden secondary-button"
          onClick={onMenu}
          aria-label="Open navigation"
        >
          <Icon name="menu" size={18} />
        </button>

        <div>
          <p className="text-[10px] text-slate-500 tracking-[3px]">
            FRIDAY / WORKSPACE
          </p>
          <h2 className="text-xl font-semibold mt-1">
            {title}
          </h2>
        </div>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <div className="glass-card px-3 py-2 flex items-center gap-2">
          <span
            className={`status-dot ${
              backendStatus === "connected"
                ? ""
                : "bg-red-500"
            }`}
            style={
              backendStatus === "connected"
                ? undefined
                : {
                    background: "#f87171",
                    boxShadow: "0 0 10px #f87171",
                  }
            }
          />

          <span className="text-[10px] text-slate-300">
            {backendStatus === "connected"
              ? "BACKEND ONLINE"
              : backendStatus === "checking"
                ? "CONNECTING"
                : "BACKEND OFFLINE"}
          </span>
        </div>

        <div className="glass-card flex items-center gap-2 px-3 py-2">
          <Icon name="cpu" size={14} className="accent-text" />

          <select
            value={mode}
            onChange={(e) => onModeChange(e.target.value)}
            className="bg-transparent text-xs text-slate-300 outline-none"
            aria-label="Assistant mode"
          >
            <option value="AUTOMATIC" className="bg-slate-900">
              Automatic
            </option>
            <option value="PERSONAL" className="bg-slate-900">
              Personal
            </option>
            <option value="JARVIS" className="bg-slate-900">
              Jarvis
            </option>
            <option value="DEVELOPER" className="bg-slate-900">
              Developer
            </option>
            <option value="CARE" className="bg-slate-900">
              Care
            </option>
          </select>

          <Icon name="chevronDown" size={12} className="text-slate-500" />
        </div>
      </div>
    </header>
  );
}
