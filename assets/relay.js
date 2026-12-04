/* Shared multiplayer relay for hub games.
   Players connect to a public MQTT broker over a secure WebSocket, so it works on any network.
   Topics (per game + room):  <app>/<code>/h  -> host,  <app>/<code>/c/<id> -> one player,  <app>/<code>/all -> everyone.
   Brief drops get a grace period so switching apps on a phone doesn't kick anyone.
   Test mode (?local) uses BroadcastChannel between tabs of one browser instead. */
(function () {
  const DEFAULT_BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
  const enc = x => JSON.stringify(x);
  const dec = b => { try { return JSON.parse(typeof b === 'string' ? b : new TextDecoder().decode(b)); } catch (e) { return null; } };
  const rid = p => p + Math.random().toString(36).slice(2, 10);

  function brokerConnect(url, id, will) {
    return new Promise((res, rej) => {
      if (typeof mqtt === 'undefined') return rej({ type: 'nolib' });
      const c = mqtt.connect(url, { clientId: 'gh_' + id, clean: false, keepalive: 20, connectTimeout: 7000, reconnectPeriod: 1500, will: { ...will, qos: 1, retain: false } });
      let settled = false;
      const fail = () => { if (!settled) { settled = true; try { c.end(true) } catch (e) {} rej({ type: 'network' }); } };
      const t = setTimeout(fail, 8000);
      c.once('connect', () => { if (!settled) { settled = true; clearTimeout(t); res(c); } });
      c.on('error', () => { if (!settled) { clearTimeout(t); fail(); } });
    });
  }

  window.createRelay = function (app, opts = {}) {
    const local = !!opts.local;
    const brokers = opts.brokers || DEFAULT_BROKERS;
    const GRACE = opts.grace || 25000;
    const R = { id: null, isHost: false, code: null, client: null, bc: null, T: '', known: new Set() };
    let H = {}, C = {}, toHostFn = null;
    const graceT = new Map(); let hostGoneT = null;

    function hostIncoming(from, d) {
      if (!d || typeof d !== 'object') return;
      R.known.add(from);
      if (d.t === '_bye') {
        if (d.clean) { R.known.delete(from); return H.onLeave && H.onLeave(from); }
        if (!graceT.has(from)) graceT.set(from, setTimeout(() => { graceT.delete(from); R.known.delete(from); H.onLeave && H.onLeave(from); }, GRACE));
        return;
      }
      if (graceT.has(from)) { clearTimeout(graceT.get(from)); graceT.delete(from); }
      H.onMessage && H.onMessage(from, d);
    }
    function clientIncoming(m) {
      if (!m || typeof m !== 'object') return;
      if (m.t === '_hostgone') {
        if (m.final) { C.onHostLost && C.onHostLost(); return; }
        if (!hostGoneT) { C.onStatus && C.onStatus('Host lost connection, waiting for them…'); hostGoneT = setTimeout(() => { hostGoneT = null; C.onHostLost && C.onHostLost(); }, GRACE + 5000); }
        return;
      }
      if (hostGoneT) { clearTimeout(hostGoneT); hostGoneT = null; if (m.t === '_hostback') C.onStatus && C.onStatus('Host is back'); }
      if (m.t === '_hostback') return;
      C.onMessage && C.onMessage(m);
    }

    R.host = async function (code, handlers) {
      H = handlers || {}; R.isHost = true; R.code = code; R.id = rid('h');
      if (local) {
        R.bc = new BroadcastChannel(app + '-local-' + code);
        R.bc.onmessage = e => { const { to, from, d } = e.data; if (to === 'host') hostIncoming(from, d); };
        return R.id;
      }
      const T = R.T = app + '/v1/' + code + '/';
      let lastErr;
      for (const url of brokers) {
        try {
          const c = await brokerConnect(url, R.id, { topic: T + 'all', payload: enc({ t: '_hostgone' }) });
          R.client = c;
          await new Promise((res, rej) => c.subscribe(T + 'h', { qos: 1 }, e => e ? rej(e) : res()));
          let first = true;
          c.on('connect', () => { if (first) { first = false; return; } c.publish(T + 'all', enc({ t: '_hostback' }), { qos: 1 }); });
          c.on('message', (topic, buf) => { if (topic !== T + 'h') return; const m = dec(buf); if (m && m.from && m.d) hostIncoming(m.from, m.d); });
          return R.id;
        } catch (e) { lastErr = e; try { R.client && R.client.end(true) } catch (x) {} R.client = null; }
      }
      throw lastErr || { type: 'network' };
    };

    R.join = async function (code, hello, handlers) {
      C = handlers || {}; R.isHost = false; R.code = code; R.id = rid('c');
      const id = R.id;
      if (local) {
        return new Promise((res, rej) => {
          R.bc = new BroadcastChannel(app + '-local-' + code);
          let ok = false;
          R.bc.onmessage = e => { const { to, d } = e.data; if (to !== id && to !== '*') return; if (!ok && to === id) { ok = true; res(id); } if (ok) clientIncoming(d); };
          toHostFn = x => R.bc.postMessage({ to: 'host', from: id, d: x });
          toHostFn(hello);
          setTimeout(() => { if (!ok) rej({ type: 'notfound' }); }, 2500);
        });
      }
      const T = R.T = app + '/v1/' + code + '/';
      let reached = false;
      for (const url of brokers) {
        let c;
        try { c = await brokerConnect(url, id, { topic: T + 'h', payload: enc({ from: id, d: { t: '_bye' } }) }); }
        catch (e) { continue; }
        reached = true;
        const ok = await new Promise(res => {
          let got = false;
          const t = setTimeout(() => { if (!got) res(false); }, 6000);
          c.on('message', (topic, buf) => {
            const m = dec(buf); if (!m) return;
            if (!got) { if (topic !== T + 'c/' + id) return; got = true; clearTimeout(t); res(true); }
            clientIncoming(m);
          });
          c.subscribe([T + 'c/' + id, T + 'all'], { qos: 1 }, err => {
            if (err) { clearTimeout(t); return res(false); }
            c.publish(T + 'h', enc({ from: id, d: hello }), { qos: 1 });
          });
        });
        if (ok) {
          R.client = c;
          toHostFn = x => c.publish(T + 'h', enc({ from: id, d: x }), { qos: 1 });
          let first = true;
          c.on('connect', () => { if (first) { first = false; return; } toHostFn({ ...hello, rejoin: true }); });
          return id;
        }
        try { c.end(true) } catch (e) {}
      }
      throw { type: reached ? 'notfound' : 'network' };
    };

    R.toHost = d => { try { toHostFn && toHostFn(d) } catch (e) {} };
    R.send = (to, d) => {
      if (local) { R.bc && R.bc.postMessage({ to, from: 'host', d }); return; }
      R.client && R.client.publish(R.T + 'c/' + to, enc(d), { qos: 1 });
    };
    R.broadcast = d => {
      if (local) { R.bc && R.bc.postMessage({ to: '*', from: 'host', d }); return; }
      R.client && R.client.publish(R.T + 'all', enc(d), { qos: 1 });
    };
    R.close = () => {
      try { if (R.isHost) R.broadcast({ t: '_hostgone', final: true }); else R.toHost({ t: '_bye', clean: true }); } catch (e) {}
      const oc = R.client, ob = R.bc; R.client = R.bc = null;
      setTimeout(() => { try { oc && oc.end(false) } catch (e) {} try { ob && ob.close() } catch (e) {} }, 150);
      graceT.forEach(clearTimeout); graceT.clear(); clearTimeout(hostGoneT); hostGoneT = null;
      toHostFn = null; R.isHost = false; R.known.clear();
    };
    R.errText = e => {
      const t = e && e.type;
      if (t === 'notfound') return 'Room not found. Check the code, and make sure the host still has the game open.';
      if (t === 'nolib') return "Multiplayer didn't load. Check your connection and refresh.";
      if (t === 'network') return "Can't reach the game server right now. Check your connection and try again.";
      return 'Connection error' + (t ? ' (' + t + ')' : '');
    };
    return R;
  };
})();
