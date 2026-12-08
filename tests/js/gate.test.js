// Node test for the optional second gate button.
// Run: node tests/js/gate.test.js  (needs `npm i jsdom`)
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { JSDOM } = require("jsdom");

const CARD = path.join(__dirname, "../../custom_components/dahua_vto_talk/frontend/dahua-vto-talk-card.js");
const src = fs.readFileSync(CARD, "utf8");

(async () => {
  const dom = new JSDOM("<!doctype html><body></body>", { url: "https://ha.local/", pretendToBeVisual: true });
  const { window } = dom;
  global.window = window;
  for (const k of ["document", "customElements", "HTMLElement", "navigator"]) {
    Object.defineProperty(global, k, { value: window[k], configurable: true, writable: true });
  }
  window.eval(src.replace(/if \(typeof module[\s\S]*$/, ""));
  const tick = () => new Promise((r) => setTimeout(r, 10));
  const now = new Date();
  const calls = [];
  let fail = null;
  const hassWith = (history) => ({
    language: "pl",
    states: {
      "sensor.vto_last_ring": { state: now.toISOString(), last_updated: String(history.length), attributes: { history } },
    },
    entities: {
      "sensor.vto_last_ring": { platform: "dahua_vto_talk", translation_key: "last_ring", device_id: "D1" },
    },
    devices: { D1: { config_entries: ["E1"] } },
    connection: { socket: { readyState: 1, send: () => {} }, subscribeMessage: async () => () => {} },
    callService: async (d, s, data) => { calls.push([d, s, data]); if (fail) throw new Error(fail); },
    callWS: async (m) => (m.type === "auth/sign_path" ? { path: m.path + "?authSig=x" } : undefined),
  });
  const ring = (state) => window.dispatchEvent(new window.CustomEvent("dahua-vto-call", {
    detail: { entry_id: "E1", state, since: new Date().toISOString() },
  }));

  // a second button for the driveway gate, only when configured
  {
    const card = window.document.createElement("dahua-vto-talk-card");
    card.setConfig({ open_door_entity: "button.vto_open_door", gate_entity: "script.brama" });
    window.document.body.appendChild(card);
    card.hass = hassWith([]);
    await tick();
    const root = card.shadowRoot;
    assert(root.getElementById("open") && root.getElementById("gate"));
    assert.strictEqual(root.getElementById("gatelb").textContent, "Otwórz bramę");
    root.getElementById("gate").click();
    await tick();
    assert.deepStrictEqual(calls.at(-1), ["script", "turn_on", { entity_id: "script.brama" }]);
    root.getElementById("open").click();
    await tick();
    assert.deepStrictEqual(calls.at(-1), ["button", "press", { entity_id: "button.vto_open_door" }]);
  }
  {
    const card = window.document.createElement("dahua-vto-talk-card");
    card.setConfig({ gate_entity: "lock.brama", gate_name: "Brama <wjazd>" });
    window.document.body.appendChild(card);
    card.hass = hassWith([]);
    await tick();
    assert.strictEqual(card.shadowRoot.getElementById("gatelb").textContent, "Brama <wjazd>");
    card.shadowRoot.getElementById("gate").click();
    await tick();
    assert.deepStrictEqual(calls.at(-1), ["lock", "unlock", { entity_id: "lock.brama" }]);
  }
  {
    const card = window.document.createElement("dahua-vto-talk-card");
    card.setConfig({ open_door_entity: "button.vto_open_door" });
    window.document.body.appendChild(card);
    card.hass = hassWith([]);
    await tick();
    assert.strictEqual(card.shadowRoot.getElementById("gate"), null, "no gate button unless configured");
  }
  console.log("gate ok");
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
