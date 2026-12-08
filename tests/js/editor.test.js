// Node test for the visual card editor (getConfigElement + HA's ha-form).
// Run: node tests/js/editor.test.js  (needs `npm i jsdom`)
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
  for (const k of ["document", "customElements", "HTMLElement", "navigator", "CustomEvent", "Event"]) {
    Object.defineProperty(global, k, { value: window[k], configurable: true, writable: true });
  }
  window.eval(src.replace(/if \(typeof module[\s\S]*$/, ""));
  const Card = window.customElements.get("dahua-vto-talk-card");
  const hass = { language: "pl", locale: { language: "pl" }, states: {}, entities: {}, devices: {} };
  const flat = (schema) => schema.flatMap((s) => (s.schema ? flat(s.schema) : [s]));

  // without ha-form (very old HA): a plain hint, no crash
  {
    const ed = Card.getConfigElement();
    ed.hass = hass;
    ed.setConfig({ camera_entity: "camera.a" });
    assert(ed.shadowRoot.textContent.includes("code editor"));
  }

  // a stand-in for HA's ha-form: keeps what the editor gives it
  window.customElements.define("ha-form", class extends window.HTMLElement {});

  const ed = window.document.createElement("dahua-vto-talk-card-editor");
  window.document.body.appendChild(ed);
  const seen = [];
  ed.addEventListener("config-changed", (e) => seen.push(e.detail.config));
  const start = {
    ring_volume: 35,
    type: "custom:dahua-vto-talk-card",
    camera_entity: "camera.domofon_main",
    mute_while_talking: true,
    camera_card: { type: "custom:webrtc-camera", url: "domofon_sub" },
    quick_replies: [{ name: "Gong", media: "media-source://x/gong.mp3" }],
    unknown_key: 42,
  };
  ed.setConfig(start);
  ed.hass = hass;
  const form = ed.shadowRoot.querySelector("ha-form");
  assert(form, "ha-form rendered");
  const names = flat(form.schema).map((s) => s.name);
  for (const n of ["camera_entity", "open_door_entity", "gate_entity", "call_popup", "mode", "mute_while_talking",
    "courier_auto", "snapshot_button", "history", "entry_id", "tts_engine", "reply_language", "ringtone"]) {
    assert(names.includes(n), `field ${n}`);
  }
  assert(!names.includes("quick_replies"), "own reply list: no toggle that would wipe it");
  assert(!names.includes("gate_name"), "gate name only with a gate");
  assert.strictEqual(form.data.mute_while_talking, "on");
  assert.strictEqual(form.data.courier_auto, true);
  assert.strictEqual(form.data.mode, "toggle");
  assert.strictEqual(form.data.reply_language, "default");
  // ring volume and preview boost stay in YAML (the integration's sliders are the default)
  assert(!names.includes("ring_volume") && !names.includes("preview_gain_db"));
  assert.strictEqual(form.computeLabel({ name: "camera_entity" }), "Kamera domofonu");
  assert(form.computeHelper({ name: "mute_while_talking" }).startsWith("Auto"));
  assert(ed.shadowRoot.textContent.includes("edytorze kodu"), "notes for camera_card / own list");
  const it = ed.shadowRoot.querySelector("#notes").children.length;
  assert.strictEqual(it, 2);

  const change = (patch) => form.dispatchEvent(new window.CustomEvent("value-changed", { detail: { value: { ...form.data, ...patch } } }));

  // pick a gate, auto mute, switch the history off
  change({ gate_entity: "script.brama", mute_while_talking: "auto", history: false, open_door_entity: "button.vto_open_door" });
  let c = seen.at(-1);
  assert.deepStrictEqual(c, {
    type: "custom:dahua-vto-talk-card",
    camera_entity: "camera.domofon_main",
    open_door_entity: "button.vto_open_door",
    gate_entity: "script.brama",
    mute_while_talking: "auto",
    history: false,
    camera_card: start.camera_card,
    quick_replies: start.quick_replies,
    unknown_key: 42,
    ring_volume: 35,
  });
  assert(flat(form.schema).some((s) => s.name === "gate_name"), "gate name appears once there is a gate");

  // defaults are stored by leaving the key out, as in hand-written YAML
  change({ gate_name: "  Brama  ", history: true, mute_while_talking: "off", mode: "hold", reply_language: "it" });
  assert.strictEqual(form.data.reply_language, "it");
  c = seen.at(-1);
  assert.strictEqual(c.gate_name, "Brama");
  assert(!("history" in c) && !("mute_while_talking" in c));
  assert.strictEqual(c.mode, "hold");
  assert.strictEqual(c.reply_language, "it");

  // clearing the gate drops its name too; "As in the integration" removes the key
  change({ gate_entity: "", reply_language: "default", mode: "toggle" });
  c = seen.at(-1);
  assert(!("gate_entity" in c) && !("gate_name" in c) && !("reply_language" in c) && !("mode" in c));
  assert.deepStrictEqual(c.quick_replies, start.quick_replies, "own list kept");

  // a card without an own list gets the quick replies toggle
  const ed2 = window.document.createElement("dahua-vto-talk-card-editor");
  ed2.hass = { ...hass, language: "en", locale: { language: "en" } };
  ed2.setConfig({});
  const f2 = ed2.shadowRoot.querySelector("ha-form");
  assert(flat(f2.schema).some((s) => s.name === "quick_replies"));
  assert.strictEqual(f2.computeLabel({ name: "camera_entity" }), "Door camera");
  let out;
  ed2.addEventListener("config-changed", (e) => { out = e.detail.config; });
  f2.dispatchEvent(new window.CustomEvent("value-changed", { detail: { value: { ...f2.data, quick_replies: true, call_popup: true } } }));
  assert.deepStrictEqual(out, { quick_replies: true, call_popup: true });

  // the editor's output is a config the card accepts
  const card = window.document.createElement("dahua-vto-talk-card");
  card.setConfig(c);
  console.log("editor ok");
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
