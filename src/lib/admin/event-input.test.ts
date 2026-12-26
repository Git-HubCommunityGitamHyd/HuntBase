import { test } from "node:test";
import { strict as assert } from "node:assert";
import { parseEventInput } from "./event-input";
import { configuredAppOrigin } from "./app-origin";

const valid = { name: "Campus hunt", start_time: "2027-01-01T09:00:00+05:30", end_time: "2027-01-01T12:00:00+05:30", hunt_duration_minutes: 120, hint_delay_minutes: 0, default_min_players: 1, default_max_players: 4 };

test("event input accepts explicit timezone and zero hint delay", () => {
  const result = parseEventInput(valid);
  assert.equal(result.startTime.toISOString(), "2027-01-01T03:30:00.000Z");
  assert.equal(result.hintDelayMinutes, 0);
});

test("event input rejects contradictory and malformed settings", () => {
  for (const input of [
    { end_time: valid.start_time },
    { hunt_duration_minutes: 0 },
    { hint_delay_minutes: 121 },
    { default_min_players: 5, default_max_players: 4 },
    { start_time: "bad" },
    { start_time: "2026-02-30T00:00:00Z" },
    { start_time: "2026-12-31T23:59:00" },
  ]) assert.throws(() => parseEventInput({ ...valid, ...input }));
});

test("QR origin is explicit and rejects request-style URLs", () => {
  assert.equal(configuredAppOrigin("https://huntbase.example"), "https://huntbase.example");
  for (const value of [undefined, "http://untrusted.example", "https://user:secret@huntbase.example", "https://huntbase.example/path", "javascript:alert(1)"]) assert.equal(configuredAppOrigin(value), null);
});
