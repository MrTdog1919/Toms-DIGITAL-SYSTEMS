/* CentPilot Smart Home – opt-in, separate from finance, no persistent credentials. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CPSmartHome = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const ENTITY = /^(light|fan|switch)\.[a-z0-9_]{1,100}$/;
  // Fest vordefinierte Aktionen, keine freie Alexa-Texteingabe.
  const ALEXA_ACTIONS=Object.freeze({
    tvOn:'Fernseher einschalten', tvOff:'Fernseher ausschalten',
    tvLouder:'Fernseher lauter', tvQuieter:'Fernseher leiser'
  });
  const ECHO_ID=/^[a-f0-9]{32}$/;
  function echoChoices(rows) {
    if(!Array.isArray(rows))throw new Error('Keine gültige Geräteliste.');
    return rows.filter(d=>d && ECHO_ID.test(d.id) && !d.disabled_by &&
      Array.isArray(d.identifiers) && d.identifiers.some(i=>Array.isArray(i)&&i[0]==='alexa_devices') &&
      /\becho\b/i.test(String(d.model||'')))
      .map(d=>({id:d.id,name:String(d.name_by_user||d.name||d.model||'Echo').slice(0,80)})).slice(0,30);
  }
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
      ...(light && Number.isInteger(a.brightness) && a.brightness>=0 && a.brightness<=255 && Array.isArray(a.supported_color_modes) && a.supported_color_modes.some(m=>['brightness','color_temp','hs','xy','rgb','rgbw','rgbww','white'].includes(m)) ? {level:Math.round(a.brightness*100/255)} : {}),
      ...(fan && (a.supported_features&1) && Number.isInteger(a.percentage) && a.percentage>=0 && a.percentage<=100 ? {level:a.percentage} : {}),
      ...(light && Array.isArray(a.supported_color_modes) && a.supported_color_modes.some(m=>['hs','xy','rgb','rgbw','rgbww'].includes(m)) ? { color:true, rgb:rgb(a.rgb_color)?a.rgb_color.slice():null } : {}),
      ...(fan && Array.isArray(a.preset_modes) ? { presets:[...new Set(a.preset_modes.filter(preset))].slice(0,20), preset:preset(a.preset_mode)?a.preset_mode:null } : {})
    };
  }
  // Only the installed main site can initiate a login. No credentials in storage.
  const clientID = 'https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/';
  const callback = clientID + 'ha-callback.html';
  function privateBase(value) {
    const base = setupOrigin(value.trim(),new URL(clientID).origin);
    const h = new URL(base).hostname;
    if (!/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[789]\d|1[01]\d|12[0-7])\.)\d+(?:\.\d+){1,2}$/.test(h)
        && !/^[a-z0-9][a-z0-9.-]*\.(?:local|home\.arpa|ts\.net)$/.test(h))
      throw new Error('Bitte eine private HTTPS-Adresse verwenden, etwa im Heimnetz oder über Tailscale.');
    return base;
  }
  const oauthAvailable = () => typeof location !== 'undefined' &&
    [clientID,clientID+'index.html'].includes(location.origin+location.pathname) &&
    window===window.top && !!window.crypto?.subtle && !!window.BroadcastChannel;
  const authError = () => new Error('Anmeldung fehlgeschlagen. Server, Netzwerk und Freigabe prüfen.');
  const randomHex = () => Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
  function authorize(base,signal) {
    const state=randomHex(), verifier=randomHex();
    const popup=window.open('about:blank','_blank');
    if (!popup) throw new Error('Anmeldefenster blockiert. Bitte in Safari erlauben.');
    popup.opener=null;
    const channel=new BroadcastChannel('centpilot-ha-'+state);
    return new Promise((resolve,reject)=>{
      let ended=false;
      const timer=setTimeout(()=>end(),180000);
      let closed=false;
      const poll=setInterval(()=>{ if (closed) end(); else closed=popup.closed; },1000);
      function end(code) {
        if (ended) return;
        ended=true;
        clearTimeout(timer); clearInterval(poll); channel.close();
        signal.removeEventListener('abort',cancel);
        try { popup.close(); } catch {}
        if (code) resolve(new URLSearchParams({grant_type:'authorization_code',client_id:clientID,code,code_verifier:verifier}));
        else reject(new Error('Anmeldung abgebrochen oder abgelaufen.'));
      }
      function cancel(){end();}
      signal.addEventListener('abort',cancel,{once:true});
      channel.onmessage=({origin,data})=>{
        if (origin!==location.origin || data?.callback!==callback || data.state!==state ||
            typeof data.code!=='string' || !/^[a-zA-Z0-9._~-]{1,1024}$/.test(data.code)) return end();
        end(data.code);
      };
      crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)).then(bytes=>{
        if (ended) return;
        const challenge=btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
        const params=new URLSearchParams({client_id:clientID,redirect_uri:callback,response_type:'code',state,
          code_challenge:challenge,code_challenge_method:'S256'});
        popup.location.replace(base+'/auth/authorize?'+params);
      }).catch(cancel);
    });
  }
  // HA filters the initial snapshot on the server. Never fall back to get_states.
  function discover(base,token,signal) {
    return new Promise((resolve,reject)=>{
      const ws=new WebSocket(base.replace(/^https:/,'wss:')+'/api/websocket');
      let phase=0;
      const fail=()=>finish(null);
      function finish(rows) {
        signal.removeEventListener('abort',fail);
        ws.onmessage=ws.onerror=ws.onclose=null;
        ws.close();
        if (rows) resolve(rows); else reject(authError());
      }
      signal.addEventListener('abort',fail,{once:true});
      ws.onerror=ws.onclose=fail;
      ws.onmessage=e=>{
        try {
          const m=JSON.parse(e.data);
          if (phase===0 && m.type==='auth_required') {
            phase=1; ws.send(JSON.stringify({type:'auth',access_token:token}));
          } else if (phase===1 && m.type==='auth_ok') {
            phase=2; ws.send(JSON.stringify({id:1,type:'subscribe_entities',include:{domains:['light','switch','fan','todo']}}));
          } else if (phase===2 && m.id===1 && m.type==='result' && m.success) phase=3;
          else if (phase===3 && m.id===1 && m.type==='event' && m.event?.a) {
            const rows=[];
            for (const [id,state] of Object.entries(m.event.a)) {
              if (!ENTITY.test(id) && !/^todo\.[a-z0-9_]{1,100}$/.test(id)) continue;
              const a=state.a || {};
              if (id.startsWith('switch.') && a.device_class!=='outlet') continue;
              rows.push({id,name:String(a.friendly_name||id).slice(0,100)});
            }
            finish(rows);
          } else fail();
        } catch {fail();}
      };
    });
  }
  const demo = () => [{ id: 'light.beispiel_wohnzimmer', name: 'Beispiel-Licht', state: 'on', level:72, color:true, rgb:[255,255,255] }, { id: 'fan.beispiel_luftreiniger', name: 'Beispiel-Luftreiniger', state: 'off', level:40, presets:['auto','low','high'], preset:null }];
  // The token is held solely in an in-memory closure. Never put it in a URL, storage, state backup, log or sync.
  function create({ fetcher = (...args) => fetch(...args), appOrigin = '', timeoutMs = 8000 } = {}) {
    let connection = null;
    let writes = false;
    let inflight = new Set();
    let oauth=null;
    function stopLogin() {
      const flow=oauth;
      oauth=null;
      if (!flow) return;
      flow.controller.abort();
      clearTimeout(flow.timer);
      if (flow.refresh) {
        const body=new URLSearchParams({token:flow.refresh});
        fetcher(flow.base+'/auth/revoke',{method:'POST',body,redirect:'error',cache:'no-store',
          credentials:'omit',referrerPolicy:'no-referrer',keepalive:true}).catch(()=>{});
      }
      flow.refresh=flow.access='';
    }
    function expire() {
      const notify=oauth?.expired;
      disconnect();
      notify?.();
    }
    async function login(url,expired) {
      if (!oauthAvailable() || connection || oauth) throw authError();
      const base=privateBase(url);
      const flow={base,controller:new AbortController(),expired};
      oauth=flow;
      const {signal}=flow.controller;
      let timeout;
      try {
        const body=await authorize(base,signal);
        signal.throwIfAborted();
        timeout=setTimeout(()=>flow.controller.abort(),timeoutMs*2);
        const res=await fetcher(base+'/auth/token',{method:'POST',body,signal,credentials:'omit',
          redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'});
        if (!res.ok) throw authError();
        const result=await res.json();
        signal.throwIfAborted();
        if (typeof result.access_token!=='string'||!result.access_token||!Number.isFinite(result.expires_in)||
            result.expires_in<=0 || result.token_type?.toLowerCase()!=='bearer') throw authError();
        flow.refresh=typeof result.refresh_token==='string'?result.refresh_token:'';
        flow.access=result.access_token;
        flow.until=Date.now()+Math.min(86400,result.expires_in)*1000;
        flow.timer=setTimeout(expire,flow.until-Date.now());
        const rows=await discover(base,flow.access,signal);
        signal.throwIfAborted();
        flow.available=new Set(rows.map(r=>r.id));
        return rows;
      } catch (e) {
        if (oauth===flow) stopLogin();
        throw timeout ? authError() : new Error('Anmeldung abgebrochen oder blockiert. In Safari erneut öffnen.');
      } finally {clearTimeout(timeout);}
    }
    async function select(devices,todo) {
      const flow=oauth;
      if (!flow?.available || connection || flow.until<=Date.now()) throw authError();
      const selected=devices.length ? ids(devices.join(',')) : [];
      if ((!selected.length&&!todo)||selected.some(id=>!flow.available.has(id))||
          (todo && (!todo.startsWith('todo.') || !flow.available.has(todo)))) throw new Error('Bitte Geräte oder eine Liste auswählen.');
      connection={base:flow.base,token:flow.access,ids:selected,flow,todo};
      writes=false;
      return selected.length ? refresh() : [];
    }
    // HA handles EVENT_STATE_CHANGED server-side with an entity_ids filter.
    // Socket payloads are invalidations only. Verify every value via the selected device.
    let stop=null;
    function watch(report) {
      const session=connection;
      if(stop || !session?.flow || !session.ids.length)return;
      let socket, retry, deadline, heartbeat, batch, attempts=0, epoch=0;
      function release(){
        ++epoch;
        clearTimeout(retry);clearTimeout(deadline);clearInterval(heartbeat);clearTimeout(batch);
        if(socket){
          socket.onclose=socket.onerror=socket.onmessage=null;
          socket.close();socket=null;
        }
      }
      stop=()=>{release();stop=null;};
      function open(){
        if(connection!==session)return;
        if(session.flow.until<=Date.now())return expire();
        const generation=++epoch, dirty=new Set();
        let phase=0, ping=1, reading=false, queued=false;
        function lost(){
          if(generation!==epoch)return;
          release();
          const delay=Math.min(30,2**Math.min(5,attempts++));
          retry=setTimeout(open,delay*1000);
          report('Offline · letzter Stand · neuer Versuch in '+delay+' s',[]);
        }
        function queue(){
          if(queued||reading||!dirty.size)return;
          queued=true;
          batch=setTimeout(async()=>{
            queued=false;reading=true;
            const ids=[...dirty];dirty.clear();
            try{
              // A concurrent command or refresh may have issued a newer read.
              const requests=ids.map(id=>read(id,session));
              const versions=ids.map(id=>session.reads.get(id));
              const rows=(await Promise.all(requests)).filter(({id},i)=>session.reads.get(id)===versions[i]);
              if(generation!==epoch)return;
              attempts=0;
              report('Live',rows);
              reading=false;queue();
            }catch{lost();}
          },120);
        }
        report(attempts?'Verbinde erneut …':'Verbinde …',[]);
        try{socket=new WebSocket(session.base.replace(/^https:/,'wss:')+'/api/websocket');}
        catch{return lost();}
        const send=m=>socket.send(JSON.stringify(m));
        socket.onerror=socket.onclose=lost;
        deadline=setTimeout(lost,12000);
        socket.onmessage=event=>{
          if(generation!==epoch)return;
          try{
            const m=JSON.parse(event.data);
            if(m.type==='auth_invalid')return expire();
            if(!phase&&m.type==='auth_required'){
              phase++;send({type:'auth',access_token:session.token});
            }else if(phase===1&&m.type==='auth_ok'){
              phase++;send({id:1,type:'subscribe_entities',entity_ids:session.ids});
            }else if(phase===2&&m.type==='result'&&m.id===1&&m.success===true)phase++;
            else if(phase>=3&&m.id===1&&m.type==='event'&&m.event){
              if(phase===3){
                phase++;clearTimeout(deadline);
                for(const id of session.ids)dirty.add(id);
                heartbeat=setInterval(()=>{
                  try{send({type:'ping',id:++ping});deadline=setTimeout(lost,10000);}catch{lost();}
                },25000);
              }else{
                const {a={},c={},r=[]}=m.event;
                for(const id of session.ids)if(Object.hasOwn(a,id)||Object.hasOwn(c,id)||r.includes(id))dirty.add(id);
              }
              queue();
            }else if(phase===4&&m.type==='pong'&&m.id===ping)clearTimeout(deadline);
            else lost();
          }catch{lost();}
        };
      }
      open();
    }
    async function setLevel(id,value){
      const session=connection;
      if(!writes||!session?.ids.includes(id)||!Number.isInteger(value)||value<1||value>100)throw new Error('Regler nicht freigegeben.');
      const before=await read(id,session);
      if(before.state!=='on'||before.level===undefined||!writes||session!==connection)throw new Error('Regler nicht verfügbar.');
      const light=id.startsWith('light.');
      await request(session,'/api/services/'+(light?'light/turn_on':'fan/set_percentage'),
        {entity_id:id,...(light?{brightness_pct:value}:{percentage:value})});
      return read(id,session);
    }
    function disconnect() {
      stop?.();
      stopLogin();
      for (const ctl of inflight) ctl.abort();
      inflight = new Set();
      connection = null;
      writes = false;
    }
    async function request(session, path, body) {
      if (session?.flow && session===connection && session.flow.until<=Date.now()) expire();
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
          if (session.flow && response.status===401) expire();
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
      session.reads ??= new Map();
      session.reads.set(id,(session.reads.get(id)||0)+1);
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
      if (!session || session.flow || session.ids.length) throw new Error('Keine Listensitzung verfügbar.');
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
    // Opt-in search; keep only matching Echo display names and IDs, in memory.
    async function discoverEchoes() {
      const session=connection;
      if(!session || !session.ids.length)throw new Error('Bitte zuerst Smart Home verbinden.');
      session.echoes=new Set();session.echo=null;
      const services=await request(session,'/api/services');
      if(!Array.isArray(services)||!services.some(x=>x.domain==='alexa_devices'&&x.services?.send_text_command))
        throw new Error('Alexa Devices ist auf diesem Server nicht verfügbar.');
      const ctl=new AbortController();inflight.add(ctl);
      let ws,timer;
      try {
        const choices=await new Promise((resolve,reject)=>{
          let phase=0,ended=false;
          function finish(value){
            if(ended)return;ended=true;clearTimeout(timer);
            ctl.signal.removeEventListener('abort',fail);
            if(ws){ws.onmessage=ws.onerror=ws.onclose=null;try{ws.close();}catch{}}
            value?resolve(value):reject(new Error('Echo-Auswahl nicht erreichbar. Bitte Verbindung prüfen.'));
          }
          function fail(){finish(null);}
          ctl.signal.addEventListener('abort',fail,{once:true});
          timer=setTimeout(fail,timeoutMs);
          try{ws=new WebSocket(session.base.replace(/^https:/,'wss:')+'/api/websocket');}catch{return fail();}
          ws.onerror=ws.onclose=fail;
          ws.onmessage=e=>{
            try{
              const m=JSON.parse(e.data);
              if(phase===0&&m.type==='auth_required'){phase=1;ws.send(JSON.stringify({type:'auth',access_token:session.token}));}
              else if(phase===1&&m.type==='auth_ok'){phase=2;ws.send(JSON.stringify({id:1,type:'config/device_registry/list'}));}
              else if(phase===2&&m.id===1&&m.type==='result'&&m.success)finish(echoChoices(m.result));
              else fail();
            }catch{fail();}
          };
        });
        if(session!==connection)throw new Error('Verbindung getrennt.');
        session.echoes=new Set(choices.map(d=>d.id));
        return choices;
      }finally{clearTimeout(timer);inflight.delete(ctl);}
    }
    function selectEcho(id){
      if(id===''&&connection){connection.echo=null;return;}
      if(!connection?.echoes?.has(id))throw new Error('Bitte einen gefundenen Echo auswählen.');
      connection.echo=id;
    }
    async function sendAlexa(action){
      const session=connection;
      if(!session||!writes||!session.echoes?.has(session.echo)||!Object.hasOwn(ALEXA_ACTIONS,action))
        throw new Error('Alexa-Aktion nicht freigegeben.');
      if(session.echoBusy)throw new Error('Alexa-Befehl läuft bereits.');
      session.echoBusy=true;
      try{
        await request(session,'/api/services/alexa_devices/send_text_command',{device_id:session.echo,text_command:ALEXA_ACTIONS[action]});
        return {sent:true,confirmed:false};
      }finally{session.echoBusy=false;}
    }
    async function set(id, state) {
      const session = connection;
      if (!session || !writes || !session.ids.includes(id) || !ENTITY.test(id) || !['on', 'off'].includes(state)) throw new Error('Echtsteuerung ist nicht freigegeben oder Gerät ungültig.');
      const before = await read(id, session);
      if (!['on', 'off'].includes(before.state)) throw new Error('Gerät ist aktuell nicht erreichbar.');
      if (before.state === state) return before;
      await request(session, '/api/services/' + id.split('.')[0] + '/turn_' + state, { entity_id: id });
      // A service acknowledgement can precede the actual device transition.
      // Retry only GET, never the command. Stop on disconnect or unavailable.
      let actual=await read(id,session);
      for(const delay of [300,700,1400]){
        if(actual.state===state || !['on','off'].includes(actual.state))break;
        await new Promise(done=>setTimeout(done,delay));
        if(connection!==session)throw new Error('Verbindung getrennt.');
        actual=await read(id,session);
      }
      return actual;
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
      if (connection?.flow && entity!==connection.todo) throw new Error('Liste nicht ausgewählt.');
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
    return { discoverEchoes, selectEcho, sendAlexa, watch, pause:()=>stop?.(), setLevel, login, select, hasLogin:()=>!!oauth, checkExpiry:()=>{if(oauth?.until<=Date.now())expire();}, listOrigin: () => connection && !connection.ids.length ? connection.base : null, readSelected, shopping, connect, disconnect, refresh, set, setColor, setPreset, enableWrites, connected: () => !!connection, writesEnabled: () => writes };
  }
  return { ALEXA_ACTIONS, oauthAvailable, origin, ids, create, demo, setupLink, setupFromHash };
});
