// Le direct YouTube est créé par le serveur lui-même, à chaque live lancé avec « Aussi sur YouTube » :
// public, pas conçu pour les enfants, relié à la clé « HLS » de l'appli, sans toile verticale,
// démarrage et fin automatiques. Plus rien à régler à la main dans YouTube Studio.
// Il faut une seule fois l'accord du compte Google de la chaîne (adresse /yt/connexion).
// Le jeton reçu reste dans le serveur (Tableau) : jamais affiché, jamais écrit dans un journal.
// Sans cet accord, ou si YouTube refuse, on fait comme avant (direct préparé par YouTube Studio).
const CHAINE = 'UC0_n-FT_FMqjcde85-jeLgQ';
const API = 'https://www.googleapis.com/youtube/v3/';
const PORTEE = 'https://www.googleapis.com/auth/youtube';
export const RETOUR = 'https://aslm-live.mikaelgillet81.workers.dev/yt/retour';

const pret = env => !!(String(env.YT_CLIENT_ID || '').trim() && String(env.YT_CLIENT_SECRET || '').trim());

// Page simple rendue après la connexion Google
const page = (titre, texte, ok) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ASLM · YouTube</title>
<body style="font-family:system-ui,sans-serif;background:#0b2a5b;color:#fff;display:grid;place-items:center;min-height:90vh;margin:0;padding:16px;text-align:center">
<div><div style="font-size:48px">${ok ? '✅' : '⚠️'}</div><h1 style="color:#f5c400;font-size:22px">${titre}</h1><p style="max-width:420px;line-height:1.5">${texte}</p></div>`,
  { status: ok ? 200 : 400, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });

// Pages demandées par Google pour l'écran d'autorisation
export const accueil = () => page('ASLM Live', 'Serveur des lives de l’ASLM Volley-Ball (Cannes). Il diffuse les lives filmés par les membres du club et, si un admin le choisit, les envoie aussi sur la chaîne YouTube du club.', true);
export const confidentialite = () => page('Règles de confidentialité – ASLM Live',
  'ASLM Live utilise l’accès YouTube du compte du club pour une seule chose : créer le direct de la chaîne ASLM Volley-Ball au début d’un live et le relier à la clé de flux du club. '
  + 'Il ne lit ni n’enregistre aucune vidéo, aucun commentaire, aucun abonné et aucune donnée personnelle. Le jeton d’accès reste sur le serveur, n’est partagé avec personne '
  + 'et peut être retiré à tout moment dans le compte Google (Sécurité → Applications tierces). Contact : le bureau de l’ASLM Volley-Ball.', true);

// 1) /yt/connexion : envoie vers Google pour donner l'accord (une seule fois)
export async function connexion(env, tableau) {
  if (!pret(env)) return page('Pas encore prêt', 'Il manque YT_CLIENT_ID et YT_CLIENT_SECRET dans Cloudflare.', false);
  const etat = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');
  await tableau(env, 'ytetat', { etat });
  const q = new URLSearchParams({ client_id: env.YT_CLIENT_ID.trim(), redirect_uri: RETOUR, response_type: 'code', scope: PORTEE, access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state: etat });
  return Response.redirect('https://accounts.google.com/o/oauth2/v2/auth?' + q, 302);
}

// 2) /yt/retour : Google revient ici ; on garde le jeton seulement si c'est bien la chaîne du club
export async function retour(env, tableau, u) {
  if (!pret(env)) return page('Pas encore prêt', 'Il manque YT_CLIENT_ID et YT_CLIENT_SECRET dans Cloudflare.', false);
  const code = u.searchParams.get('code') || '', etat = u.searchParams.get('state') || '';
  if (u.searchParams.get('error')) return page('Accord annulé', 'Rien n’a changé. Vous pouvez recommencer quand vous voulez.', false);
  if (!code || !(await tableau(env, 'ytverifie', { etat })).ok) return page('Lien expiré', 'Recommencez depuis le début (adresse /yt/connexion).', false);
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: env.YT_CLIENT_ID.trim(), client_secret: env.YT_CLIENT_SECRET.trim(), redirect_uri: RETOUR, grant_type: 'authorization_code' }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) { console.log('YouTube accord refusé par Google', r.status, j.error || ''); return page('Google a refusé', 'Recommencez. Si ça se répète, prévenez le super admin.', false); }
  if (!j.refresh_token) return page('Accord incomplet', 'Google n’a pas donné d’accord durable. Recommencez depuis /yt/connexion.', false);
  const c = await fetch(API + 'channels?part=id&mine=true', { headers: { Authorization: 'Bearer ' + j.access_token } }).then(x => x.json()).catch(() => ({}));
  const ids = (c.items || []).map(x => x.id);
  if (!ids.includes(CHAINE)) { console.log('YouTube accord : mauvaise chaîne'); return page('Mauvais compte', 'Ce compte Google n’est pas celui de la chaîne ASLM Volley-Ball. Rien n’a été gardé.', false); }
  await tableau(env, 'ytmet', { jeton: j.refresh_token });
  console.log('YouTube accord enregistré pour la chaîne du club');
  return page('C’est fait', 'L’appli crée maintenant elle-même le direct YouTube à chaque live. Vous pouvez fermer cette page.', true);
}

async function jetonAcces(env, tableau) {
  if (!pret(env)) return '';
  const { jeton } = await tableau(env, 'ytjeton', {});
  if (!jeton) return '';
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.YT_CLIENT_ID.trim(), client_secret: env.YT_CLIENT_SECRET.trim(), refresh_token: jeton, grant_type: 'refresh_token' }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) { console.log('YouTube jeton refusé', r.status, j.error || ''); return ''; }
  return j.access_token;
}

async function appel(acces, chemin, corps, methode = corps ? 'POST' : 'GET') {
  const r = await fetch(API + chemin, { method: methode, headers: { Authorization: 'Bearer ' + acces, 'Content-Type': 'application/json' }, body: corps ? JSON.stringify(corps) : undefined, signal: AbortSignal.timeout(10000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${chemin.split('?')[0]} ${r.status} ${((j.error || {}).errors || [{}])[0].reason || ''}`);
  return j;
}

