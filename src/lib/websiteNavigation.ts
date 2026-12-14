const WEBSITE_DESTINATIONS = [
  { names: ["amazon"], url: "https://www.amazon.com" },
  { names: ["discord"], url: "https://discord.com/app" },
  { names: ["facebook"], url: "https://www.facebook.com" },
  { names: ["github"], url: "https://github.com" },
  { names: ["gmail"], url: "https://mail.google.com" },
  { names: ["google", "google search"], url: "https://www.google.com" },
  { names: ["google drive", "drive"], url: "https://drive.google.com" },
  { names: ["instagram"], url: "https://www.instagram.com" },
  { names: ["linkedin"], url: "https://www.linkedin.com" },
  { names: ["reddit"], url: "https://www.reddit.com" },
  { names: ["slack"], url: "https://slack.com" },
  { names: ["wikipedia"], url: "https://www.wikipedia.org" },
  { names: ["whatsapp", "whatsapp web"], url: "https://web.whatsapp.com" },
  { names: ["youtube"], url: "https://www.youtube.com" },
  { names: ["zoom"], url: "https://zoom.us" },
] as const;

export function resolveWebsiteUrl(command: string): string | null {
  const match = command.match(/^(?:open|go to|visit|browse to)\s+(.+)$/i);
  if (!match) return null;

  const requested = match[1].trim().toLowerCase().replace(/[.!?]+$/, "");
  const destination = WEBSITE_DESTINATIONS.find((site) =>
    site.names.some((name) => name === requested)
  );
  return destination?.url ?? null;
}
