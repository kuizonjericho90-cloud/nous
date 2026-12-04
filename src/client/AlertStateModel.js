/**
 * Standardized event name constants to prevent silent listener mismatches caused by string typos.
 */
export const EVENTS = {
  ALERT_TRIGGERED: "alert:triggered",
  ALERT_RESOLVED: "alert:resolved",
};

/**
 * Zero-DOM domain model that manages active incident state and broadcasts
 * synchronous CustomEvent notifications via the native EventTarget interface.
 */
export class AlertStateModel extends EventTarget {
  /**
   * Initializes the EventTarget base and creates an internal Map to track active incidents.
   */
  constructor() {
    super();
    this._activeAlerts = new Map();
  }

  /**
   * Returns a shallow array copy of active alerts so external callers cannot mutate internal state.
   * @returns {Array<Object>} Current active alert records.
   */
  getActiveAlerts() {
    return Array.from(this._activeAlerts.values());
  }

  /**
   * Validates incident inputs, stores the alert in state, and synchronously dispatches
   * a bubbling CustomEvent carrying the structured alert payload.
   * @param {string} incidentId Unique incident identifier.
   * @param {string} severity Severity level (e.g., "critical" or "normal").
   * @param {string} message Sensor or operator alert description.
   * @returns {Object} The stored and dispatched alert detail object.
   */
  triggerAlert(incidentId, severity, message) {
    const cleanId = String(incidentId ?? "").trim();
    const cleanSeverity = String(severity ?? "info").trim().toLowerCase();
    const cleanMessage = String(message ?? "").trim();

    // Guard against empty identifiers or messages before mutating state
    if (!cleanId || !cleanMessage) {
      throw new RangeError("Incident ID and message are required.");
    }

    const detail = {
      incidentId: cleanId,
      severity: cleanSeverity,
      message: cleanMessage,
      timestamp: Date.now(),
    };

    this._activeAlerts.set(cleanId, detail);

    // Broadcast state change synchronously without holding any DOM or view references
    this.dispatchEvent(
      new CustomEvent(EVENTS.ALERT_TRIGGERED, {
        bubbles: true,
        detail,
      })
    );

    return detail;
  }

  /**
   * Removes an incident from active state and emits an "alert:resolved" CustomEvent
   * so subscribed views can tear down the matching alert UI.
   * @param {string} incidentId Identifier of the incident to resolve.
   * @returns {Object} Resolution metadata payload.
   */
  resolveAlert(incidentId) {
    const cleanId = String(incidentId ?? "").trim();
    const existed = this._activeAlerts.delete(cleanId);

    const detail = {
      incidentId: cleanId,
      existed,
      timestamp: Date.now(),
    };

    this.dispatchEvent(
      new CustomEvent(EVENTS.ALERT_RESOLVED, {
        bubbles: true,
        detail,
      })
    );

    return detail;
  }
}
