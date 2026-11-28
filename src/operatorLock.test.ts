import { startExclusiveOperator } from "./operatorLock";

afterEach(() => {
  jest.restoreAllMocks();
});

test("invalid operator capability never opens or persists a competition", async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false });
  const render = jest.fn(),
    error = jest.fn();
  await startExclusiveOperator(render, error);
  expect(render).not.toHaveBeenCalled();
  expect(error).toHaveBeenCalled();
});

test("a second local operator is rejected before its store is created", async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true });
  Object.defineProperty(navigator, "locks", {
    configurable: true,
    value: { request: jest.fn(async (_name, _options, callback) => callback(null)) },
  });
  const render = jest.fn(),
    error = jest.fn();
  await startExclusiveOperator(render, error);
  expect(render).not.toHaveBeenCalled();
  expect(error).toHaveBeenCalledWith(expect.stringContaining("aba de operador"));
});
