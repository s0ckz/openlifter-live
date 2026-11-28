module.exports = function fixture() {
  return {
    versions: { stateVersion: '0', releaseVersion: '1.4' }, language: 'pt',
    meet: { name: 'Teste sintético', country: '', state: '', city: '', federation: '', date: '2026-11-28', lengthDays: 1, platformsOnDays: [1], divisions: ['Open'], weightClassesKgMen: [74], weightClassesKgWomen: [63], weightClassesKgMx: [], formula: 'Total', ageCoefficients: 'None', combineSleevesAndWraps: false, combineSingleAndMulti: false, allow4thAttempts: false, roundTotalsDown: false, inKg: true, showAlternateUnits: false, squatBarAndCollarsWeightKg: 25, benchBarAndCollarsWeightKg: 25, deadliftBarAndCollarsWeightKg: 25, plates: [] },
    lifting: { day: 1, platform: 1, flight: 'A', lift: 'S', overrideAttempt: null, overrideEntryId: null, columnDivisionWidthPx: 90 },
    registration: { nextEntryId: 2, lookup: { 1: 0 }, entries: [{ id: 1, day: 1, platform: 1, flight: 'A', name: 'Atleta de Teste', sex: 'F', age: 30, birthDate: '1996-01-01', country: '', state: '', intendedWeightClassKg: '63', equipment: 'Sleeves', divisions: ['Open'], events: ['SBD'], lot: 1, memberId: 'privado', paid: true, team: '', guest: false, notes: 'privado', instagram: 'privado', bodyweightKg: 62.5, squatRackInfo: '', benchRackInfo: '', squatKg: [100,110,120,0,0], benchKg: [50,0,0,0,0], deadliftKg: [120,0,0,0,0], squatStatus: [1,-1,0,0,0], benchStatus: [0,0,0,0,0], deadliftStatus: [0,0,0,0,0] }] },
  };
};
