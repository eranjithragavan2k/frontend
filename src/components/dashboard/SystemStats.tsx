
"use client";

import Icon from "@/components/ui/Icon";

export interface SystemStatsData {
  cpu_percent: number;
  memory_percent: number;
  disk_percent: number;
  network_status: string;
}

interface Props {
  stats: SystemStatsData | null;
}

const cards = [
  { key: "cpu_percent", title: "CPU USAGE", icon: "cpu" },
  { key: "memory_percent", title: "MEMORY", icon: "memory" },
  { key: "disk_percent", title: "DISK SPACE", icon: "hardDrive" },
] as const;

export default function SystemStats({ stats }: Props) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {cards.map((card) => {
        const value = stats
          ? stats[card.key as keyof SystemStatsData]
          : null;

        return (
          <div key={card.key} className="glass-card p-5">
            <div className="flex justify-between items-center">
              <p className="text-[10px] text-slate-500 tracking-widest">
                {card.title}
              </p>
              <Icon name={card.icon} size={18} className="accent-text" />
            </div>

            <div className="mt-5">
              <p className="stat-value">
                {typeof value === "number"
                  ? `${value.toFixed(1)}%`
                  : "--"}
              </p>

              <div className="w-full h-1.5 bg-slate-800 rounded-full mt-4 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-blue-600 to-cyan-300 transition-all"
                  style={{
                    width:
                      typeof value === "number"
                        ? `${Math.min(100, Math.max(0, value))}%`
                        : "0%",
                  }}
                />
              </div>
            </div>
          </div>
        );
      })}

      <div className="glass-card p-5">
        <div className="flex justify-between">
          <p className="text-[10px] text-slate-500 tracking-widest">
            NETWORK
          </p>
          <Icon name="wifi" size={18} className="accent-text" />
        </div>

        <p className="text-lg font-semibold mt-5">
          {stats?.network_status ?? "Unknown"}
        </p>

        <p className="text-[10px] text-slate-500 mt-3">
          {stats ? "Live backend data" : "Awaiting system API"}
        </p>
      </div>
    </div>
  );
}
