import { scoresheetMetrics } from "./scoresheet";

const entry = () => require("../../sync/fixture.cjs")().registration.entries[0];
test("matches the Scoresheet coefficient rounding and partial valid total", () => {
  const athlete = {
    ...entry(),
    sex: "F",
    equipment: "Sleeves",
    events: ["SBD"],
    bodyweightKg: 49.9,
    squatKg: [125, 132.5, 137.5, 999, 0],
    squatStatus: [1, 1, 1, 1, 0],
    benchKg: [72.5, 75, 78.5, 0, 0],
    benchStatus: [1, 1, -1, 0, 0],
    deadliftKg: [130, 140, 148.5, 0, 0],
    deadliftStatus: [1, 1, -1, 0, 0],
  };
  const result = scoresheetMetrics(athlete);
  expect(result.best).toEqual([137.5, 75, 140]);
  expect(result.total).toBe(352.5);
  expect(result.coefficient).toBe(0.261875);
  expect(result.points).toBeCloseTo(92.3109375, 8);
  athlete.deadliftStatus = [0, 0, 0, 0, 0];
  expect(scoresheetMetrics(athlete).total).toBe(212.5);
  athlete.benchStatus = [-1, -1, -1, 0, 0];
  expect(scoresheetMetrics(athlete).total).toBe("DSQ");
  expect(scoresheetMetrics(athlete).points).toBeNull();
});
test("bench-only points use bench coefficient, and blank weights do not invent results", () => {
  const athlete = {
    ...entry(),
    sex: "F",
    equipment: "Sleeves",
    events: ["B"],
    bodyweightKg: 56.8,
    benchKg: [55, 60, 65, 0, 0],
    benchStatus: [1, 1, 1, 0, 0],
  };
  const result = scoresheetMetrics(athlete);
  expect(result.total).toBe(65);
  expect(result.coefficient).toBe(0.891577);
  expect(result.points).toBeCloseTo(57.952505, 8);
  athlete.bodyweightKg = 0;
  expect(scoresheetMetrics(athlete).coefficient).toBeNull();
  expect(scoresheetMetrics(athlete).points).toBeNull();
});
