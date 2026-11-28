import { describe, it, expect } from "vitest";
import {
  addKeepPlant, addSeed, blankGarden, buildICS, chapterOf, chapterWords, confirmKept, keepStats, KEEP_SEEDS, letterOpened, logSlip, RAIN_WORDS, rainLeft, SLIP_WORDS, tendedToday, undoSlip, fromSecondWindBackup, helpPeople, markShowedUp, parsePerson, pendingLetter,
  planIsUsable, plantSeeds, recordCheckin, stageOf, summarizeSince, toggleRest, toggleTend, type Garden,
} from "./garden";

const T = "2026-11-22";
const seeded = (): Garden => ({ ...plantSeeds(blankGarden(), ["water", "meds"]), gardenStart: "2026-11-01" });

describe("growth", () => {
  it("tending grows a plant and never shrinks it across days", () => {
    let g = seeded();
    g = toggleTend(g, "water", "2026-11-20").garden;
    g = toggleTend(g, "water", "2026-11-21").garden;
    expect(stageOf(g.plants[0])).toBe(1);
    g = toggleTend(g, "water", T).garden;
    expect(stageOf(g.plants[0])).toBe(2);
  });
  it("a second tap the same day untends, and says nothing", () => {
    let g = seeded();
    g = toggleTend(g, "water", T).garden;
    const r = toggleTend(g, "water", T);
    expect(r.garden.plants[0].tends).toEqual([]);
    expect(r.message).toBeNull();
  });
  it("announces growth", () => {
    const r = toggleTend(seeded(), "water", T);
    expect(r.message).toBe("Your water grew a little.");
  });
  it("rest days count as care, but not on a day already tended", () => {
    let g = seeded();
    const r = toggleRest(g, "meds", T);
    expect(r.message).toBe("Rest counts as tending.");
    expect(stageOf(r.garden.plants[1])).toBe(1);
    g = toggleTend(g, "meds", T).garden;
    expect(toggleRest(g, "meds", T).garden).toBe(g);
  });
  it("does not mutate the input", () => {
    const g = seeded();
    toggleTend(g, "water", T);
    expect(g.plants[0].tends).toEqual([]);
  });
});

describe("check-ins", () => {
  it("a mood of 1 or 2 grows a winter bloom, once per day", () => {
    let g = recordCheckin(seeded(), T, "am", { mood: 2, small: null }, 1);
    g = recordCheckin(g, T, "pm", { mood: 1, small: null }, 2);
    expect(g.hardy).toEqual([T]);
    expect(g.checkins[T].am?.mood).toBe(2);
    expect(g.checkins[T].pm?.mood).toBe(1);
  });
  it("summarizes the time since the last session for Prep", () => {
    let g = recordCheckin(seeded(), "2026-11-10", "am", { mood: 5, small: null }, 1);
    g = recordCheckin(g, "2026-11-20", "am", { mood: 2, small: null }, 1);
    g = recordCheckin(g, "2026-11-21", "pm", { mood: 4, small: null }, 1);
    g = toggleTend(g, "water", "2026-11-21").garden;
    const s = summarizeSince(g, "2026-11-18", T);
    expect(s).toEqual({ checkins: 2, averageMood: 3, hardDays: 1, daysTended: 1, moods: [{ date: "2026-11-20", mood: 2 }, { date: "2026-11-21", mood: 4 }], keeping: [] });
  });
});

describe("letters", () => {
  it("brings the 3-day milestone first", () => {
    let g = seeded();
    ["2026-11-20", "2026-11-21", T].forEach((d) => (g = markShowedUp(g, d)));
    expect(pendingLetter(g, T)).toEqual({ type: "milestone", key: "m3", text: "Three days in your greenhouse. Something is taking root." });
  });
  it("offers a seed after the first week, and nothing twice in a day", () => {
    const g = { ...seeded(), seen: ["m3"], days: ["a", "b", "c"] };
    expect(pendingLetter(g, T)).toEqual({ type: "seed", key: "w3" });
    expect(pendingLetter({ ...g, birdSeen: { [T]: true } }, T)).toBeNull();
  });
  it("adds a new seed once", () => {
    const g = addSeed(seeded(), "pottery");
    expect(g.plants.map((p) => p.id)).toEqual(["water", "meds", "pottery"]);
    expect(addSeed(g, "pottery")).toBe(g);
  });
});

