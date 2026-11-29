
"use client";

export type FridayState =
  | "IDLE"
  | "LISTENING"
  | "PROCESSING"
  | "THINKING"
  | "EXECUTING"
  | "SPEAKING"
  | "SUCCESS"
  | "ERROR";

interface Props {
  state: FridayState;
}

const stateLabels: Record<FridayState, string> = {
  IDLE: "SYSTEM STANDBY",
  LISTENING: "LISTENING",
  PROCESSING: "PROCESSING INPUT",
  THINKING: "THINKING",
  EXECUTING: "EXECUTING TASK",
  SPEAKING: "FRIDAY SPEAKING",
  SUCCESS: "TASK COMPLETED",
  ERROR: "SYSTEM ERROR",
};

export default function FridayOrb({ state }: Props) {
  const active = [
    "LISTENING",
    "PROCESSING",
    "THINKING",
    "EXECUTING",
    "SPEAKING",
  ].includes(state);

  return (
    <div className="orb-container flex-col gap-6">
      <div
        className={`orb ${active ? "orb-active" : ""}`}
        data-state={state}
        aria-hidden="true"
      >
        <div className="orb-core rounded-full border border-white/40" />
      </div>

      <div className="text-center">
        <p className="accent-text text-xs tracking-[5px] font-semibold">
          {stateLabels[state]}
        </p>
        <p className="text-slate-500 text-[10px] mt-2 tracking-widest">
          FRIDAY INTELLIGENCE CORE
        </p>
      </div>
    </div>
  );
}
