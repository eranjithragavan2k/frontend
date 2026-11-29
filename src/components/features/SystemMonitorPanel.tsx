"use client";

import { useEffect, useState } from "react";

import SystemStats from "@/components/dashboard/SystemStats";
import Icon from "@/components/ui/Icon";
import { getSystemStats } from "@/lib/api";
import type { SystemStatsData } from "@/components/dashboard/SystemStats";

export default function SystemMonitorPanel() {
  const [stats, setStats] = useState<SystemStatsData | null>(null);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState("");

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const result = await getSystemStats();
        if (active) {
          setStats(result);
          setUpdatedAt(new Date(result.timestamp).toLocaleTimeString());
          setError("");
        }
      } catch (refreshError) {
        if (active) setError(refreshError instanceof Error ? refreshError.message : "System stats unavailable.");
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5_000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  return (
    <section className="feature-page">
      <div className="feature-eyebrow">LIVE LOCAL METRICS</div>
      <h1>System Monitor</h1>
      <p className="feature-intro">CPU, memory, storage, and network status reported by the backend machine.</p>
      {stats ? <SystemStats stats={stats} /> : <div className="feature-notice"><Icon name="monitor" size={18} />Waiting for system metrics…</div>}
      {error && <p className="feature-error" role="alert">{error}</p>}
      {updatedAt && <p className="feature-footnote">Last updated {updatedAt} · refreshes every 5 seconds</p>}
    </section>
  );
}
