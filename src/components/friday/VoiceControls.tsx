
"use client";

import Icon from "@/components/ui/Icon";

interface Props {
  enabled: boolean;
  onToggle: () => void;
}

export default function VoiceControls({
  enabled,
  onToggle,
}: Props) {
  return (
    <div className="flex justify-center items-center gap-4">
      <button
        onClick={onToggle}
        className={`w-16 h-16 rounded-full flex items-center justify-center border transition-all ${
          enabled
            ? "bg-cyan-500/20 border-cyan-400 text-cyan-300"
            : "bg-slate-900 border-slate-700 text-slate-400"
        }`}
        aria-label={enabled ? "Disable voice mode" : "Enable voice mode"}
      >
        {enabled ? <Icon name="mic" size={24} /> : <Icon name="micOff" size={24} />}
      </button>

      <div>
        <p className="text-xs text-slate-300 font-medium">
          {enabled ? "Voice enabled" : "Voice disabled"}
        </p>
        <p className="text-[10px] text-slate-500 mt-1">
          {enabled
            ? "Voice engine not connected yet"
            : "Voice integration pending"}
        </p>
      </div>

      <Icon name="volume" size={20} className="text-slate-500" />
    </div>
  );
}