describe("safety plan", () => {
  it("parses people the same way as Second Wind", () => {
    expect(parsePerson("Maria, 555-123-4567")).toEqual({ name: "Maria", phone: "555-123-4567", tel: "5551234567" });
    expect(parsePerson("Dr. Lee")).toEqual({ name: "Dr. Lee", phone: "", tel: "" });
  });
  it("lists helpers and professionals, but not 988 twice", () => {
    const plan = { ...blankGarden().plan, help: "Mom, 555 111 2222", pros: "988 Suicide & Crisis Lifeline, 988\nDr. Kim, 212-555-0100" };
    expect(helpPeople(plan).map((p) => p.name)).toEqual(["Mom", "Dr. Kim"]);
  });
  it("needs a coping step and a person", () => {
    expect(planIsUsable(blankGarden().plan)).toBe(false);
    expect(planIsUsable({ ...blankGarden().plan, coping: "Walk" })).toBe(true);
  });
});

describe("reminders and import", () => {
  it("builds a calendar with daily check-ins and upcoming appointments only", () => {
    const g = { ...seeded(), appts: [
      { id: 1, what: "Therapy, weekly", date: "2026-11-25", time: "15:00", where: "", note: "Ask about sleep" },
      { id: 2, what: "Old", date: "2026-11-01", time: "", where: "", note: "" },
    ] };
    const ics = buildICS(g, T, new Date("2026-11-22T12:00:00Z"));
    expect(ics).toContain("RRULE:FREQ=DAILY");
    expect(ics).toContain("DTSTART:20261125T150000");
    expect(ics).toContain("SUMMARY:Therapy\\, weekly");
    expect(ics).not.toContain("SUMMARY:Old");
  });
  it("imports a Second Wind backup and rejects other files", () => {
    const backup = { onboarded: true, name: "Alison", bird: "Wren", startDate: "2026-11-10", plants: [{ id: "water", name: "water", icon: "💧", color: "#7FA7B8", tends: ["2026-11-11"] }], plan: { coping: "Walk" }, jar: [{ date: "2026-11-12", text: "Tea" }] };
    const { garden, name } = fromSecondWindBackup(backup);
    expect(name).toBe("Alison");
    expect(garden.plants[0].rests).toEqual([]);
    expect(garden.plan.coping).toBe("Walk");
    expect(garden.plan.pros).toBe("988 Suicide & Crisis Lifeline, 988");
    expect(garden.times).toEqual({ am: "08:30", pm: "20:30" });
    expect(() => fromSecondWindBackup({ hello: 1 })).toThrow();
  });
});

const keep = (since = "2026-11-01"): Garden => addKeepPlant(seeded(), KEEP_SEEDS[0], since);
const kp = (g: Garden) => g.plants.find((p) => p.kind === "keep")!;

