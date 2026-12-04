import { EVENTS } from "./AlertStateModel.js";

/**
 * Decoupled, XSS-safe, and WCAG 2.2-accessible UI widget that listens to AlertStateModel
 * events and enforces leak-free listener cleanup during teardown.
 */
export class IncidentWidget {
  /**
   * Wires model event subscriptions using cached bound references so removeEventListener()
   * can match exact memory identities during destroy().
   * @param {AlertStateModel} model Domain state model instance.
   * @param {HTMLElement} containerEl Target container where incident rows render.
   * @param {HTMLElement} statusEl ARIA live region element for screen-reader announcements.
   * @param {Document} [doc=globalThis.document] Document factory (injectable for Node.js unit tests).
   */
  constructor(model, containerEl, statusEl, doc = globalThis.document) {
    this.model = model;
    this.containerEl = containerEl;
    this.statusEl = statusEl;
    this.doc = doc;
    this.renderedCount = 0;
    this._cards = new Map();

    // Cache bound references to prevent "lapsed listener" memory leaks on teardown
    this._onAlert = this.renderAlert.bind(this);
    this._onResolved = this.handleResolved.bind(this);

    this.model.addEventListener(EVENTS.ALERT_TRIGGERED, this._onAlert);
    this.model.addEventListener(EVENTS.ALERT_RESOLVED, this._onResolved);
  }

  /**
   * Renders an incident row using createElement() and textContent to prevent XSS injection,
   * and attaches a single-use dismiss button.
   * @param {CustomEvent} customEvent Synthetic "alert:triggered" event with detail payload.
   */
  renderAlert(customEvent) {
    if (!this.containerEl || !this.doc) return;
    const { incidentId, severity, message } = customEvent.detail;
    this.renderedCount += 1;

    const row = this.doc.createElement("article");
    row.setAttribute("data-incident-id", incidentId);
    row.setAttribute("data-severity", severity);

    // Assign all dynamic text via textContent (never innerHTML) to neutralize script injection
    const title = this.doc.createElement("strong");
    title.textContent = `[${severity.toUpperCase()}] ${incidentId}: `;

    const body = this.doc.createElement("span");
    body.textContent = message;

    // Semantic <button> ensures WCAG 2.1.1 Enter/Space keyboard operability
    const dismissBtn = this.doc.createElement("button");
    dismissBtn.setAttribute("type", "button");
    dismissBtn.textContent = "Acknowledge / Dismiss";

    // Auto-detach listener after first click to avoid lingering button closures
    dismissBtn.addEventListener(
      "click",
      (event) => this.handleDismiss(event, incidentId),
      { once: true }
    );

    row.appendChild(title);
    row.appendChild(body);
    row.appendChild(dismissBtn);
    this.containerEl.appendChild(row);
    this._cards.set(incidentId, row);

    this.announce(
      `Alert ${incidentId} (${severity}): ${message}`,
      severity === "critical"
    );
  }

  /**
   * Intercepts default button behavior and delegates incident resolution back to the domain model.
   * @param {Event} event Click event payload from the dismiss button.
   * @param {string} incidentId Identifier of the alert being dismissed.
   */
  handleDismiss(event, incidentId) {
    if (event && typeof event.preventDefault === "function") {
      event.preventDefault();
    }
    this.model.resolveAlert(incidentId);
  }

  /**
   * Removes the resolved incident row from the DOM and announces the update politely.
   * @param {CustomEvent} customEvent Synthetic "alert:resolved" event.
   */
  handleResolved(customEvent) {
    const { incidentId } = customEvent.detail;
    const row = this._cards.get(incidentId);
    if (row && typeof row.remove === "function") {
      row.remove();
    }
    this._cards.delete(incidentId);
    this.announce(`Incident ${incidentId} resolved.`, false);
  }

  /**
   * Updates the ARIA live region for screen readers (WCAG SC 4.1.3):
   * uses role="alert" (assertive) for critical faults and role="status" (polite) for routine updates.
   * @param {string} message Plain-text status message.
   * @param {boolean} [isCritical=false] Whether to interrupt assistive technology immediately.
   */
  announce(message, isCritical = false) {
    if (!this.statusEl) return;
    this.statusEl.setAttribute("role", isCritical ? "alert" : "status");
    this.statusEl.setAttribute("aria-live", isCritical ? "assertive" : "polite");
    this.statusEl.textContent = message;
  }

  /**
   * Tears down active model subscriptions using exact cached handler references,
   * removes the container node, and nulls out references for garbage collection.
   */
  destroy() {
    if (this.model) {
      this.model.removeEventListener(EVENTS.ALERT_TRIGGERED, this._onAlert);
      this.model.removeEventListener(EVENTS.ALERT_RESOLVED, this._onResolved);
    }
    if (this.containerEl && typeof this.containerEl.remove === "function") {
      this.containerEl.remove();
    }
    this._cards.clear();
    this.model = null;
    this.containerEl = null;
    this.statusEl = null;
    this.doc = null;
    this._onAlert = null;
    this._onResolved = null;
  }
}
