// Híd a két asztali alkalmazás között (Studio ↔ Táltos Gyár). A két program a böngészőben BroadcastChannelen beszél; két külön telepített
// alkalmazás között ez nem megy át, ezért a fő folyamatok egy helyi, nevesített csövön adják tovább az üzeneteket. Hálózati port nem nyílik,
// tűzfal-engedély nem kell, más gépről nem érhető el. Amelyik alkalmazás előbb indul, az nyitja a csövet, a másik rákapcsolódik.
const net = require('net'), os = require('os'), path = require('path'), v8 = require('v8'), fs = require('fs');
const MAX = 32 * 1024 * 1024;   // egy üzenet (a legnagyobb: egy átadott projekt)

function pipePath() {
  const user = String(os.userInfo().username || 'taltos').replace(/[^A-Za-z0-9_-]/g, '_');
  return process.platform === 'win32' ? '\\\\.\\pipe\\taltos-gyar-v1-' + user : path.join(os.tmpdir(), 'taltos-gyar-v1-' + user + '.sock');
}

// onMessage(üzenet), onPeers(van-e másik alkalmazás)
function createBridge({ onMessage, onPeers, name = pipePath() }) {
  const socks = new Set();
  let server = null, timer = null, closed = false, had = false;
  const peers = () => { const p = socks.size > 0; if (p !== had) { had = p; onPeers(p); } };
  const write = (s, buf) => { const h = Buffer.alloc(4); h.writeUInt32LE(buf.length); s.cork(); s.write(h); s.write(buf); s.uncork(); };
  function attach(s, isServer) {
    let parts = [], n = 0; socks.add(s); peers();
    s.on('data', (d) => {
      parts.push(d); n += d.length;
      for (;;) {
        if (n < 4) return;
        if (parts.length > 1 && parts[0].length < 4) parts = [Buffer.concat(parts)];
        const len = parts[0].readUInt32LE(0);
        if (len > MAX) { s.destroy(); return; }
        if (n < 4 + len) return;
        const all = parts.length > 1 ? Buffer.concat(parts) : parts[0], m = all.subarray(4, 4 + len), rest = all.subarray(4 + len);
        parts = rest.length ? [rest] : []; n = rest.length;
        if (isServer) for (const o of socks) if (o !== s) write(o, m);   // három vagy több alkalmazásnál a csövet nyitó osztja szét
        let v; try { v = v8.deserialize(m); } catch (e) { s.destroy(); return; }
        onMessage(v);
      }
    });
    s.on('error', () => {});
    s.on('close', () => { socks.delete(s); peers(); if (!isServer) again(); });
  }
  const again = () => { if (!closed && !timer) timer = setTimeout(() => { timer = null; start(); }, 200 + Math.random() * 400); };
  function start() {
    if (closed) return;
    const c = net.connect(name);
    c.once('connect', () => { c.removeAllListeners('error'); if (closed) c.destroy(); else attach(c, false); });
    c.once('error', (e) => {
      c.destroy();
      if (e.code === 'ECONNREFUSED' && process.platform !== 'win32') try { fs.unlinkSync(name); } catch (e2) { /* egy összeomlott program foglalata */ }
      const srv = net.createServer((s) => attach(s, true));
      srv.once('error', again);          // közben a másik alkalmazás nyitotta meg
      srv.listen(name, () => { if (closed) srv.close(); else server = srv; });
    });
  }
  start();
  return {
    send(m) { if (!socks.size) return; const b = v8.serialize(m); for (const s of socks) write(s, b); },
    get peers() { return socks.size; },
    close() { closed = true; clearTimeout(timer); if (server) server.close(); for (const s of socks) s.end(); },
  };
}
module.exports = { createBridge, pipePath };
