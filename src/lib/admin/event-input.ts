export type EventValues = { name: string; startTime: Date; endTime: Date; huntDurationMinutes: number; hintDelayMinutes: number; defaultMinPlayers: number; defaultMaxPlayers: number };

export function parseEventInput(input: Record<string, unknown>, previous?: EventValues): EventValues {
  const name = input.name === undefined ? previous?.name : typeof input.name === "string" ? input.name.trim() : "";
  const parseDate = (value: unknown, fallback?: Date) => {
    if (value === undefined) return fallback;
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return;
    const day = value.slice(0, 10);
    const midnight = new Date(day + "T00:00:00Z");
    if (!Number.isFinite(midnight.getTime()) || midnight.toISOString().slice(0, 10) !== day) return;
    return new Date(value);
  };
  const startTime = parseDate(input.start_time, previous?.startTime);
  const endTime = parseDate(input.end_time, previous?.endTime);
  const integer = (value: unknown, fallback?: number) => value === undefined ? fallback : typeof value === "number" && Number.isSafeInteger(value) ? value : NaN;
  const huntDurationMinutes = integer(input.hunt_duration_minutes, previous?.huntDurationMinutes ?? 60)!;
  const hintDelayMinutes = integer(input.hint_delay_minutes, previous?.hintDelayMinutes ?? 5)!;
  const defaultMinPlayers = integer(input.default_min_players, previous?.defaultMinPlayers ?? 2)!;
  const defaultMaxPlayers = integer(input.default_max_players, previous?.defaultMaxPlayers ?? 4)!;
  if (!name || name.length > 200) throw new Error("Event name is required and must be at most 200 characters");
  if (!startTime || !endTime || !Number.isFinite(startTime.getTime()) || !Number.isFinite(endTime.getTime()) || endTime <= startTime) throw new Error("Enter valid start and end times, with the end after the start");
  if (!Number.isSafeInteger(huntDurationMinutes) || huntDurationMinutes < 1 || huntDurationMinutes > 10080) throw new Error("Hunt duration must be between 1 and 10080 minutes");
  if (!Number.isSafeInteger(hintDelayMinutes) || hintDelayMinutes < 0 || hintDelayMinutes > huntDurationMinutes) throw new Error("Hint delay must be between zero and the hunt duration");
  if (!Number.isSafeInteger(defaultMinPlayers) || !Number.isSafeInteger(defaultMaxPlayers) || defaultMinPlayers < 1 || defaultMaxPlayers < defaultMinPlayers || defaultMaxPlayers > 100) throw new Error("Player limits must be between 1 and 100, with minimum no greater than maximum");
  return { name, startTime, endTime, huntDurationMinutes, hintDelayMinutes, defaultMinPlayers, defaultMaxPlayers };
}
