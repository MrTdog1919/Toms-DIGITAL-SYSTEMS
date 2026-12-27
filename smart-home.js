/* CentPilot Smart Home – opt-in, separate from finance, no persistent credentials. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CPSmartHome = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const ENTITY = /^(light|fan|switch)\.[a-z0-9_]{1,100}$/;
  const SAFE_STATES = new Set(['on', 'off', 'unavailable', 'unknown']);
  function origin(value, appOrigin) {
    let url;
    try { url = new URL(String(value).trim()); } catch (_) { throw new Error('Bitte eine gültige HTTPS-Adresse eingeben.'); }
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/' || url.origin === appOrigin) {
      throw new Error('Nur eine separate, vertrauenswürdige HTTPS-Adresse von Home Assistant ohne Pfad, Passwort oder Parameter ist erlaubt.');
    }
    return url.origin;
  }
  // Accept a single bare HTTPS origin, never a URL containing credentials or a path.
  function setupOrigin(value, appOrigin) {
    if (typeof value !== 'string' || !/^https:\/\/[a-z0-9.-]+(?::[0-9]{1,5})?\/?$/i.test(value))
      throw new Error('Nur die HTTPS-Serveradresse ohne Pfad oder Zugangsdaten verwenden.');
    const base = origin(value, appOrigin);
    if (base !== value.toLowerCase().replace(/\/$/, '').replace(/:443$/, ''))
      throw new Error('Bitte die vollständige Serveradresse prüfen.');
    return base;
  }
  function setupLink(value, appURL) {
    const app = new URL(appURL);
    if (app.protocol !== 'https:' && !(app.protocol === 'http:' && ['localhost','127.0.0.1'].includes(app.hostname))) throw new Error('Link in der Web-App erstellen.');
    return app.origin + app.pathname + '#mehr/smarthome?ha=' + encodeURIComponent(setupOrigin(value, app.origin));
  }
  function setupFromHash(hash, appOrigin) {
    const match = /^#mehr\/smarthome\?ha=([^&#?]+)$/.exec(hash);
    if (!match) throw new Error('Ungültiger Einrichtungslink.');
    return setupOrigin(decodeURIComponent(match[1]), appOrigin);
  }
  function ids(value) {
    const entries = [...new Set(String(value).split(/[\s,;]+/).filter(Boolean))];
    if (!entries.length || entries.length > 20 || entries.some(e => !ENTITY.test(e))) throw new Error('Bitte 1–20 Entitäten mit light., fan. oder switch. eingeben.');
    return entries;
  }
  const safeState = value => SAFE_STATES.has(value) ? value : 'unknown';
  const rgb = v => Array.isArray(v) && v.length===3 && v.every(n=>Number.isInteger(n) && n>=0 && n<=255);
  const preset = v => typeof v==='string' && v.length>0 && v.length<=80;
  function mapState(id, value) {
    const a=value?.attributes || {}, light=id.startsWith('light.'), fan=id.startsWith('fan.');
    return { id,name:String(a.friendly_name || id).slice(0,100),state:safeState(value?.state),
      ...(light && Array.isArray(a.supported_color_modes) && a.supported_color_modes.some(m=>['hs','xy','rgb','rgbw','rgbww'].includes(m)) ? { color:true, rgb:rgb(a.rgb_color)?a.rgb_color.slice():null } : {}),
      ...(fan && Array.isArray(a.preset_modes) ? { presets:[...new Set(a.preset_modes.filter(preset))].slice(0,20), preset:preset(a.preset_mode)?a.preset_mode:null } : {})
    };
  }
  const demo = () => [{ id: 'light.beispiel_wohnzimmer', name: 'Beispiel-Licht', state: 'on', color:true, rgb:[255,255,255] }, { id: 'fan.beispiel_luftreiniger', name: 'Beispiel-Luftreiniger', state: 'off', presets:['auto','low','high'], preset:null }];
  // The token is held solely in an in-memory closure. Never put it in a URL, storage, state backup, log or sync.
  function create({ fetcher = (...args) => fetch(...args), appOrigin = '', timeoutMs = 8000 } = {}) {
    let connection = null;
    let writes = false;
    let inflight = new Set();
    function disconnect() {
      for (const ctl of inflight) ctl.abort();
      inflight = new Set();
      connection = null;
      writes = false;
    }
    async function request(session, path, body) {
      if (session !== connection) throw new Error('Verbindung getrennt.');
      const ctl = new AbortController(); inflight.add(ctl);
      const handle = setTimeout(() => ctl.abort(), timeoutMs);
      try {
        let response;
        try {
          response = await fetcher(session.base + path, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + session.token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: ctl.signal });
        } catch (_) { throw new Error('Home Assistant nicht erreichbar. HTTPS, Netzwerk und CORS prüfen.'); }
        if (session !== connection) throw new Error('Verbindung getrennt.');
        if (!response.ok) {
          if (response.status === 401 || response.status === 403) throw Object.assign(new Error('Zugriff abgelehnt. Token oder Geräteberechtigung prüfen.'), {auth:true});
          if (response.status === 404) throw new Error('Entität oder Dienst nicht gefunden.');
          throw new Error('Home Assistant meldet einen Fehler (' + response.status + ').');
        }
        if (body && path !== '/api/services/todo/get_items?return_response') return; // service responses can include unrelated state changes; never read/cache them
        try { const data = await response.json(); if (session !== connection) throw new Error(); return data; }
        catch (_) { throw new Error('Keine gültige Home-Assistant-Antwort.'); }
      } finally { clearTimeout(handle); inflight.delete(ctl); }
    }
    async function read(id, session = connection) {
      if (!session || !session.ids.includes(id)) throw new Error('Entität nicht ausgewählt.');
      const data = await request(session, '/api/states/' + encodeURIComponent(id));
      if (data?.entity_id !== id) throw new Error('Unerwartete Geräteantwort.');
      return mapState(id, data);
    }
    async function refresh() {
      const session = connection;
      if (!session) throw new Error('Nicht verbunden.');
      const results = await Promise.allSettled(session.ids.map(id => read(id, session)));
      if (session !== connection) throw new Error('Verbindung getrennt.');
      return results.map((r, i) => r.status === 'fulfilled' ? r.value : { id: session.ids[i], name: session.ids[i], state: 'unavailable', error: r.reason.message });
    }
    async function connect({ url, token, entities }) {
      disconnect();
      const base = origin(url, appOrigin), selected = ids(entities);
      if (typeof token !== 'string' || !token.trim() || /\s/.test(token.trim())) throw new Error('Bitte einen gültigen Zugangstoken eingeben.');
      const session = { base, token: token.trim(), ids: selected };
      connection = session;
      try {
        const result = await refresh();
        if (!result.some(e => !e.error)) throw new Error(result[0]?.error || 'Keine Entität erreichbar.');
        return result;
      } catch (e) { if (connection === session) disconnect(); throw e; }
    }
    // Explicitly extend a list-only session on its original server. No device writes.
    async function readSelected(entities) {
      const session = connection;
      if (!session || session.ids.length) throw new Error('Keine Listensitzung verfügbar.');
      const selected = ids(entities);
      session.ids = selected;
      writes = false;
      try {
        const result = await refresh();
        if (!result.some(e=>!e.error)) throw new Error(result[0]?.error || 'Keine Entität erreichbar.');
        return result;
      } catch (e) {
        session.ids = [];
        throw e;
      }
    }
    function enableWrites() { if (!connection) throw new Error('Nicht verbunden.'); writes = true; }
    async function set(id, state) {
      const session = connection;
      if (!session || !writes || !session.ids.includes(id) || !ENTITY.test(id) || !['on', 'off'].includes(state)) throw new Error('Echtsteuerung ist nicht freigegeben oder Gerät ungültig.');
      const before = await read(id, session);
      if (!['on', 'off'].includes(before.state)) throw new Error('Gerät ist aktuell nicht erreichbar.');
      if (before.state === state) return before;
      await request(session, '/api/services/' + id.split('.')[0] + '/turn_' + state, { entity_id: id });
      // Do not report a physical change unless the state can be retrieved again.
      return read(id, session);
    }
    async function setColor(id, color) {
      const session=connection;
      if(!session || !writes || !session.ids.includes(id) || !id.startsWith('light.') || !rgb(color)) throw new Error('Farbsteuerung nicht freigegeben oder Farbe ungültig.');
      const before=await read(id,session);
      if(!before.color || !['on','off'].includes(before.state)) throw new Error('Diese Leuchte meldet keine verfügbare Farbsteuerung.');
      await request(session,'/api/services/light/turn_on',{entity_id:id,rgb_color:color.slice()});
      return read(id,session);
    }
    async function setPreset(id, mode) {
      const session=connection;
      if(!session || !writes || !session.ids.includes(id) || !id.startsWith('fan.') || !preset(mode)) throw new Error('Modus-Steuerung nicht freigegeben oder Modus ungültig.');
      const before=await read(id,session);
      if(before.state!=='on' || !before.presets?.includes(mode)) throw new Error('Bitte erst einschalten und einen verfügbaren Modus wählen.');
      await request(session,'/api/services/fan/set_preset_mode',{entity_id:id,preset_mode:mode});
      return read(id,session);
    }
    // A list-only connection never queries devices. A shared session keeps its
    // original device permissions, independently of this list's write grant.
    function shopping({ entity, url, token }) {
      if (!/^todo\.[a-z0-9_]{1,100}$/.test(entity) || typeof entity !== 'string') throw new Error('Bitte genau eine todo.-Entität auswählen.');
      const own = !connection;
      if (own) {
        const base = origin(url, appOrigin);
        if (typeof token !== 'string' || !token.trim() || /\s/.test(token.trim())) throw new Error('HA-Zugangstoken fehlt.');
        connection = {base, token: token.trim(), ids: []};
      }
      const session = connection;
      let active = true, allowed = false, busy = false, items = null;
      const connected = () => active && session === connection;
      const close = () => {
        if (own && connected() && !session.ids.length) disconnect();
        active = allowed = false;
        items = null;
      };
      const check = () => { if (!connected()) throw new Error('Liste getrennt.'); };
      const key = s => s.trim().replace(/\s+/g,' ').normalize().toLocaleLowerCase('de');
      async function readList() {
        check();
        const result = await request(session, '/api/services/todo/get_items?return_response', {entity_id:entity});
        check();
        const rows = result?.service_response?.[entity]?.items;
        if (!Array.isArray(rows) || !rows.every(r => typeof r?.summary === 'string' && typeof r.uid === 'string' && r.uid &&
          ['needs_action','completed'].includes(r.status)) || new Set(rows.map(r=>r.uid)).size !== rows.length)
          throw new Error('Ungültige Listenantwort. Bitte Entität prüfen.');
        items = rows.map(r=>({uid:r.uid, name:r.summary, done:r.status==='completed'}));
      }
      async function run(action, value) {
        check();
        if (busy) throw new Error('Aktualisierung läuft.');
        busy = true;
        try {
          if (action) {
            if (!allowed || !items) throw new Error('Erst aktualisieren und Schreiben freigeben.');
            const add = action === 'add';
            if (add && (!value.trim() || value.length > 150)) throw new Error('Bitte einen Artikel eingeben.');
            await readList();
            check();
            if (add && items.some(i=>!i.done && key(i.name)===key(value))) throw new Error('Schon auf der Liste.');
            if (!add && !items.some(i=>i.uid===value && !i.done)) throw new Error('Artikel nicht mehr offen.');
            items = null;
            await request(session, '/api/services/todo/' + (add ? 'add_item' : 'update_item'),
              {entity_id:entity,item:add ? value.trim() : value,...(add ? {} : {status:'completed'})});
            await readList();
            if (!items.some(i=>add ? !i.done && key(i.name)===key(value) : i.uid===value && i.done))
              throw new Error('Änderung noch nicht bestätigt. Bitte aktualisieren.');
          } else await readList();
          return items.map(i=>({...i}));
        } catch (err) {
          items = null;
          if (err.auth) close();
          throw err;
        } finally { busy = false; }
      }
      return { connected, close, entity, allow:()=>{check(); allowed=true;}, writable:()=>connected() && allowed,
        read:()=>run(), add:name=>run('add',name), complete:uid=>run('complete',uid) };
    }
    return { listOrigin: () => connection && !connection.ids.length ? connection.base : null, readSelected, shopping, connect, disconnect, refresh, set, setColor, setPreset, enableWrites, connected: () => !!connection, writesEnabled: () => writes };
  }
  return { origin, ids, create, demo, setupLink, setupFromHash };
});
