
// Standalone builds only: duels over a direct browser-to-browser link (PeerJS), shaped like the small part
// of claude.ai's room capability the duel screens use. The player who starts a duel registers the code;
// the other connects to it. Nothing but each side's small duel state crosses the link.
window.WF_NET = (function () {
  'use strict';
  const PREFIX = 'wordforge2-duel-';
  const LIBS = ['https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js', 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js'];
  let libP = null;
  function loadLib() {
    if (typeof Peer === 'function') return Promise.resolve(true);
    if (libP) return libP;
    libP = new Promise(res => {
      let i = 0;
      const next = () => {
        if (typeof Peer === 'function') return res(true);
        if (i >= LIBS.length) return res(false);
        const s = document.createElement('script'); s.src = LIBS[i++]; s.async = true;
        s.onload = () => res(typeof Peer === 'function'); s.onerror = next;
        document.head.appendChild(s);
      };
      next();
    });
    return libP.then(ok => { if (!ok) libP = null; return ok; });
  }
  const err = (code, message) => ({ code, message: message || code });
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  function join(name, opts) {
    const host = !!(opts && opts.host);
    return loadLib().then(ok => {
      if (!ok) throw err('no_library', 'Could not load the connection library.');
      return new Promise((resolve, reject) => {
        const meLabel = host ? 'h' : 'g', themLabel = host ? 'g' : 'h';
        let mine = {}, theirs = null, theirsAt = 0, conn = null, closed = false, settled = false;
        const peerSubs = new Set(), connSubs = new Set();
        let snap = null;
        const freeze = () => {
          const list = [Object.freeze({ peer: meLabel, by: null, isMe: true, sameTab: true, kind: 'viewer', guest: false, presence: Object.freeze(JSON.parse(JSON.stringify(mine))), updatedAt: Date.now() })];
          if (theirs) list.push(Object.freeze({ peer: themLabel, by: null, isMe: false, sameTab: false, kind: 'viewer', guest: false, presence: Object.freeze(theirs), updatedAt: theirsAt }));
          snap = Object.freeze(list);
        };
        freeze();
        let queued = false;
        const emitPeers = () => { if (queued) return; queued = true; Promise.resolve().then(() => { queued = false; if (closed) return; freeze(); for (const s of peerSubs) s.fn({ peers: snap }); }); };
        const fail = e => { if (closed) return; closed = true; for (const s of peerSubs) if (s.onError) s.onError(e); try { if (conn) conn.close(); } catch (x) { /* ignore */ } try { peer.destroy(); } catch (x) { /* ignore */ } };
        const send = () => { if (conn && conn.open) { try { conn.send({ t: 'p', p: mine }); } catch (e) { /* dropped; the next update carries the state */ } } };
        function wire(c) {
          conn = c;
          c.on('data', m => {
            if (!isObj(m)) return;
            if (m.t === 'p' && isObj(m.p) && JSON.stringify(m.p).length <= 4096) { theirs = JSON.parse(JSON.stringify(m.p)); theirsAt = Date.now(); emitPeers(); if (!host && !settled) { settled = true; clearTimeout(timer); resolve(api); } }
            else if (m.t === 'full' && !host) { if (!settled) { settled = true; reject(err('full')); } fail(err('full')); }
          });
          // the guest is in once the host's first state arrives (a full duel answers 'full' instead)
          c.on('open', () => { if (host) send(); });
          c.on('close', () => {
            if (conn !== c) return;
            conn = null; theirs = null; emitPeers();
            if (!host) { if (!settled) { settled = true; clearTimeout(timer); reject(err('upstream_error')); } fail(err('upstream_error', 'The other player left.')); }
          });
          c.on('error', () => { /* close follows */ });
        }
        const peer = host ? new Peer(PREFIX + name, { debug: 0 }) : new Peer({ debug: 0 });
        const timer = setTimeout(() => { if (!settled) { settled = true; reject(err('timeout')); fail(err('timeout')); } }, 20000);
        peer.on('open', () => {
          if (host) { if (!settled) { settled = true; clearTimeout(timer); resolve(api); } return; }
          wire(peer.connect(PREFIX + name, { reliable: true, serialization: 'json' }));
        });
        peer.on('connection', c => {
          if (!host) { c.close(); return; }
          if (conn && conn.open) { c.on('open', () => { try { c.send({ t: 'full' }); } catch (e) { /* ignore */ } setTimeout(() => c.close(), 500); }); return; }
          wire(c);
        });
        peer.on('error', e => {
          const t = e && e.type;
          const code = t === 'peer-unavailable' ? 'not_found' : t === 'unavailable-id' ? 'taken' : t === 'browser-incompatible' ? 'no_library' : 'upstream_error';
          if (!settled) { settled = true; clearTimeout(timer); reject(err(code)); fail(err(code)); return; }
          if (t === 'peer-unavailable' || t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') { if (!conn) fail(err('upstream_error')); }
        });
        peer.on('disconnected', () => { if (!closed) { try { peer.reconnect(); } catch (e) { /* the open link keeps working */ } } });
        const api = {
          name,
          presence(patch) {
            if (closed) return Promise.reject(err('upstream_error'));
            const next = Object.assign({}, mine); for (const k in patch) { if (patch[k] === null) delete next[k]; else next[k] = patch[k]; }
            if (JSON.stringify(next).length > 4096) return Promise.reject(err('invalid_argument'));
            mine = next; send(); emitPeers(); return Promise.resolve();
          },
          peers: () => snap,
          onPeers(fn, onError) { const s = { fn, onError }; peerSubs.add(s); emitPeers(); return () => peerSubs.delete(s); },
          onConnection(fn) { const s = fn; connSubs.add(s); Promise.resolve().then(() => { if (!closed) fn(true); }); return () => connSubs.delete(s); },
          connected: () => !closed,
          emit: () => Promise.resolve(), on: () => () => {},
          leave() { closed = true; try { if (conn) conn.close(); } catch (e) { /* ignore */ } try { peer.destroy(); } catch (e) { /* ignore */ } return Promise.resolve(); },
        };
      });
    });
  }
  // no shared lobby without a server: duels are found by code only
  return { standalone: true, join, peers: () => [], onPeers: () => () => {}, presence: () => Promise.resolve() };
})();
