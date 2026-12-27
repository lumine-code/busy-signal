const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("read-only busy indicator", () => {
  let main, provider, element;
  beforeEach(async () => {
    globalThis.attachToDOM(lumine.workspace.getElement());
    main = (await lumine.packages.activatePackage("busy-signal")).mainModule;
    element = main.instance.element;
    lumine.workspace.getElement().appendChild(element);
    provider = main.provideBusySignal().create();
  });
  afterEach(async () => {
    provider.dispose();
    await lumine.packages.deactivatePackage("busy-signal");
  });
  it("reports active work without exposing provider callbacks", (t) => {
    const action = t.mock.fn();
    provider.add("Indexing", { onDidClick: action });
    assert.equal(element.classList.contains("is-read-only"), true);
    assert.ok(element.tooltipContent.textContent.includes("Indexing"));
    assert.equal(element.titles[0].options, undefined);
    assert.equal(element.titles[0].provider, undefined);
    element.click();
    element.dispatchEvent(new MouseEvent("auxclick", { button: 1 }));
    element.tooltipContent.lastElementChild.click();
    assert.equal(action.mock.callCount(), 0);
    assert.deepEqual(lumine.contextMenu.templateForElement(element), []);
  });
  it("keeps completed history informational", () => {
    provider.add("Finished");
    provider.remove("Finished");
    assert.equal(element.classList.contains("is-read-only"), true);
    assert.ok(element.tooltipContent.textContent.includes("Finished"));
    assert.deepEqual(lumine.contextMenu.templateForElement(element), []);
  });
});
