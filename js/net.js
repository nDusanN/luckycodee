/*
 * Veza sa lokalnim serverom (server.mjs). Isti kod koriste ekran i telefon.
 * Automatski se ponovo povezuje. Ako je strana otvorena kao fajl (file://), veze nema
 * i igra radi samo sa tastaturom.
 */
window.LK = window.LK || {};
(function () {
  "use strict";

  LK.connect = function connect(role, onMessage, onStatus = () => {}, hello = () => ({})) {
    const api = { online: false, send() {} };
    if (!/^https?:$/.test(location.protocol)) { onStatus("offline"); return api; }
    let ws = null;
    let retry = 500;
    const url = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`;

    function open() {
      onStatus("connecting");
      ws = new WebSocket(url);
      ws.addEventListener("open", () => {
        retry = 500;
        ws.send(JSON.stringify({ ...hello(), t: "hello", role }));
      });
      ws.addEventListener("message", (e) => {
        let msg;
        try { msg = JSON.parse(e.data); } catch { return; }
        if (msg.t === "welcome") { api.online = true; api.id = msg.id; onStatus("online"); }
        onMessage(msg);
      });
      ws.addEventListener("close", () => {
        api.online = false;
        onStatus("connecting");
        setTimeout(open, retry);
        retry = Math.min(4000, retry * 1.6);
      });
      ws.addEventListener("error", () => ws.close());
    }

    api.reconnect = () => { if (ws) ws.close(); };
    api.send = (msg) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); };
    open();
    return api;
  };
})();
