const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("Busy signal registry retirement", () => {
  let main, service, registry;
  beforeEach(async () => {
    main = (await lumine.packages.activatePackage("busy-signal")).mainModule;
    service = main.provideBusySignal();
    registry = main.instance.registry;
  });

  it("keeps history descriptive without retaining completed tasks or provider callbacks", (t) => {
    let now = 100;
    t.mock.method(Date, "now", () => now);
    const task = service.create();
    task.add("Compile", { onDidClick() {} });
    now += 350;
    task.remove("Compile");
    task.add("Scan", { onDidClick() {} });
    now += 1200;
    task.dispose();
    assert.deepEqual(registry.getTilesOld(), [
      { title: "Compile", duration: "350ms" },
      { title: "Scan", duration: "1.2s" },
    ]);
    for (const entry of registry.statusHistory) {
      assert.equal(Object.hasOwn(entry, "provider"), false);
      assert.equal(Object.hasOwn(entry, "options"), false);
    }
    registry.getTilesOld()[0].title = "Mutated";
    assert.equal(registry.getTilesOld()[0].title, "Compile");
  });

  it("retires every provider and the registry even when the first disposal fails", (t) => {
    const first = service.create();
    const second = service.create();
    first.add("First");
    second.add("Second");
    const failure = new Error("Cannot finish provider cleanup");
    const dispose = first.dispose.bind(first);
    t.mock.method(first, "dispose", () => {
      dispose();
      throw failure;
    });
    assert.throws(
      () => registry.dispose(),
      (error) => error === failure,
    );
    assert.equal(first.disposed, true);
    assert.equal(second.disposed, true);
    assert.equal(registry.providers.size, 0);
    assert.equal(registry.subscriptions.disposed, true);
    assert.deepEqual(registry.getTilesActive(), []);
    assert.deepEqual(registry.getTilesOld(), []);
    assert.doesNotThrow(() => registry.dispose());
  });

  it("does not register late work through a service from a retired activation", async () => {
    await lumine.packages.deactivatePackage("busy-signal");
    const current = await lumine.packages.activatePackage("busy-signal");
    const late = service.create();
    late.add("Late old task");

    assert.equal(registry.providers.size, 0);
    assert.deepEqual(registry.getTilesActive(), []);
    assert.equal(current.mainModule.instance.registry.providers.size, 0);
    late.dispose();
  });

  it("notifies disposal once even when a disposer reenters the same provider", () => {
    const provider = service.create();
    provider.add("Completed at disposal");
    let calls = 0;
    provider.onDidDispose(() => {
      calls++;
      if (calls === 1) provider.dispose();
    });

    provider.dispose();
    provider.dispose();

    assert.equal(calls, 1);
    assert.equal(registry.providers.size, 0);
    assert.deepEqual(
      registry.getTilesOld().map((entry) => entry.title),
      ["Completed at disposal"],
    );
  });

  it("does not resurrect a disposed provider's work from its disposal callback", () => {
    const provider = service.create();
    provider.add("Completed before callback");
    provider.onDidDispose(() => {
      provider.add("Orphan task");
      provider.changeTitle("Changed orphan", "Orphan task");
      provider.clear();
    });

    provider.dispose();

    assert.equal(registry.providers.size, 0);
    assert.deepEqual(registry.getTilesActive(), []);
    assert.deepEqual(
      registry.getTilesOld().map((entry) => entry.title),
      ["Completed before callback"],
    );
  });
});
