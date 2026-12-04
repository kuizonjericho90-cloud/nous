import test from "node:test";
import assert from "node:assert/strict";
import { AlertStateModel, EVENTS } from "../src/client/AlertStateModel.js";
import { IncidentWidget } from "../src/client/IncidentWidget.js";

/**
 * Builds a lightweight mock DOM node so IncidentWidget can be tested in Node.js
 * without spinning up a headless browser.
 * @param {string} [tagName="div"] Simulated HTML tag name.
 * @returns {Object} Minimal mock DOM element recording attributes, children, and listeners.
 */
function createMockElement(tagName = "div") {
  return {
    tagName: tagName.toUpperCase(),
    textContent: "",
    attributes: {},
    children: [],
    listeners: {},
    removed: false,
    setAttribute(key, value) {
      this.attributes[key] = String(value);
    },
    getAttribute(key) {
      return this.attributes[key] ?? null;
    },
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    addEventListener(type, fn, options) {
      this.listeners[type] = { fn, options };
    },
    remove() {
      this.removed = true;
    },
  };
}

/**
 * Provides a minimal mock document factory for IncidentWidget DOM creation calls.
 * @returns {{ createElement: Function }} Mock document object.
 */
function createMockDocument() {
  return {
    createElement: (tag) => createMockElement(tag),
  };
}

// Verifies CustomEvent payloads, preventDefault() spy, ARIA/XSS safety, and destroy() cleanup
test("Client Synthetic Events, Spy & Lifecycle Suite", async (t) => {
  // Purpose: Confirm AlertStateModel dispatches bubbling synthetic events with complete detail payloads
  await t.test("dispatches alert:triggered and alert:resolved with structured detail", () => {
    const model = new AlertStateModel();
    let triggeredEvent = null;
    let resolvedEvent = null;

    model.addEventListener(EVENTS.ALERT_TRIGGERED, (e) => {
      triggeredEvent = e;
    });
    model.addEventListener(EVENTS.ALERT_RESOLVED, (e) => {
      resolvedEvent = e;
    });

    model.triggerAlert("INC-101", "critical", "Substation overheat");
    model.resolveAlert("INC-101");

    assert.equal(triggeredEvent.bubbles, true);
    assert.equal(triggeredEvent.detail.incidentId, "INC-101");
    assert.equal(triggeredEvent.detail.severity, "critical");
    assert.equal(typeof triggeredEvent.detail.timestamp, "number");
    assert.equal(resolvedEvent.detail.incidentId, "INC-101");
  });

  // Purpose: Verify XSS textContent isolation, WCAG ARIA role switching, { once: true }, and preventDefault() spy
  await t.test("invokes preventDefault spy, uses once:true, and enforces ARIA & XSS safety", () => {
    const model = new AlertStateModel();
    const container = createMockElement("section");
    const status = createMockElement("div");
    const widget = new IncidentWidget(model, container, status, createMockDocument());

    const xssPayload = "<script>alert('xss')</script>";
    model.triggerAlert("INC-202", "critical", xssPayload);

    const row = container.children[0];
    const messageNode = row.children[1];
    const dismissBtn = row.children[2];

    assert.equal(messageNode.textContent, xssPayload);
    assert.equal(status.getAttribute("role"), "alert");
    assert.deepEqual(dismissBtn.listeners.click.options, { once: true });

    let defaultPrevented = false;
    const spyEvent = {
      preventDefault() {
        defaultPrevented = true;
      },
    };

    dismissBtn.listeners.click.fn(spyEvent);

    assert.equal(defaultPrevented, true);
    assert.equal(row.removed, true);
    assert.equal(status.getAttribute("role"), "status");
  });

  // Purpose: Confirm destroy() removes cached listeners so subsequent alerts do not invoke the widget
  await t.test("destroy() detaches cached listeners so future alerts do not fire handler", () => {
    const model = new AlertStateModel();
    const container = createMockElement("section");
    const status = createMockElement("div");
    const widget = new IncidentWidget(model, container, status, createMockDocument());

    model.triggerAlert("INC-301", "normal", "Voltage dip");
    assert.equal(widget.renderedCount, 1);

    widget.destroy();
    assert.equal(container.removed, true);

    model.triggerAlert("INC-302", "critical", "Transformer fault");
    assert.equal(widget.renderedCount, 1);
  });
});
