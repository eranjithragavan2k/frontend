export function getImageGenerationPrompt(message: string): string | null {
  const command = message
    .trim()
    .replace(/^(?:(?:hey|okay)\s+)?friday\b[\s,.:!-]*/i, "")
    .replace(/^(?:please|can you|could you|i want you to)\s+/i, "");

  const imageCommand = command.match(
    /^(?:create|generate|make|design)\s+(?:(?:me)\s+)?(?:(?:an?|the)\s+)?(image|picture|photo|illustration|artwork|logo|wallpaper)\b(.*)$/i,
  );
  if (imageCommand) {
    const suffix = imageCommand[2].trim().replace(/[.!?]+$/, "").trim();
    const description = suffix.replace(/^(?:of|showing|with|for)\b\s*/i, "").trim();
    return description ? `${imageCommand[1]} ${suffix}`.trim() : "";
  }

  const drawCommand = command.match(/^(?:draw|paint)(?:\s+(.+))?$/i);
  return drawCommand
    ? (drawCommand[1] || "").trim().replace(/[.!?]+$/, "").trim()
    : null;
}
