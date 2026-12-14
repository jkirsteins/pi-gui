"use strict";

const path = require("node:path");

try {
  const addon = require(path.join(__dirname, "pi_remote_spike.node"));
  process.parentPort.postMessage({
    ok: true,
    processType: process.type,
    sum: addon.spikeAdd(2, 3),
    addonPath: path.join(__dirname, "pi_remote_spike.node"),
  });
} catch (error) {
  process.parentPort.postMessage({ ok: false, error: String(error) });
}
