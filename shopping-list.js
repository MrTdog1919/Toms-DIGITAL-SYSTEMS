/* CentPilot: separate, voluntary list-only adapter. No device controls or device state requests. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.CPShoppingList=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  function origin(value, appOrigin) {
    let url;
    try { url = new URL(String(value).trim()); } catch (_) { throw new Error('Bitte eine gültige HTTPS-Adresse eingeben.'); }
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/' || url.origin === appOrigin) {
      throw new Error('Nur eine separate, vertrauenswürdige HTTPS-Adresse von Home Assistant ohne Pfad, Passwort oder Parameter ist erlaubt.');
    }
    return url.origin;
  }
  function create({fetcher=(...args)=>fetch(...args), appOrigin='', timeoutMs=8000}={}){
    let connection=null;
    const inflight=new Set();
    function disconnect(){
      for(const ctl of inflight)ctl.abort();
      inflight.clear();
      if(connection)connection.token='';
      connection=null;
    }
    async function request(session, path, body) {
      if (session !== connection || !body || !['/api/services/todo/get_items?return_response','/api/services/todo/add_item','/api/services/todo/update_item'].includes(path)) throw new Error('Listenverbindung getrennt oder Aktion nicht erlaubt.');
      const ctl = new AbortController(); inflight.add(ctl);
      const handle = setTimeout(() => ctl.abort(), timeoutMs);
      try {
        let response;
        try {
          response = await fetcher(session.base + path, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + session.token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: ctl.signal });
        } catch (_) { throw new Error('Home Assistant nicht erreichbar. HTTPS, Netzwerk und CORS prüfen.'); }
        if (session !== connection) throw new Error('Verbindung getrennt.');
        if (!response.ok) {
          if (response.status === 401 || response.status === 403) throw Object.assign(new Error('Zugriff abgelehnt. Token oder Listenberechtigung prüfen.'), {auth:true});
          if (response.status === 404) throw new Error('Entität oder Dienst nicht gefunden.');
          throw new Error('Home Assistant meldet einen Fehler (' + response.status + ').');
        }
        if (body && path !== '/api/services/todo/get_items?return_response') return; // service responses can include unrelated state changes; never read/cache them
        try { const data = await response.json(); if (session !== connection) throw new Error(); return data; }
        catch (_) { throw new Error('Keine gültige Home-Assistant-Antwort.'); }
      } finally { clearTimeout(handle); inflight.delete(ctl); }
    }
    function shopping({ entity, url, token }) {
      if (!/^todo\.[a-z0-9_]{1,100}$/.test(entity) || typeof entity !== 'string') throw new Error('Bitte genau eine todo.-Entität auswählen.');
      if (connection) throw new Error('Bestehende Liste zuerst trennen.');
      {
        const base = origin(url, appOrigin);
        if (typeof token !== 'string' || !token.trim() || /\s/.test(token.trim())) throw new Error('HA-Zugangstoken fehlt.');
        connection = {base, token: token.trim(), entity};
      }
      const session = connection;
      let active = true, allowed = false, busy = false, items = null;
      const connected = () => active && session === connection;
      const close = () => {
        if (connected()) disconnect();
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
    return Object.freeze({shopping});
  }
  return Object.freeze({create});
});
