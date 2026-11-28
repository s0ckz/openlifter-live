import { createStore, applyMiddleware } from "redux";
import rootReducer from "./reducers/rootReducer";
import { newDefaultEntry } from "./logic/entry";
import { overwriteStore } from "./actions/globalActions";
import { readOnlyMiddleware } from "./liveSync";

test("saved meet import preserves registration, attempts and success/failure in operator state", () => {
  const store = createStore(rootReducer);
  const initial = store.getState();
  const entry = {
    ...newDefaultEntry(5000),
    name: "Atleta de teste",
    bodyweightKg: 62.5,
    squatKg: [100, 110, 115, 0, 0],
    squatStatus: [1, -1, 1, 0, 0] as (1 | 0 | -1)[],
    benchKg: [50, 55, 0, 0, 0],
    benchStatus: [1, 0, 0, 0, 0] as (1 | 0 | -1)[],
  };
  const saved = {
    ...initial,
    meet: { ...initial.meet, name: "Competição importada" },
    registration: { entries: [entry], lookup: { 5000: 0 }, nextEntryId: 5001 },
  };
  store.dispatch(overwriteStore(JSON.parse(JSON.stringify(saved))));
  expect(store.getState().registration.entries[0]).toEqual(entry);
  expect(store.getState().meet.name).toBe("Competição importada");
});

test("spectator cannot mutate weights or register competitors through Redux actions", () => {
  const store = createStore(rootReducer, applyMiddleware(readOnlyMiddleware));
  const initial = store.getState();
  store.dispatch({ type: "NEW_REGISTRATION", overwriteDefaults: { name: "No permission" } });
  expect(store.getState()).toBe(initial);
  store.dispatch({ type: "OVERWRITE_STORE", store: initial });
  expect(store.getState()).toBe(initial);
  store.dispatch({ type: "CHANGE_LANGUAGE", language: "pt" });
  expect(store.getState().language).toBe("pt");
});
