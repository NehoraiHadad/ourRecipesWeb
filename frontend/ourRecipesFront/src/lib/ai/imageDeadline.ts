// Both Next image routes allow 120 seconds. Leave five seconds for parsing,
// response serialization and scheduling. Count task creation against polling.
export function imageDeadline(): number {
  return Date.now() + 115_000;
}

export function remainingMs(deadline: number, reserve = 0): number {
  const duration = deadline - Date.now() - reserve;
  if (duration < 1) throw new Error('Image generation time budget exhausted');
  return duration;
}
