// Node test for mute_while_talking: "auto" and keeping the mute on a refreshed camera.
// Run: node tests/js/mute.test.js  (needs `npm i jsdom`)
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
  window.HTMLMediaElement.prototype.play = function () { return Promise.resolve(); };
  window.eval(src.replace(/if \(typeof module[\s\S]*$/, ""));
  let now = 1000;
  Object.defineProperty(window.performance, "now", { value: () => now, configurable: true });
  global.performance = window.performance;
  const hass = {
    language: "en", states: {}, entities: {}, devices: {},
    connection: { socket: { readyState: 1, send: () => {} }, subscribeMessage: async () => () => {} },
    callService: async () => {}, callWS: async () => undefined,
  };
  const make = (cfg) => {
    const card = window.document.createElement("dahua-vto-talk-card");
    card.setConfig(cfg);
    window.document.body.appendChild(card);
    card.hass = hass;
    return card;
  };
  const putVideo = (card) => {
    const cam = card.shadowRoot.getElementById("cam");
    const v = window.document.createElement("video");
    v.muted = true;
    cam.appendChild(v);
    return v;
  };

  // auto: the door sound goes off only while you speak
  {
    const card = make({ mute_while_talking: "auto" });
    const v = putVideo(card);
    card._setListening(true);
    card._state = "talking";
    assert.strictEqual(v.muted, false, "listening: door sound on");
    card._duck(0.01);
    assert.strictEqual(v.muted, false, "quiet mic: still on");
    card._duck(0.3);
    assert.strictEqual(v.muted, true, "you speak: door sound off");
    now += 300;
    card._duck(0.01);
    assert.strictEqual(v.muted, true, "short pause: stays off");
    now += 800;
    card._duck(0.01);
    assert.strictEqual(v.muted, false, "you stopped: door sound back");
  }

  // true (as before): door sound off for the whole talk, and a refreshed camera stays muted
  {
    const card = make({ mute_while_talking: true });
    putVideo(card);
    card._setListening(true);
    card._state = "talking";
    card._setVideosMuted(true);
    card.shadowRoot.getElementById("cam").innerHTML = "";
    const fresh = putVideo(card);
    fresh.muted = false; // the new video started with sound: the echo is back
    card._syncMute();
    assert.strictEqual(fresh.muted, true, "refreshed camera muted again while talking");
  }

  // false (default): a refreshed camera keeps the sound you turned on
  {
    const card = make({});
    putVideo(card);
    card._setListening(true);
    card.shadowRoot.getElementById("cam").innerHTML = "";
    const fresh = putVideo(card); // starts muted like HA's camera
    card._syncMute();
    assert.strictEqual(fresh.muted, false, "refreshed camera unmuted while listening");
    card._setListening(false);
    assert.strictEqual(fresh.muted, true);
    card._syncMute();
    assert.strictEqual(fresh.muted, true, "not listening: stays muted");
  }
  console.log("mute ok");
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
