import React from "react";
import ReactDOM from "react-dom";
import { act } from "react-dom/test-utils";
import { Provider } from "react-redux";
import { createStore } from "redux";
import rootReducer from "../../reducers/rootReducer";
import { overwriteStore } from "../../actions/globalActions";
import { IntlProvider } from "react-intl";
import translations from "../../translations";
import LiftingTable from "./LiftingTable";
jest.mock("../../liveSync", () => ({ isLiveViewer: true }));

test("spectator pending weights update from 100 to 105 without editable drafts or remount", () => {
  const state = require("../../../sync/fixture.cjs")();
  state.registration.entries[0].squatStatus = [0, 0, 0, 0, 0];
  const store = createStore(rootReducer);
  store.dispatch(overwriteStore(state));
  const container = document.createElement("div");
  document.body.appendChild(container);
  const render = () =>
    ReactDOM.render(
      <Provider store={store}>
        <IntlProvider locale="pt" messages={translations.pt}>
          <LiftingTable attemptOneIndexed={1} orderedEntries={state.registration.entries} currentEntryId={1} />
        </IntlProvider>
      </Provider>,
      container,
    );
  act(() => {
    render();
  });
  expect(Array.from(container.querySelectorAll("td")).some((cell) => cell.textContent === "100")).toBe(true);
  state.registration.entries = [{ ...state.registration.entries[0], squatKg: [105, 110, 120, 0, 0] }];
  act(() => {
    store.dispatch(overwriteStore(state));
    render();
  });
  expect(Array.from(container.querySelectorAll("td")).some((cell) => cell.textContent === "105")).toBe(true);
  expect(container.querySelectorAll("input")).toHaveLength(0);
  act(() => {
    ReactDOM.unmountComponentAtNode(container);
  });
  container.remove();
});
