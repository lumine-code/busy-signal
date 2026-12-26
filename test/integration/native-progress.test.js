const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("Busy signal native progress", () => {
  let main, reporter;

  beforeEach(async (t) => {
    await lumine.packages.deactivatePackage("busy-signal");
    reporter = {
      update: t.mock.fn(async () => {}),
      dispose: t.mock.fn(async () => {}),
    };
    t.mock.method(lumine.application, "createTaskProgress", () => reporter);
    main = (await lumine.packages.activatePackage("busy-signal")).mainModule;
  });

  afterEach(async () => {
    await lumine.packages.deactivatePackage("busy-signal");
  });

  it("tracks active messages from independent service providers and clears the last one", () => {
    const first = main.provideBusySignal().create();
    const second = main.provideBusySignal().create();
    first.add("Building");
    second.add("Scanning");
    first.changeTitle("Finishing", "Building");
    first.dispose();
    second.clear();
    second.dispose();

    assert.deepEqual(
      reporter.update.mock.calls.map((call) => call.arguments),
      [[{ count: 1 }], [{ count: 2 }], [{ count: 2 }], [{ count: 1 }], [{ count: 0 }]],
    );
  });

  it("retires the native reporter with the package and ignores old providers", async () => {
    const task = main.provideBusySignal().create();
    task.add("Building");
    await lumine.packages.deactivatePackage("busy-signal");
    assert.equal(reporter.dispose.mock.callCount(), 1);
    task.add("Stale work");
    assert.equal(reporter.update.mock.callCount(), 1);
  });
});
