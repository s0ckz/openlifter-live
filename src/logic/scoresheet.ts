import { Entry } from "../types/dataTypes";
import { getBest3SquatKg, getBest3BenchKg, getBest3DeadliftKg } from "./entry";

// Same eight GL parameter rows and six-decimal coefficient rounding as Scoresheet.
const parameters = {
  "M-CL-PL": [1199.72839, 1025.18162, 0.00921],
  "M-CL-BP": [320.98041, 281.40258, 0.01008],
  "M-EQ-PL": [1236.25115, 1449.21864, 0.01644],
  "M-EQ-BP": [381.22073, 733.79378, 0.02398],
  "F-CL-PL": [610.32796, 1045.59282, 0.03048],
  "F-CL-BP": [142.40398, 442.52671, 0.04724],
  "F-EQ-PL": [758.63878, 949.31382, 0.02435],
  "F-EQ-BP": [221.82209, 357.00377, 0.02937],
};
export function scoresheetDivision(entry: Entry) {
  const equipment = ["Bare", "Sleeves", "Wraps"].includes(entry.equipment) ? "CL" : "EQ";
  return `${entry.sex}-${equipment}-${entry.events.includes("SBD") ? "PL" : entry.events.includes("B") ? "BP" : ""}`;
}
export function scoresheetMetrics(entry: Entry, division = scoresheetDivision(entry)) {
  const fields = ["squatKg", "benchKg", "deadliftKg"] as const;
  const statuses = ["squatStatus", "benchStatus", "deadliftStatus"] as const;
  const bestValues = [getBest3SquatKg(entry), getBest3BenchKg(entry), getBest3DeadliftKg(entry)];
  const best = bestValues.map((value, i) => (entry[fields[i]].slice(0, 3).some((kg) => kg > 0) ? value : null));
  // Scoresheet displays the accumulated valid total while the meet is in progress.
  const disqualified = statuses.some((field) => entry[field].slice(0, 3).every((status) => status === -1));
  const total = best.every((value) => value === null)
    ? null
    : disqualified
      ? "DSQ"
      : division.endsWith("BP")
        ? bestValues[1]
        : bestValues.reduce((a, b) => a + b, 0);
  const params = parameters[division as keyof typeof parameters];
  const coefficient =
    entry.bodyweightKg > 0 && params
      ? Math.round((100 / (params[0] - params[1] * Math.exp(-params[2] * entry.bodyweightKg))) * 1e6) / 1e6
      : null;
  return {
    best,
    total,
    coefficient,
    points: typeof total === "number" && coefficient !== null ? coefficient * total : null,
  };
}
