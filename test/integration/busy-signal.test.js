const { describe, it, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const windowService = require("../helpers/window-service");
describe("busy-signal services", () => {
  it("provides exactly one service, named after the package", () => {
    const { providedServices } = require("../../package.json");
    assert.deepEqual(Object.keys(providedServices), ["busy-signal"]);
    assert.equal(providedServices["busy-signal"].versions["1.0.0"], "provideBusySignal");
  });

  it("no longer provides the split or atom-ide names", () => {
    const { providedServices } = require("../../package.json");
    // One package, one service. The registry-level names, the background
    // service, the reporter facade, and the atom-ide branding are all gone.
    for (const gone of [
      "busy-signal.registry",
      "busy-signal.background-registry",
      "busy-signal.reporter",
      "background-signal",
      "atom-ide-busy-signal",
    ]) {
      assert.equal(providedServices[gone], undefined);
    }
  });
});

describe("busy-signal", () => {
  let tick;
  beforeEach((t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    tick = (ms) => t.mock.timers.tick(ms);
  });
  let workspaceElement, container, mainModule, element, statusBarDisposable;

  function attachStatusBar(target = container) {
    return mainModule.consumeStatusBar(
      windowService({
        addRightTile({ item }) {
          target.appendChild(item);
          return { destroy: () => item.remove() };
        },
      }),
    );
  }

  beforeEach(async () => {
    workspaceElement = lumine.views.getView(lumine.workspace);
    globalThis.attachToDOM(workspaceElement);

    const pack = await lumine.packages.activatePackage("busy-signal");
    mainModule = pack.mainModule;

    container = document.createElement("div");
    workspaceElement.appendChild(container);
    statusBarDisposable = attachStatusBar();
    element = mainModule.instance.element;

    // Settle the initial minimum-display timer so the dot starts idle.
    tick(2000);
  });

  describe("activation", () => {
    it("activates and attaches the signal element to the status bar", () => {
      assert.equal(lumine.packages.isPackageActive("busy-signal"), true);
      assert.equal(container.contains(element), true);
      assert.equal(element.tagName.toLowerCase(), "busy-signal");
      // The element is the tile item itself, not wrapped. It carries no
      // status-bar class of its own: the bar stamps `.status-bar-item` on
      // whatever it is handed, and the stub above stands in for the bar.
      assert.equal(element.parentElement, container);
      assert.equal(element.classList.contains("busy-signal"), true);
      assert.equal(element.classList.contains("inline-block"), false);
      assert.equal(element.classList.contains("idle"), true);
      assert.equal(element.tooltipContent.textContent, "Idle");
    });

    it("pulses for the duration of a job and stops when the dot returns to idle", () => {
      const style = () => getComputedStyle(element, "::before");
      const idle = style().backgroundColor;
      const provider = mainModule.provideBusySignal().create();
      provider.add("Indexing");
      const busy = style().backgroundColor;
      assert.notEqual(busy, idle);
      if (
        matchMedia("(prefers-reduced-motion: reduce)").matches ||
        element.closest(".disable-animations")
      ) {
        assert.equal(style().animationName, "none");
      } else {
        assert.equal(style().animationName, "busy-signal-bounce");
        assert.equal(style().animationIterationCount, "infinite");
        assert.equal(style().animationDuration, "1.6s");
        const pulse = element
          .getAnimations({ subtree: true })
          .find((a) => a.animationName === "busy-signal-bounce");
        assert.ok(pulse);
        pulse.pause();
        for (const [ms, scale] of [
          [0, 1],
          [800, 0.6],
          [1600, 1],
        ]) {
          // Sample within a step, away from the keyframe boundary.
          pulse.currentTime = ms + 16;
          assert.ok(Math.abs(new DOMMatrix(style().transform).a - scale) < 0.01);
        }
        pulse.play();
      }
      tick(2000);
      assert.equal(style().backgroundColor, busy);
      provider.remove("Indexing");
      assert.equal(style().animationName, "none");
      assert.equal(style().backgroundColor, idle);
    });

    it("removes the status-bar tile on deactivation", async () => {
      await lumine.packages.deactivatePackage("busy-signal");
      assert.equal(container.contains(element), false);
    });

    it("removes the status-bar tile when the service edge disappears", () => {
      statusBarDisposable.dispose();
      assert.equal(container.contains(element), false);
    });

    it("keeps active work and replaces tooltip ownership when the status bar reconnects", (t) => {
      const provider = mainModule.provideBusySignal().create();
      provider.add("Building project");
      tick(1200);
      const previousTooltip = element.tooltip;
      const disposeTooltip = t.mock.method(previousTooltip, "dispose");

      statusBarDisposable.dispose();
      assert.equal(disposeTooltip.mock.callCount(), 1);
      assert.equal(element.tooltip, null);
      statusBarDisposable = attachStatusBar();

      assert.notEqual(element.tooltip, previousTooltip);
      assert.equal(element.classList.contains("busy"), true);
      assert.ok(element.tooltipContent.textContent.includes("Current:"));
      assert.ok(element.tooltipContent.textContent.includes("Building project"));
    });

    it("replays history and current messages changed while the tile was detached", () => {
      const provider = mainModule.provideBusySignal().create();
      provider.add("Finished while offline");
      statusBarDisposable.dispose();
      provider.remove("Finished while offline");
      provider.add("Started while offline");

      statusBarDisposable = attachStatusBar();

      assert.equal(element.classList.contains("busy"), true);
      assert.ok(element.tooltipContent.textContent.includes("History:"));
      assert.ok(element.tooltipContent.textContent.includes("Finished while offline"));
      assert.ok(element.tooltipContent.textContent.includes("Current:"));
      assert.ok(element.tooltipContent.textContent.includes("Started while offline"));
    });

    it("does not let a replaced service edge remove the new tile", () => {
      const replacement = document.createElement("div");
      workspaceElement.appendChild(replacement);
      const nextEdge = attachStatusBar(replacement);
      try {
        statusBarDisposable.dispose();
        assert.equal(replacement.contains(element), true);
      } finally {
        nextEdge.dispose();
        replacement.remove();
      }
    });

    it("releases connection resources when its DOM node is moved directly", (t) => {
      const provider = mainModule.provideBusySignal().create();
      provider.add("Still running");
      const previousTooltip = element.tooltip;
      const disposeTooltip = t.mock.method(previousTooltip, "dispose");
      const otherContainer = document.createElement("div");
      workspaceElement.appendChild(otherContainer);
      try {
        otherContainer.appendChild(element);
        assert.equal(disposeTooltip.mock.callCount(), 1);
        assert.notEqual(element.tooltip, previousTooltip);
        assert.ok(element.tooltipContent.textContent.includes("Still running"));
        container.appendChild(element);
        assert.ok(element.tooltipContent.textContent.includes("Still running"));
      } finally {
        otherContainer.remove();
      }
    });

    it("cancels the minimum-display timer when the tile disconnects", (t) => {
      const provider = mainModule.provideBusySignal().create();
      provider.add("Quick task");
      provider.remove("Quick task");
      assert.notEqual(element.deactivateTimer, null);
      const updateBusy = t.mock.method(element, "setBusy");

      statusBarDisposable.dispose();

      assert.equal(element.deactivateTimer, null);
      tick(2000);
      assert.equal(updateBusy.mock.callCount(), 0);
    });

    it("does not recreate a timer as provider cleanup deactivates the package", async (t) => {
      const provider = mainModule.provideBusySignal().create();
      provider.add("Canceled by deactivation");
      const updateBusy = t.mock.method(element, "setBusy");

      await lumine.packages.deactivatePackage("busy-signal");

      assert.equal(element.deactivateTimer, null);
      updateBusy.mock.resetCalls();
      tick(2000);
      assert.equal(updateBusy.mock.callCount(), 0);
    });
  });

  describe("busy-signal service", () => {
    let registry;

    beforeEach(() => {
      registry = mainModule.provideBusySignal();
    });

    it("mints providers off the registry", () => {
      assert.equal(typeof registry.create, "function");
      // The long-running half moved to the package that owned the data.
      assert.equal(registry.createBackground, undefined);
      assert.equal(mainModule.instance.registry.providers.size, 0);
      const provider = registry.create();
      assert.equal(mainModule.instance.registry.providers.has(provider), true);
    });

    it("reflects added and removed busy states in the status bar", () => {
      const provider = registry.create();

      provider.add("Building project");
      assert.equal(element.classList.contains("busy"), true);
      assert.equal(element.classList.contains("idle"), false);
      assert.ok(element.tooltipContent.textContent.includes("Building project"));

      provider.remove("Building project");
      tick(2000);
      assert.equal(element.classList.contains("idle"), true);
      assert.equal(element.classList.contains("busy"), false);
      assert.ok(element.tooltipContent.textContent.includes("History:"));
      assert.ok(element.tooltipContent.textContent.includes("Building project"));
    });

    it("keeps the busy dot visible for at least one second", () => {
      const provider = registry.create();
      provider.add("Quick task");
      provider.remove("Quick task");

      // Removed immediately, but the dot must stay busy for a minimum duration.
      assert.equal(element.classList.contains("busy"), true);
      tick(500);
      assert.equal(element.classList.contains("busy"), true);
      tick(2000);
      assert.equal(element.classList.contains("idle"), true);
    });

    it("ends the minimum busy display at its one-second deadline", () => {
      const provider = registry.create();
      provider.add("Quick task");
      provider.remove("Quick task");

      tick(999);
      assert.equal(element.classList.contains("busy"), true);
      tick(1);

      assert.equal(element.classList.contains("idle"), true);
      assert.equal(element.classList.contains("busy"), false);
      assert.equal(element.deactivateTimer, null);
    });

    it("clears all messages of a provider", () => {
      const provider = registry.create();
      provider.add("Task one");
      provider.add("Task two");
      assert.ok(element.tooltipContent.textContent.includes("Task one"));
      assert.ok(element.tooltipContent.textContent.includes("Task two"));

      provider.clear();
      tick(2000);
      assert.equal(element.classList.contains("idle"), true);
      assert.ok(element.tooltipContent.textContent.includes("History:"));
      assert.ok(element.tooltipContent.textContent.includes("Task one"));
      assert.ok(element.tooltipContent.textContent.includes("Task two"));
      assert.ok(!element.tooltipContent.textContent.includes("Current:"));
    });

    it("removes all messages when a provider is disposed", () => {
      const provider = registry.create();
      provider.add("Doomed task");
      provider.dispose();
      tick(2000);
      assert.equal(element.classList.contains("idle"), true);
      assert.ok(element.tooltipContent.textContent.includes("History:"));
      assert.ok(element.tooltipContent.textContent.includes("Doomed task"));
      assert.ok(!element.tooltipContent.textContent.includes("Current:"));
      assert.equal(mainModule.instance.registry.providers.has(provider), false);
    });

    it("preserves completed history and another provider's active work during cleanup", () => {
      const first = registry.create(),
        second = registry.create();
      first.add("Completed earlier");
      first.remove("Completed earlier");
      first.add("Clear at cleanup");
      second.add("Still active");
      first.clear();
      assert.ok(element.tooltipContent.textContent.includes("Completed earlier"));
      assert.ok(element.tooltipContent.textContent.includes("Clear at cleanup"));
      assert.ok(element.tooltipContent.textContent.includes("Current:"));
      assert.ok(element.tooltipContent.textContent.includes("Still active"));
      assert.deepEqual(
        mainModule.instance.registry.getTilesActive().map((entry) => entry.title),
        ["Still active"],
      );
      first.add("Dispose at cleanup");
      first.dispose();
      assert.ok(element.tooltipContent.textContent.includes("Completed earlier"));
      assert.ok(element.tooltipContent.textContent.includes("Clear at cleanup"));
      assert.ok(element.tooltipContent.textContent.includes("Dispose at cleanup"));
      assert.ok(element.tooltipContent.textContent.includes("Still active"));
      second.dispose();
    });
  });
});
