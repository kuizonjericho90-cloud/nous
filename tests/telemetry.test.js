import test from "node:test";
import assert from "node:assert/strict";
import { TelemetryBroker, BROKER_EVENTS } from "../src/server/TelemetryBroker.js";

// Verifies EventEmitter routing, error safety, shutdown teardown, and async HTTP 200/500 fetch stubs
test("TelemetryBroker Ingestion, Cleanup & Async Fetch Suite", async (t) => {
  const originalFetch = global.fetch;

  // Restore global.fetch after all subtests finish to avoid polluting other test files
  t.after(() => {
    global.fetch = originalFetch;
  });

  // Purpose: Verify threshold-based routing to telemetry:critical and telemetry:normal channels
  await t.test("routes valid critical and normal packets to matching channels", () => {
    const broker = new TelemetryBroker(80);
    const criticals = [];
    const normals = [];

    broker.on(BROKER_EVENTS.CRITICAL, (p) => criticals.push(p));
    broker.on(BROKER_EVENTS.NORMAL, (p) => normals.push(p));

    broker.ingestPacket({ sensorId: "GRID-01", reading: 92, unit: "C" });
    broker.ingestPacket({ sensorId: "GRID-02", reading: 45, unit: "C" });

    assert.equal(criticals.length, 1);
    assert.equal(criticals[0].sensorId, "GRID-01");
    assert.equal(normals.length, 1);
    assert.equal(normals[0].sensorId, "GRID-02");

    broker.shutdown();
  });

  // Purpose: Confirm malformed payloads emit TypeError safely without crashing the Node process
  await t.test("emits TypeError on malformed packet without crashing Node", () => {
    const broker = new TelemetryBroker();
    let capturedError = null;

    broker.on(BROKER_EVENTS.ERROR, (err) => {
      capturedError = err;
    });

    const accepted = broker.ingestPacket({ sensorId: "", reading: "NaN", unit: null });

    assert.equal(accepted, false);
    assert.ok(capturedError instanceof TypeError);
    assert.ok(broker.lastError instanceof TypeError);

    broker.shutdown();
  });

  // Purpose: Confirm shutdown() removes every active channel and error listener
  await t.test("shutdown() removes all active listeners cleanly", () => {
    const broker = new TelemetryBroker();
    broker.on(BROKER_EVENTS.CRITICAL, () => {});
    broker.on(BROKER_EVENTS.NORMAL, () => {});

    broker.shutdown();

    assert.equal(broker.listenerCount(BROKER_EVENTS.CRITICAL), 0);
    assert.equal(broker.listenerCount(BROKER_EVENTS.NORMAL), 0);
    assert.equal(broker.listenerCount(BROKER_EVENTS.ERROR), 0);
  });

  // Purpose: Stub global.fetch for HTTP 200 and await resolved JSON acknowledgement
  await t.test("forwardPacket() resolves parsed payload on HTTP 200", async () => {
    const broker = new TelemetryBroker();
    const packet = { sensorId: "GRID-03", reading: 88, unit: "kV" };

    global.fetch = async (url, options) => {
      assert.equal(url, "https://aegisgrid.local/ingest");
      assert.equal(options.method, "POST");
      assert.deepEqual(JSON.parse(options.body), packet);
      return {
        ok: true,
        status: 200,
        json: async () => ({ accepted: true, sensorId: "GRID-03" }),
      };
    };

    const result = await broker.forwardPacket("https://aegisgrid.local/ingest", packet);
    assert.deepEqual(result, { accepted: true, sensorId: "GRID-03" });

    broker.shutdown();
  });

  // Purpose: Stub global.fetch for HTTP 500 and assert async rejection propagation
  await t.test("forwardPacket() rejects cleanly on HTTP 500 failure", async () => {
    const broker = new TelemetryBroker();

    global.fetch = async () => ({
      ok: false,
      status: 500,
    });

    await assert.rejects(
      async () => {
        await broker.forwardPacket("https://aegisgrid.local/ingest", {
          sensorId: "GRID-04",
          reading: 99,
          unit: "C",
        });
      },
      /HTTP 500/
    );

    broker.shutdown();
  });
});