const jour = () => new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(' ', ' à ');

// 3) À chaque live YouTube : crée le direct et le relie à la clé de l'appli. Rend son identifiant, ou '' (on fait comme avant).
export async function creeDirect(env, tableau, cle, titre) {
  try {
    const acces = await jetonAcces(env, tableau);
    if (!acces) return '';
    const flux = (await appel(acces, 'liveStreams?part=id,cdn&mine=true&maxResults=50')).items || [];
    const f = flux.find(x => (x.cdn || {}).ingestionInfo && x.cdn.ingestionInfo.streamName === cle);
    if (!f) { console.log('YouTube direct : clé de l’appli introuvable dans la chaîne'); return ''; }
    const b = await appel(acces, 'liveBroadcasts?part=id,snippet,status,contentDetails', {
      snippet: { title: (titre + ' · ' + jour()).slice(0, 100), description: 'Live de l’ASLM Volley-Ball.', scheduledStartTime: new Date().toISOString() },
      status: { privacyStatus: 'public', selfDeclaredMadeForKids: false },
      contentDetails: { enableAutoStart: true, enableAutoStop: true, enableDvr: true, latencyPreference: 'low', monitorStream: { enableMonitorStream: false } }
    });
    await appel(acces, `liveBroadcasts/bind?part=id&id=${b.id}&streamId=${f.id}`, null, 'POST');
    console.log('YouTube direct créé', b.id);
    return b.id;
  } catch (e) { console.log('YouTube direct non créé', e.message); return ''; }
}

// 4) Fin du live : l'enregistrement passe en « Non répertorié ». Il n'apparaît sur la chaîne qu'une fois validé par le club dans YouTube Studio.
export async function cacheReplay(env, tableau, id) {
  try {
    const acces = await jetonAcces(env, tableau);
    if (!acces) return false;
    const v = ((await appel(acces, 'videos?part=status&id=' + encodeURIComponent(id))).items || [])[0];
    if (!v) { console.log('YouTube replay introuvable', id); return false; }
    const s = v.status || {};
    if (s.privacyStatus !== 'public') return true;
    await appel(acces, 'videos?part=status', { id, status: { privacyStatus: 'unlisted', selfDeclaredMadeForKids: false, embeddable: s.embeddable !== false, license: s.license || 'youtube', publicStatsViewable: s.publicStatsViewable !== false } }, 'PUT');
    console.log('YouTube replay non répertorié, à valider', id);
    return true;
  } catch (e) { console.log('YouTube replay pas caché', id, e.message); return false; }
}

// 5) Plusieurs lives en même temps : les places 2 et 3 sur la chaîne ont chacune leur clé, créée une seule fois ici et gardée dans le Tableau.
async function cleEnPlus(env, tableau, n) {
  const g = await tableau(env, 'ytcle', { n }).catch(() => ({}));
  if (g.cle) return g.cle;
  try {
    const acces = await jetonAcces(env, tableau);
    if (!acces) return '';
    const f = await appel(acces, 'liveStreams?part=id,snippet,cdn,contentDetails', { snippet: { title: `ASLM appli ${n} (${n}e live en même temps)` }, cdn: { ingestionType: 'hls', resolution: 'variable', frameRate: 'variable' }, contentDetails: { isReusable: true } });
    const cle = ((f.cdn || {}).ingestionInfo || {}).streamName || '';
    if (cle) { await tableau(env, 'ytmetcle', { n, cle }); console.log(`YouTube clé ${n} créée`); }
    return cle;
  } catch (e) { console.log(`YouTube clé ${n} non créée`, e.message); return ''; }
}
export async function clesEnPlus(env, tableau) {
  const c2 = await cleEnPlus(env, tableau, 2);
  return { 2: c2, 3: c2 ? await cleEnPlus(env, tableau, 3) : '' };
}
