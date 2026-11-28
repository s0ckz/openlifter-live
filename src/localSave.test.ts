import { realBrowserStorage } from "./localSave";

test("full storage still reads existing progress and propagates write failures", async () => {
  window.localStorage.setItem("quota-test-existing", "saved competition");
  const failingWrite = jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("Quota exceeded", "QuotaExceededError");
  });
  try {
    expect(await realBrowserStorage.getItem("quota-test-existing")).toBe("saved competition");
    await expect(realBrowserStorage.setItem("quota-test-existing", "new competition")).rejects.toThrow(
      "Quota exceeded",
    );
    expect(await realBrowserStorage.getItem("quota-test-existing")).toBe("saved competition");
  } finally {
    failingWrite.mockRestore();
    window.localStorage.removeItem("quota-test-existing");
  }
});
