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
          if (response.status === 401 || response.status === 403) throw new Error('Zugriff abgelehnt. Token oder Geräteberechtigung prüfen.');
          if (response.status === 404) throw new Error('Entität oder Dienst nicht gefunden.');
          throw new Error('Home Assistant meldet einen Fehler (' + response.status + ').');
        }
        if (body) return; // service responses can include unrelated state changes; never read/cache them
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
    return { connect, disconnect, refresh, set, setColor, setPreset, enableWrites, connected: () => !!connection, writesEnabled: () => writes };
  }
  return { origin, ids, create, demo };
});
