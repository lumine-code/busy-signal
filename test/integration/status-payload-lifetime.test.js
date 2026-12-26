const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const windowService = require("../helpers/window-service");
describe("Busy signal status payload lifetime", () => {
  let main, hub, consumer, bars, providers, StatusBarView;
  const tiles = (bar) =>
    bar.getRightTiles().filter((tile) => tile.getItem().matches?.("busy-signal"));

  beforeEach(async () => {
    globalThis.attachToDOM(lumine.workspace.getElement());
    await lumine.packages.activatePackage("status-bar");
    StatusBarView = lumine.packages.getActivePackage("status-bar").mainModule.statusBar.constructor;
    main = (await lumine.packages.activatePackage("busy-signal")).mainModule;
    hub = new lumine.packages.serviceHub.constructor();
    consumer = hub.consume("status-bar", "^2.0.0", (bar) => main.consumeStatusBar(bar));
    bars = [];
    providers = [];
  });

  afterEach(async () => {
    consumer.dispose();
    providers.forEach((provider) => provider.dispose());
    await lumine.packages.deactivatePackage("busy-signal");
    for (const bar of bars) bar.destroy();
  });

  function provide(bar) {
    if (!bar) {
      bar = new StatusBarView();
      bars.push(bar);
      globalThis.attachToDOM(bar.element);
    }
    const provider = hub.provide("status-bar", "2.0.0", windowService(bar));
    providers.push(provider);
    return { bar, provider };
  }

  it("keeps the live shared payload when the newest duplicate lease is withdrawn", () => {
    const first = provide(),
      second = provide(first.bar);
    const task = main.provideBusySignal().create();
    task.add("Shared live task");

    second.provider.dispose();

    assert.equal(tiles(first.bar).length, 1);
    assert.ok(main.instance.element.tooltipContent?.textContent.includes("Shared live task"));
    first.provider.dispose();
    assert.equal(tiles(first.bar).length, 0);
    task.dispose();
  });

  it("restores the previous live distinct bar with current messages and history", () => {
    const first = provide(),
      second = provide();
    const task = main.provideBusySignal().create();
    task.add("Completed task");
    task.remove("Completed task");
    task.add("Still busy");
    assert.equal(tiles(first.bar).length, 0);
    assert.equal(tiles(second.bar).length, 1);

    second.provider.dispose();

    assert.equal(tiles(first.bar).length, 1);
    assert.ok(main.instance.element.tooltipContent?.textContent.includes("Completed task"));
    assert.ok(main.instance.element.tooltipContent?.textContent.includes("Still busy"));
    task.dispose();
  });

  it("keeps a replacement activation alive when an old shared lease ends", async () => {
    const first = provide(),
      second = provide(first.bar);
    await lumine.packages.deactivatePackage("busy-signal");
    main = (await lumine.packages.activatePackage("busy-signal")).mainModule;
    const current = provide(first.bar);

    second.provider.dispose();
    first.provider.dispose();

    assert.equal(tiles(current.bar).length, 1);
    assert.equal(main.instance.element.isConnected, true);
  });

  it("serializes replacement consumption during tile allocation before moving the singleton", (t) => {
    const olderBar = new StatusBarView(),
      newerBar = new StatusBarView();
    bars.push(olderBar, newerBar);
    globalThis.attachToDOM(olderBar.element);
    globalThis.attachToDOM(newerBar.element);
    const add = olderBar.addRightTile.bind(olderBar);
    t.mock.method(olderBar, "addRightTile", (options) => {
      const tile = add(options);
      provide(newerBar);
      return tile;
    });

    provide(olderBar);

    assert.equal(tiles(olderBar).length, 0);
    assert.equal(tiles(newerBar).length, 1);
    assert.equal(main.instance.element.isConnected, true);
    assert.equal(main.instance.element.parentElement, newerBar.rightPanel);
  });

  it("retires a tile returned after package deactivation during allocation", (t) => {
    const bar = new StatusBarView();
    bars.push(bar);
    globalThis.attachToDOM(bar.element);
    const add = bar.addRightTile.bind(bar);
    t.mock.method(bar, "addRightTile", (options) => {
      const tile = add(options);
      main.deactivate();
      return tile;
    });

    provide(bar);

    assert.equal(tiles(bar).length, 0);
    assert.equal(main.instance.element.isConnected, false);
    assert.equal(main.instance.element.tooltip, null);
  });

  it("keeps the singleton on the exact latest surviving A-B-A connection", () => {
    const first = provide(),
      middle = provide(),
      newest = provide(first.bar);
    assert.equal(tiles(first.bar).length, 1);
    assert.equal(tiles(middle.bar).length, 0);
    assert.equal(first.bar.element.contains(main.instance.element), true);

    newest.provider.dispose();
    assert.equal(tiles(first.bar).length, 0);
    assert.equal(tiles(middle.bar).length, 1);
    assert.equal(middle.bar.element.contains(main.instance.element), true);

    middle.provider.dispose();
    assert.equal(tiles(first.bar).length, 1);
    assert.equal(first.bar.element.contains(main.instance.element), true);
  });
});