describe("keeping plants", () => {
  it("counts every day since the start, including today", () => {
    expect(keepStats(kp(keep()), T)).toMatchObject({ daysKept: 22, run: 22, slips: 0, rainLeft: 2, keptLast28: 22, daysLast28: 22 });
  });
  it("a slip takes away one day, not all of them", () => {
    const r = logSlip(keep(), "weedfree", "2026-11-15", "", false);
    expect(r.message).toBe(SLIP_WORDS);
    expect(keepStats(kp(r.garden), T)).toMatchObject({ daysKept: 21, run: 7, slips: 1 });
  });
  it("a rain day keeps the run but is still recorded honestly", () => {
    const r = logSlip(keep(), "weedfree", "2026-11-15", "rough call with family", true);
    expect(r.message).toBe(RAIN_WORDS);
    expect(kp(r.garden).slips).toEqual([{ date: "2026-11-15", note: "rough call with family", rain: true }]);
    expect(keepStats(kp(r.garden), T)).toMatchObject({ daysKept: 21, run: 21, rainLeft: 1 });
  });
  it("a rain day costs a line of reflection, and there are only two per 30 days", () => {
    expect(kp(logSlip(keep(), "weedfree", "2026-11-15", "  ", true).garden).slips![0].rain).toBe(false);
    let g = logSlip(keep(), "weedfree", "2026-11-10", "a", true).garden;
    g = logSlip(g, "weedfree", "2026-11-12", "b", true).garden;
    expect(rainLeft(kp(g), "2026-11-12")).toBe(0);
    expect(kp(logSlip(g, "weedfree", "2026-11-14", "c", true).garden).slips![2].rain).toBe(false);
    expect(rainLeft(kp(g), "2026-12-12")).toBe(2);
  });
  it("undoing a slip gives the day back; confirming today clears a slip today", () => {
    let g = logSlip(keep(), "weedfree", T, "", false).garden;
    expect(tendedToday(kp(g), T)).toBe(false);
    expect(keepStats(kp(undoSlip(g, "weedfree", T)), T).daysKept).toBe(22);
    g = confirmKept(g, "weedfree", T);
    expect(kp(g).slips).toEqual([]);
    expect(kp(g).tends).toEqual([T]);
  });
  it("tapping and resting don't apply to keeping plants", () => {
    const g = keep();
    expect(toggleTend(g, "weedfree", T).garden).toBe(g);
    expect(toggleRest(g, "weedfree", T).garden).toBe(g);
  });
  it("grows by days kept", () => {
    expect(stageOf(kp(keep("2026-11-20")), T)).toBe(2);
  });
  it("gives a second plant of the same kind its own id", () => {
    const g = addKeepPlant(keep(), KEEP_SEEDS[0], T);
    expect(g.plants.filter((p) => p.kind === "keep").map((p) => p.id)).toEqual(["weedfree", "weedfree-2"]);
  });
  it("shows the weed-free days to the psychiatrist summary", () => {
    const g = logSlip(keep(), "weedfree", "2026-11-20", "", false).garden;
    expect(summarizeSince(g, "2026-11-16", T).keeping).toEqual([{ name: "weed-free", kept: 6, days: 7, slips: 1 }]);
  });
});

describe("the path", () => {
  it("splits progress into short chapters", () => {
    expect(chapterOf(0)).toEqual({ from: 0, to: 3, step: 0, size: 3, showLeft: false });
    expect(chapterOf(8)).toEqual({ from: 7, to: 14, step: 1, size: 7, showLeft: false });
    expect(chapterOf(12)).toMatchObject({ from: 7, to: 14, step: 5, showLeft: true });
    expect(chapterOf(400)).toMatchObject({ from: 365, to: 730, step: 35 });
  });
  it("shows steps taken early and steps left near the landmark", () => {
    expect(chapterWords(chapterOf(8), "keep")).toBe("1 day into this stretch");
    expect(chapterWords(chapterOf(12), "keep")).toBe("2 more days to 14");
    expect(chapterWords(chapterOf(7), "tend")).toBe("A new stretch of path, toward 14");
  });
  it("sends one letter for the highest landmark, then marks the smaller ones seen", () => {
    const g = { ...keep("2026-11-10"), seen: ["m3", "m7"], days: [] as string[] };
    const l = pendingLetter(g, T);
    expect(l).toEqual({ type: "milestone", key: "p7:weedfree", text: "A week weed-free. That is real, and it is yours." });
    const after = letterOpened(g, "p7:weedfree", T);
    expect(after.seen).toEqual(expect.arrayContaining(["p3:weedfree", "p7:weedfree"]));
    expect(pendingLetter({ ...after, birdSeen: {} }, T)).not.toMatchObject({ key: "p3:weedfree" });
  });
});
