import { test } from "node:test";
import assert from "node:assert/strict";
import { gameClock, hintDelayMs, validateHuntActiveState } from "./hunt-lifecycle";

const at = (seconds: number) => new Date(seconds * 1000);
const event = { id: "event", isActive: true, huntStatus: "active", startTime: at(0), endTime: at(600),
    huntStartedAt: at(0), huntDurationMinutes: 2 };
const pauses = [{ pausedAt: at(10), resumedAt: at(20) }, { pausedAt: at(30), resumedAt: at(60) }];

test("zero delay is immediate and absent hints incur no penalty", () => {
    assert.equal(hintDelayMs("hint", 0, at(0), at(0), []), 0);
    assert.equal(hintDelayMs(" ", 0, at(0), at(1), []), null);
});
test("hunt and hint budgets exclude overlapping pause time and never go negative", () => {
    assert.equal(gameClock(event, pauses, at(90), false).remainingMs, 70000);
    assert.equal(hintDelayMs("hint", 1, at(15), at(90), pauses), 20000);
    assert.equal(hintDelayMs("hint", 1, at(15), at(111), pauses), 0);
    assert.equal(gameClock(event, pauses, at(161), false).remainingMs, 0);
});
test("open pauses freeze the clock and reject gameplay", () => {
    const paused = { ...event, huntStatus: "paused" };
    const open = [{ pausedAt: at(5) }];
    for (const now of [at(15), at(85)]) {
        assert.equal(gameClock(paused, open, now, false).remainingMs, 115000);
        assert.equal(validateHuntActiveState(paused, open, now).allowed, false);
    }
});
test("waiting, active, stopped and completed are distinct", () => {
    assert.equal(gameClock({ ...event, huntStartedAt: null }, [], at(1), false).state, "waiting");
    assert.equal(gameClock(event, [], at(1), false).state, "active");
    assert.equal(gameClock({ ...event, huntStatus: "completed" }, [], at(1), false).state, "stopped");
    assert.equal(gameClock(event, [], at(1), true).state, "completed");
});

test("active, paused and stopped clocks respect the same deadline", () => {
    assert.equal(gameClock(event,pauses,at(160),false).state,"stopped");
    assert.equal(validateHuntActiveState(event,pauses,at(160)).allowed,false);
    assert.equal(gameClock({...event,huntStatus:"paused"},[{pausedAt:at(20)}],at(600),false).remainingMs,0);
    const ended = {...event,huntEndedAt:at(30),huntStatus:"completed"};
    assert.equal(gameClock(ended,[],at(900),false).remainingMs,90000);
});
