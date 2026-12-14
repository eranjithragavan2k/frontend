export const THREAD_IDLE_THRESHOLD_MS = 45_000;

export function isConversationIdle(
  lastInputAt: number | null,
  now: number,
): boolean {
  return lastInputAt !== null && now - lastInputAt >= THREAD_IDLE_THRESHOLD_MS;
}
