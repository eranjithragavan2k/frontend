import type { IconName } from "@/components/ui/Icon";

export const features = [
  { id: "home", label: "FRIDAY Console", icon: "dashboard", section: "ASSISTANT" },
  { id: "chat", label: "AI Chat", icon: "message", section: "ASSISTANT" },
  { id: "history", label: "History", icon: "history", section: "ASSISTANT" },
  { id: "shopping", label: "Smart Shopping", icon: "shoppingCart", section: "TOOLS" },
  { id: "website", label: "Website Analyzer", icon: "globe", section: "TOOLS" },
  { id: "files", label: "File Upload", icon: "upload", section: "TOOLS" },
  { id: "images", label: "Image Generation", icon: "image", section: "TOOLS" },
  { id: "reminders", label: "Reminders", icon: "clock", section: "TOOLS" },
  { id: "system", label: "System Monitor", icon: "monitor", section: "SYSTEM" },
  { id: "settings", label: "Settings", icon: "settings", section: "SYSTEM" },
] as const satisfies readonly {
  id: string;
  label: string;
  icon: IconName;
  section: string;
}[];

export type FeatureId = (typeof features)[number]["id"];
