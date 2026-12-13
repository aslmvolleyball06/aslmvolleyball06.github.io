// Réveil du Planning ASLM Volley, à coller dans un Worker Cloudflare (voir cloudflare/LISEZ-MOI.md).
// Réglages du Worker : déclencheur cron « * * * * * » et secret GITHUB_TOKEN.
//
// GitHub lance ses tâches programmées avec des heures de retard. Ce programme tourne chaque minute et lance
// les mêmes tâches tout de suite. Il n'envoie rien lui-même et ne connaît pas la clé Firebase :
//   - annonce d'un admin en attente  -> « Annonces en notification » (annonce-push.yml)
//   - matin, lendemain de match      -> « Mise à jour FFVB » (maj-ffvb.yml)
const DEPOT = 'https://api.github.com/repos/aslmvolleyball06/aslmvolleyball06.github.io/actions/workflows/';
const CONFIG = 'https://firestore.googleapis.com/v1/projects/aslm-volley/databases/(default)/documents/config/';
const VALABLE = 12 * 3600e3; // comme scripts/annonce.py : une demande plus vieille n'est plus envoyée
const ESSAIS = 3;            // après 3 lancements pour la même annonce, on arrête d'insister

// Heures de Paris, jours : 1 = lundi … 7 = dimanche
const FFVB = [
  { h: '07:45', jours: [2, 3, 5], poules: 'APA' },    // ASLM 1
  { h: '08:15', jours: [3, 4, 5, 6], poules: 'HPB' }, // ASLM 2 et 3
];

function paris(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(ms).map(x => [x.type, x.value]));
  return { jour: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday) + 1, h: `${p.hour}:${p.minute}` };
}

async function lire(doc) {
  const r = await fetch(CONFIG + doc);
  if (r.status === 404) return {};
  if (!r.ok) throw new Error(`Firestore ${doc} : ${r.status}`);
  return Object.fromEntries(Object.entries((await r.json()).fields || {}).map(([k, v]) => [k, Object.values(v)[0]]));
}

const github = (env, chemin, options = {}) => fetch(DEPOT + chemin, {
  ...options,
  headers: {
    Authorization: `Bearer ${String(env.GITHUB_TOKEN || '').replace(/\W/g, '')}`, // un jeton GitHub n'a que lettres, chiffres et _ : on enlève espaces et caractères invisibles collés avec
    Accept: 'application/vnd.github+json',
    'User-Agent': 'planning-volley-worker',
  },
});

async function lancer(env, fichier, inputs) {
  const demande = () => github(env, `${fichier}/dispatches`, { method: 'POST', body: JSON.stringify({ ref: 'main', ...(inputs && { inputs }) }) });
  let r = await demande();
  // GitHub désactive les tâches programmées d'un dépôt resté 60 jours sans changement (l'été) : on réactive
  if (r.status === 403 || r.status === 422) {
    await github(env, `${fichier}/enable`, { method: 'PUT' });
    r = await demande();
  }
  if (!r.ok) throw new Error(`GitHub ${fichier} : ${r.status} ${(await r.text()).slice(0, 200)}`);
  console.log(`Lancé : ${fichier}`);
}

async function annonce(env, ms) {
  const a = await lire('annonce');
  if (!a.push || !String(a.txt || '').trim() || ms - Date.parse(a.t) > VALABLE) return;
  if ((await lire('push')).id === a.push) return; // déjà envoyée
  const r = await github(env, 'annonce-push.yml/runs?per_page=5');
  if (!r.ok) throw new Error(`GitHub : ${r.status} (jeton expiré ?)`);
  const depuis = ((await r.json()).workflow_runs || []).filter(x => Date.parse(x.created_at) >= Date.parse(a.t) - 1000);
  if (depuis.some(x => x.status !== 'completed')) return; // en route
  if (depuis.length >= ESSAIS) throw new Error('Annonce non envoyée après 3 essais, voir Actions sur GitHub');
  await lancer(env, 'annonce-push.yml');
}

async function minute(env, ms) {
  const { jour, h } = paris(ms), taches = [];
  if (h >= '07:00' && h < '23:00') taches.push(annonce(env, ms)); // pas de notification la nuit
  for (const f of FFVB) if (f.h === h && f.jours.includes(jour)) taches.push(lancer(env, 'maj-ffvb.yml', { poules: f.poules }));
  const rates = (await Promise.allSettled(taches)).filter(x => x.status === 'rejected');
  if (rates.length) throw new Error(rates.map(x => x.reason.message).join(' | '));
}

export default {
  async scheduled(event, env) { await minute(env, event.scheduledTime); },
  fetch: () => new Response('Réveil du Planning ASLM Volley', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }),
};
