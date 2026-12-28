'use strict';
const UMZUG = [
  { id: 'planen', t: 'Planen', s: 'Aufgaben, Termine, Ziele', l: ['lifeos.v1', 'lifeos.plan', 'lifeos.remind'] },
  { id: 'alltag', t: 'Gewohnheiten & Fokus', s: 'Check-ins, Fokuszeiten', k: ['.gewohnheiten', '.fokus'] },
  { id: 'kochen', t: 'Kochen & Einkauf', s: 'Rezepte, Einkaufsliste', k: ['.kochen'] },
  { id: 'wissen', t: 'Notizen', s: 'Pilot-Notizen', k: ['.wissen'] },
  { id: 'ki', t: 'KI', s: 'Chat, Gemerktes, Stimme', k: ['.kichat', '.kigemerkt', '.kiprofil', '.kiwort', '.kiwort.vorlesen', '.stimme'] },
  { id: 'baukasten', t: 'Baukasten', s: 'Threads und Anhänge', k: ['.baukasten'] },
  { id: 'orte', t: 'Verbindungen & Orte', s: 'gewählte Dienste, Wetter-Ort', k: ['.dienste'], fest: true },
  { id: 'aussehen', t: 'Aussehen & Startseite', s: 'Farben, Schrift, Kacheln, Titelbild', k: ['.geraet', '.home', '.mehr', '.titelbild'], fest: true },
];
const UMZUG_GELD = { tx: 'Buchungen', recurring: 'Fixkosten', incomes: 'Einnahmen', debts: 'Schulden', wishlist: 'Wünsche', goals: 'Sparziele' };
// Read-only migration from the retired variants. Never writes to the main app.
const prefix = location.pathname.includes('/freund/') ? 'centpilot.freund.v1' : 'centpilot.dev.v1';
document.getElementById('migration').addEventListener('click', async () => {
  const status = document.getElementById('status');
  try {
    const k={}, l={}, g={};
    for (const b of UMZUG) {
      for (const n of b.k || []) { const raw=localStorage.getItem(prefix+n); if(raw!==null) k[n]=raw; }
      for (const n of b.l || []) { const raw=localStorage.getItem(n); if(raw!==null) l[n]=raw; }
    }
    const s=JSON.parse(localStorage.getItem(prefix)||'{}')||{};
    for(const n of Object.keys(UMZUG_GELD)) g[n]=(Array.isArray(s[n])?s[n]:[]).filter(x=>x&&!x.bankId);
    const p={app:'centpilot',art:'umzug',v:1,at:new Date().toISOString(),k,l,g};
    const token=s.sync&&s.sync.token;
    if(!token&&!confirm('Diese Datei enthält persönliche Daten und ist ohne Sync-Passwort unverschlüsselt. Trotzdem lokal speichern?')) return;
    const blob=new File([JSON.stringify(token?await MP.seal(p,token):p)],'CentPilot-Umzug.json',{type:'application/json'});
    if(navigator.canShare&&navigator.canShare({files:[blob]})&&matchMedia('(pointer:coarse)').matches){try{await navigator.share({files:[blob],title:'CentPilot Umzug'});status.textContent='Datei bereit.';return;}catch(e){if(e.name==='AbortError')return;}}
    const href=URL.createObjectURL(blob), a=document.createElement('a');a.href=href;a.download=blob.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),4000);
    status.textContent='Umzugsdatei gespeichert. Importiere sie bewusst in CentPilot unter Mehr → Daten.';
  }catch(e){status.textContent='Die Datei konnte nicht erstellt werden. Deine Daten bleiben unverändert.';}
});
if('serviceWorker' in navigator&&location.protocol==='https:') navigator.serviceWorker.register('sw.js').catch(()=>{});
