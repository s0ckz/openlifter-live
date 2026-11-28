// Shared import/transport contract. Pure CommonJS so browser, Node and Worker
// builds use the same validation before replacing a known-good competition.
function isValidMeetState(state) {
  const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const text = (v, max = 20000) => typeof v === "string" && v.length <= max;
  const number = (v, max = 2000) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max;
  const integer = (v, max = 1000000000) => Number.isSafeInteger(v) && v >= 0 && v <= max;
  const list = (v, check, max = 5000) => Array.isArray(v) && v.length <= max && v.every(check);
  if (
    !object(state) ||
    !object(state.versions) ||
    state.versions.stateVersion !== "0" ||
    !text(state.versions.releaseVersion, 100) ||
    !["de", "el", "eo", "en", "es", "et", "fr", "hr", "it", "lt", "nl", "pt", "ru", "tr", "uk", "zh-Hans"].includes(
      state.language,
    ) ||
    !object(state.meet) ||
    !object(state.registration) ||
    !object(state.lifting)
  )
    return false;
  const m = state.meet,
    r = state.registration,
    l = state.lifting;
  if (
    !["name", "country", "state", "city", "federation", "date"].every((k) => text(m[k], 1000)) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(m.date) ||
    !integer(m.lengthDays, 366) ||
    m.lengthDays < 1 ||
    !list(m.platformsOnDays, (v) => integer(v, 100) && v >= 1, 366) ||
    m.platformsOnDays.length < m.lengthDays ||
    !list(m.divisions, (v) => text(v, 300), 1000) ||
    !["weightClassesKgMen", "weightClassesKgWomen", "weightClassesKgMx"].every((k) =>
      list(m[k], (v) => number(v), 1000),
    ) ||
    ![
      "AH",
      "Bodyweight Multiple",
      "Dots",
      "Glossbrenner",
      "IPF GL Points",
      "IPF Points",
      "NASA Points",
      "Reshel",
      "Schwartz/Malone",
      "Total",
      "Wilks",
      "Wilks2020",
    ].includes(m.formula) ||
    !["None", "FosterMcCulloch"].includes(m.ageCoefficients) ||
    ![
      "combineSleevesAndWraps",
      "combineSingleAndMulti",
      "allow4thAttempts",
      "roundTotalsDown",
      "inKg",
      "showAlternateUnits",
    ].every((k) => typeof m[k] === "boolean") ||
    !["squatBarAndCollarsWeightKg", "benchBarAndCollarsWeightKg", "deadliftBarAndCollarsWeightKg"].every((k) =>
      number(m[k]),
    ) ||
    !list(m.plates, (v) => object(v) && number(v.weightKg) && integer(v.pairCount, 1000) && text(v.color, 64), 1000)
  )
    return false;
  if (
    !integer(l.day, 366) ||
    l.day < 1 ||
    !integer(l.platform, 100) ||
    l.platform < 1 ||
    !/^[A-P]$/.test(l.flight) ||
    !["S", "B", "D"].includes(l.lift) ||
    !(l.overrideAttempt === null || (integer(l.overrideAttempt, 5) && l.overrideAttempt > 0)) ||
    !(l.overrideEntryId === null || integer(l.overrideEntryId)) ||
    !number(l.columnDivisionWidthPx, 10000)
  )
    return false;
  if (!integer(r.nextEntryId) || !object(r.lookup) || !Array.isArray(r.entries) || r.entries.length > 5000)
    return false;
  const ids = new Set();
  return r.entries.every((e, index) => {
    if (!object(e) || !integer(e.id) || ids.has(e.id) || r.lookup[e.id] !== index) return false;
    ids.add(e.id);
    if (
      ![
        "name",
        "country",
        "state",
        "intendedWeightClassKg",
        "birthDate",
        "memberId",
        "team",
        "notes",
        "squatRackInfo",
        "benchRackInfo",
      ].every((k) => text(e[k])) ||
      !["M", "F", "Mx"].includes(e.sex) ||
      !["Bare", "Sleeves", "Wraps", "Single-ply", "Multi-ply", "Unlimited"].includes(e.equipment) ||
      !integer(e.day, 366) ||
      e.day < 1 ||
      !integer(e.platform, 100) ||
      e.platform < 1 ||
      !/^[A-P]$/.test(e.flight) ||
      !integer(e.age, 150) ||
      !integer(e.lot) ||
      !number(e.bodyweightKg, 1000) ||
      typeof e.guest !== "boolean" ||
      typeof e.paid !== "boolean" ||
      !list(e.divisions, (v) => text(v, 300), 1000) ||
      !list(e.events, (v) => ["S", "B", "D", "SB", "SD", "BD", "SBD"].includes(v), 7) ||
      !(e.resolvedAge === undefined || integer(e.resolvedAge, 150))
    )
      return false;
    return (
      ["squatKg", "benchKg", "deadliftKg"].every((k) => list(e[k], (v) => number(v), 5) && e[k].length === 5) &&
      ["squatStatus", "benchStatus", "deadliftStatus"].every(
        (k) => list(e[k], (v) => [-1, 0, 1].includes(v), 5) && e[k].length === 5,
      )
    );
  });
}
module.exports = { isValidMeetState };
