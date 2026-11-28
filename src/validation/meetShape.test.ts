import { isValidMeetState } from "./meetShape";
import { getAge } from "../logic/entry";
import { newDefaultEntry } from "../logic/entry";
import { validateState, samePublicState } from "./publicMeet";

test("saved meet contract rejects missing fields and incompatible state before import", () => {
  const fixture = require("../../sync/fixture.cjs");
  const state = fixture();
  expect(isValidMeetState(state)).toBe(true);
  state.meet.platformsOnDays = [1, 2];
  expect(isValidMeetState(state)).toBe(true); // Upstream retains unused days when the duration is reduced.
  delete state.registration.entries[0].events;
  expect(isValidMeetState(state)).toBe(false);
  const incompatible = fixture();
  incompatible.versions.stateVersion = "future";
  expect(isValidMeetState(incompatible)).toBe(false);
  const broken = fixture();
  broken.meet.weightClassesKgWomen = undefined;
  expect(isValidMeetState(broken)).toBe(false);
});

test("public age fallback exactly preserves the original day and manual-age calculation", () => {
  const original = { ...newDefaultEntry(1), birthDate: "1986-11-29", day: 2, age: 0 };
  const resolvedAge = getAge(original, "2026-11-28");
  expect(resolvedAge).toBe(40);
  const snapshot = { ...original, birthDate: "", resolvedAge };
  expect(snapshot.age).toBe(0);
  expect(getAge(snapshot, "2026-11-28")).toBe(resolvedAge);
  expect(getAge({ ...original, age: 35, resolvedAge: 99 }, "2026-11-28")).toBe(35);
  expect(getAge({ ...original, resolvedAge: 99 }, "2026-11-28")).toBe(40);
});

test("the source projector strips unknown and administrative fields before transport", () => {
  const state = require("../../sync/fixture.cjs")();
  state.privateRoot = "secret";
  state.versions.privateVersion = "secret";
  state.meet.privateMeet = "secret";
  state.lifting.privateLifting = "secret";
  state.meet.plates = [{ weightKg: 25, pairCount: 1, color: "#fff", privatePlate: "secret" }];
  state.registration.entries[0].privateAthlete = "secret";
  const publicState = JSON.stringify(validateState(state));
  expect(publicState).not.toContain("secret");
  expect(publicState).not.toContain("privado");
  expect(state.registration.entries[0].notes).toBe("privado");
});

test("first-release age compatibility never permits an older attempt to replace a newer one", () => {
  const current = require("../../sync/fixture.cjs")();
  current.registration.entries[0].age = 0;
  current.registration.entries[0].resolvedAge = 40;
  const previous = JSON.parse(JSON.stringify(current));
  previous.registration.entries[0].age = 40;
  delete previous.registration.entries[0].resolvedAge;
  expect(samePublicState(current, previous)).toBe(true);
  previous.registration.entries[0].squatKg[0] = 105;
  expect(samePublicState(current, previous)).toBe(false);
  previous.registration.entries[0].squatKg[0] = 100;
  previous.registration.entries[0].resolvedAge = 40;
  expect(samePublicState(current, previous)).toBe(false);
});
