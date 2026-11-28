const { isValidMeetState } = require("./meetShape.js");
function validateState(state) {
  if (!isValidMeetState(state)) throw new Error("Estado de competição inválido ou incompatível.");
  if (!state || typeof state !== "object" || !state.versions || !state.meet || !state.lifting || !state.registration)
    throw new Error("Estado do OpenLifter incompleto.");
  if (
    typeof state.meet.name !== "string" ||
    !Array.isArray(state.meet.platformsOnDays) ||
    !Array.isArray(state.registration.entries) ||
    state.registration.entries.length > 5000
  )
    throw new Error("Formato do campeonato inválido.");
  const ids = new Set();
  const entries = state.registration.entries.map((entry) => {
    if (
      !Number.isSafeInteger(entry.id) ||
      ids.has(entry.id) ||
      typeof entry.name !== "string" ||
      entry.name.length > 300
    )
      throw new Error("Atleta inválido ou ID duplicado.");
    ids.add(entry.id);
    for (const field of ["squatKg", "benchKg", "deadliftKg"])
      if (
        !Array.isArray(entry[field]) ||
        entry[field].length !== 5 ||
        entry[field].some((v) => typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 2000)
      )
        throw new Error("Pedidas inválidas.");
    for (const field of ["squatStatus", "benchStatus", "deadliftStatus"])
      if (
        !Array.isArray(entry[field]) ||
        entry[field].length !== 5 ||
        entry[field].some((v) => ![-1, 0, 1].includes(v))
      )
        throw new Error("Validade de tentativa inválida.");
    if (!Number.isFinite(entry.bodyweightKg) || entry.bodyweightKg < 0 || entry.bodyweightKg > 1000)
      throw new Error("Peso corporal inválido.");
    // Never publish administrative registration data.
    const publicEntry = {};
    for (const key of [
      "id",
      "day",
      "platform",
      "flight",
      "name",
      "sex",
      "age",
      "resolvedAge",
      "country",
      "state",
      "intendedWeightClassKg",
      "equipment",
      "divisions",
      "events",
      "lot",
      "team",
      "guest",
      "bodyweightKg",
      "squatRackInfo",
      "benchRackInfo",
      "squatKg",
      "benchKg",
      "deadliftKg",
      "squatStatus",
      "benchStatus",
      "deadliftStatus",
    ])
      if (entry[key] !== undefined) publicEntry[key] = entry[key];
    return Object.assign({}, publicEntry, { birthDate: "", notes: "", memberId: "", paid: false, instagram: "" });
  });
  const lookup = {};
  entries.forEach((entry, index) => {
    lookup[entry.id] = index;
  });
  const pick = (value, fields) => Object.fromEntries(fields.map((key) => [key, value[key]]));
  return {
    versions: pick(state.versions, ["stateVersion", "releaseVersion"]),
    language: "pt",
    meet: Object.assign(
      {},
      pick(state.meet, [
        "name",
        "country",
        "state",
        "city",
        "federation",
        "date",
        "lengthDays",
        "platformsOnDays",
        "ageCoefficients",
        "divisions",
        "weightClassesKgMen",
        "weightClassesKgWomen",
        "weightClassesKgMx",
        "formula",
        "combineSleevesAndWraps",
        "combineSingleAndMulti",
        "allow4thAttempts",
        "roundTotalsDown",
        "inKg",
        "squatBarAndCollarsWeightKg",
        "benchBarAndCollarsWeightKg",
        "deadliftBarAndCollarsWeightKg",
        "showAlternateUnits",
      ]),
      {
        plates: state.meet.plates.map((plate) => pick(plate, ["weightKg", "pairCount", "color"])),
      },
    ),
    lifting: pick(state.lifting, [
      "day",
      "platform",
      "flight",
      "lift",
      "overrideAttempt",
      "overrideEntryId",
      "columnDivisionWidthPx",
    ]),
    registration: { nextEntryId: state.registration.nextEntryId, entries, lookup },
  };
}

function samePublicState(left, right) {
  try {
    const a = validateState(left),
      b = validateState(right);
    const stable = (value) =>
      Array.isArray(value)
        ? value.map(stable)
        : value && typeof value === "object"
          ? Object.fromEntries(
              Object.keys(value)
                .sort()
                .map((key) => [key, stable(value[key])]),
            )
          : value;
    if (JSON.stringify(stable(a)) === JSON.stringify(stable(b))) return true;
    // Compatibility only for snapshots emitted by the first bridge, which did
    // not carry resolvedAge separately. Never relax comparison of attempts.
    if (!b.registration.entries.every((entry) => entry.resolvedAge === undefined)) return false;
    for (let i = 0; i < a.registration.entries.length; i++) {
      const entry = a.registration.entries[i],
        previous = b.registration.entries[i];
      if (!previous || entry.id !== previous.id) return false;
      if (entry.age === 0 && entry.resolvedAge === previous.age) entry.age = previous.age;
      delete entry.resolvedAge;
    }
    return JSON.stringify(stable(a)) === JSON.stringify(stable(b));
  } catch {
    return false;
  }
}
module.exports = { validateState, samePublicState };
