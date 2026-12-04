# AegisGrid — Decoupled Incident Telemetry & Alert System

Modular event-driven telemetry and alert architecture using native `EventTarget`, `CustomEvent`, Node.js `EventEmitter`, leak-free listener lifecycles, WCAG 2.2 accessibility, XSS-safe DOM updates, and `node:test`.

## Architecture Overview

```text
[ Field Sensors ]
        |
        v
+--------------------+    telemetry:critical / normal    +----------------------+
| TelemetryBroker.js | --------------------------------> | Downstream / Fetch   |
| (Node EventEmitter)| -- error (TypeError) -----------> | Fallback Error Trap  |
+--------------------+                                   +----------------------+

[ Operator UI Form ]
        |
        v
+--------------------+    alert:triggered / resolved     +----------------------+
| AlertStateModel.js | --------------------------------> | IncidentWidget.js    |
| (DOM EventTarget)  |  (CustomEvent, bubbles: true)     | (textContent + ARIA) |
+--------------------+                                   +----------------------+
```

## Event Topic Contracts

| Layer | Event / Topic | Payload Shape | Delivery |
| :--- | :--- | :--- | :--- |
| Client | `alert:triggered` | `{ incidentId, severity, message, timestamp }` | Synchronous `CustomEvent` (`bubbles: true`) |
| Client | `alert:resolved` | `{ incidentId, existed, timestamp }` | Synchronous `CustomEvent` (`bubbles: true`) |
| Server | `telemetry:critical` | `{ sensorId, reading, unit, ingestedAt }` | Synchronous `EventEmitter` |
| Server | `telemetry:normal` | `{ sensorId, reading, unit, ingestedAt }` | Synchronous `EventEmitter` |
| Server | `error` | `TypeError` instance | Synchronous `EventEmitter` |

## Local Setup & Testing

```bash
git clone <your-repo-url>
cd aegisgrid-edp-lab
node --test
```

Serve `src/client/index.html` using any static server (e.g., VS Code Live Server or `npx serve src/client`) to run the operator dashboard in the browser.
