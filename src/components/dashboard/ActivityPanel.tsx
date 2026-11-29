
"use client";

import Icon from "@/components/ui/Icon";
import { FridayEvent } from "@/hooks/useFriday";

interface Props {
  events: FridayEvent[];
}

export default function ActivityPanel({ events }: Props) {
  return (
    <section className="glass-card p-5">
      <div className="flex justify-between items-center mb-5">
        <div className="flex items-center gap-2">
          <Icon name="activity" size={17} className="accent-text" />
          <h3 className="text-sm font-semibold">
            Recent Activity
          </h3>
        </div>
        <Icon name="radio" size={15} className="text-slate-500" />
      </div>

      {events.length === 0 ? (
        <div className="text-center py-8 text-slate-500">
          <Icon name="activity" size={25} className="mx-auto mb-3" />
          <p className="text-xs">No backend events received.</p>
        </div>
      ) : (
        <div className="space-y-3 max-h-60 overflow-y-auto">
          {[...events].reverse().map((event, index) => (
            <div
              key={`${event.timestamp}-${index}`}
              className="flex gap-3 items-start border-b border-white/5 pb-3"
            >
              <span className="w-2 h-2 mt-1.5 rounded-full bg-cyan-400" />

              <div className="min-w-0">
                <p className="text-xs text-slate-300">
                  {event.message || event.type}
                </p>

                <p className="text-[10px] text-slate-500 mt-1">
                  {event.timestamp
                    ? new Date(event.timestamp).toLocaleTimeString()
                    : "Time unavailable"}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
