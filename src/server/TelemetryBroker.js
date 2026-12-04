import { EventEmitter } from "node:events";

/**
 * Named server-side event channels emitted by TelemetryBroker.
 */
export const BROKER_EVENTS = {
  CRITICAL: "telemetry:critical",
  NORMAL: "telemetry:normal",
  ERROR: "error",
};

/**
 * Node.js EventEmitter ingestion worker that validates sensor payloads,
 * routes critical vs. normal telemetry, forwards packets over HTTP, and cleans up listeners.
 */
export class TelemetryBroker extends EventEmitter {
  /**
   * Configures the critical threshold, sets a listener cap to detect leaks early,
   * and registers a fallback 'error' handler so malformed packets never crash Node.
   * @param {number} [criticalThreshold=80] Minimum reading considered critical.
   */
  constructor(criticalThreshold = 80) {
    super();
    this.criticalThreshold = criticalThreshold;
    this.lastError = null;
    this.setMaxListeners(10);

    // Default error sink prevents unhandled 'error' events from terminating the Node process
    this._defaultErrorHandler = (err) => {
      this.lastError = err;
    };
    this.on(BROKER_EVENTS.ERROR, this._defaultErrorHandler);
  }

  /**
   * Validates incoming sensor packets and emits either 'error' (with a TypeError)
   * or routes valid readings to 'telemetry:critical' or 'telemetry:normal'.
   * @param {{ sensorId: string, reading: number, unit: string }} packet Raw sensor payload.
   * @returns {boolean} True if packet was valid and emitted; false if rejected.
   */
  ingestPacket(packet) {
    // Reject missing, malformed, or non-finite telemetry payloads safely
    if (
      !packet ||
      typeof packet !== "object" ||
      typeof packet.sensorId !== "string" ||
      packet.sensorId.trim() === "" ||
      typeof packet.reading !== "number" ||
      !Number.isFinite(packet.reading) ||
      typeof packet.unit !== "string" ||
      packet.unit.trim() === ""
    ) {
      this.emit(
        BROKER_EVENTS.ERROR,
        new TypeError("Invalid telemetry packet: requires sensorId, finite reading, and unit.")
      );
      return false;
    }

    // Route packet to the matching topic based on the critical threshold
    const topic =
      packet.reading >= this.criticalThreshold
        ? BROKER_EVENTS.CRITICAL
        : BROKER_EVENTS.NORMAL;

    this.emit(topic, { ...packet, ingestedAt: Date.now() });
    return true;
  }

  /**
   * Forwards a telemetry packet to a remote HTTP endpoint and enforces a defensive
   * response.ok guard since fetch() does not natively reject on HTTP 4xx/5xx responses.
   * @param {string} endpointUrl Destination ingestion URL.
   * @param {Object} packet Validated telemetry payload to transmit.
   * @returns {Promise<Object>} Parsed JSON acknowledgement from the server.
   */
  async forwardPacket(endpointUrl, packet) {
    const response = await fetch(endpointUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(packet),
    });

    // Manually throw on HTTP error codes (404, 500, etc.)
    if (!response.ok) {
      throw new Error(`Telemetry forwarding failed with HTTP ${response.status}`);
    }

    return await response.json();
  }

  /**
   * Detaches all active channel and error listeners during worker shutdown
   * to prevent heap leaks and MaxListenersExceededWarning notices.
   */
  shutdown() {
    this.off(BROKER_EVENTS.ERROR, this._defaultErrorHandler);
    this.removeAllListeners(BROKER_EVENTS.CRITICAL);
    this.removeAllListeners(BROKER_EVENTS.NORMAL);
    this.removeAllListeners(BROKER_EVENTS.ERROR);
  }
}
