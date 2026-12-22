// Serveur des lives du Planning ASLM Volley (Cloudflare, offre gratuite, sans carte bancaire).
// Le téléphone qui filme envoie image et son par petits paquets à une « Salle »,
// qui les renvoie à ceux qui regardent. Rien n'est enregistré ici.
// Au choix de l'admin qui filme, le live part aussi sur la chaîne YouTube du club (youtube.js).
// Filmer : joueurs inscrits (fiche Firebase). Seuls la personne qui filme et le super admin peuvent arrêter
// un live ; il peut être relancé tout de suite, sans blocage. La personne qui filme garde la main sur le score,
// et c'est elle qui accepte ou refuse qu'un autre joueur tienne le score.
import { Relais, cleYoutube } from './youtube.js';
import { connexion, retour, creeDirect, cacheReplay, clesEnPlus, accueil, confidentialite } from './ytapi.js';

const APPLI = 'https://aslmvolleyball06.github.io';
const PROJET = 'aslm-volley';
const FICHES = `https://firestore.googleapis.com/v1/projects/${PROJET}/databases/(default)/documents/`;
const CLES = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const MAX_LIVES = 4;                 // en même temps
const MAX_SPECTATEURS = 100;         // par live
const DUREE = 3 * 3600e3;            // un live s'arrête au bout de 3 heures
const SILENCE = 120e3;               // toujours connecté mais plus aucune image (appli en arrière-plan) : le live se ferme
const ABSENCE = 60e3;                // sans nouvelles de la personne qui filme (appli fermée d'un coup, réseau coupé) : le live se ferme
const PRESENCE = 100e3;              // appli ouverte : nouvelles toutes les 60 secondes au plus
const JOURS = 60, NB_STATS = 60;      // statistiques gardées : 60 jours de connexions, 60 derniers lives (chiffres seulement)
const REFUS = 60e3;                  // demande de score refusée : nouvelle demande possible après 1 minute

const EMOJIS = 8;                    // nombre d'emojis proposés dans live.js
// Messages : une ligne, sans lien ni insulte évidente (les personnes qui filment et les admins peuvent aussi supprimer)
const GROS = /\b(putes?|putains?|salopes?|salauds?|connards?|connasses?|encules?|enfoires?|batards?|pd|pedes?|tapettes?|gouines?|negres?|negros?|bougnoules?|bicots?|youpins?|chintoks?|fdp|ntm|ta gueule|nique|niquer|nazis?|bites?|couilles?|chattes?|porno|sexe|suicide)\b/;
const propre = (x, max) => [...String(x ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069]/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('').trim();
const deplace = x => { const s = x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); return GROS.test(s) || /https?:|www\.|\b[\w-]+\.(com|fr|net|org|io|me|tv|gg|ru|xyz|link|ly)\b/.test(s); };
const panne = t => Object.assign(Error(t), { clair: true });
const b64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const lis = s => JSON.parse(new TextDecoder().decode(b64(s)));

// Connexion Firebase du téléphone : signature de Google vérifiée, on en tire l'identifiant
let cles = {}, clesLe = 0;
async function identifie(jeton) {
  const non = () => panne('Connexion à vérifier : fermez puis rouvrez l’appli.');
  const p = String(jeton || '').split('.');
  if (p.length !== 3 || jeton.length > 4000) throw non();
  let tete, c;
  try { tete = lis(p[0]); c = lis(p[1]); } catch (e) { throw non(); }
  const t = Date.now() / 1000;
  if (tete.alg !== 'RS256' || c.aud !== PROJET || c.iss !== 'https://securetoken.google.com/' + PROJET || !(c.exp > t) || !(c.iat < t + 300) || !/^[\w-]{1,128}$/.test(c.sub)) throw non();
  if (!cles[tete.kid] || Date.now() - clesLe > 3600e3) {
    const r = await fetch(CLES);
    if (!r.ok) throw panne('Vérification impossible, réessayez dans un instant.');
    cles = Object.fromEntries((await r.json()).keys.map(k => [k.kid, k])); clesLe = Date.now();
  }
  if (!Object.hasOwn(cles, tete.kid)) throw non();
  const k = await crypto.subtle.importKey('jwk', cles[tete.kid], { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', k, b64(p[2]), new TextEncoder().encode(p[0] + '.' + p[1]))) throw non();
  return c.sub;
}
// Joueur inscrit = fiche avec un pseudo et la charte acceptée
async function joueur(uid) {
  const r = await fetch(FICHES + 'pres/' + uid);
  if (r.status !== 200 && r.status !== 404) throw panne('Vérification impossible, réessayez dans un instant.');
  const f = r.status === 200 ? (await r.json()).fields || {} : {};
  const nom = String((f.n || {}).stringValue || '').replace(/\s+/g, ' ').trim().slice(0, 24);
  if (!nom || !(f.ch || {}).stringValue) throw panne('Présentez-vous d’abord dans l’appli (pseudo et équipe).');
  return nom;
}
// Le téléphone ne peut lire que sa propre fiche admin ; le masque évite de recevoir son contenu
async function estAdmin(uid, jeton, ou = ['supers/', 'admins/']) {
  for (const c of ou) {
    const r = await fetch(FICHES + c + uid + '?mask.fieldPaths=aucun', { headers: { Authorization: 'Bearer ' + jeton } });
    if (r.status === 200) return true;
  }
  return false;
}
const tableau = (env, chemin, corps) => env.TABLEAU.get(env.TABLEAU.idFromName('tableau'), { locationHint: 'weur' })
  .fetch('https://tableau/' + chemin, corps ? { method: 'POST', body: JSON.stringify(corps) } : undefined).then(r => r.json());

// ---------- Liste des lives en cours ----------
export class Tableau {
  constructor(etat) { this.etat = etat; }
  async fetch(req) {
    const x = (await this.etat.storage.get('x')) || { lives: {} }, t = Date.now();
    for (const [i, l] of Object.entries(x.lives)) if (t - l.vu > 2 * 60e3) delete x.lives[i];
    const chemin = new URL(req.url).pathname, rep = o => new Response(JSON.stringify(o));
    const enCours = () => Object.entries(x.lives).map(([id, l]) => ({ id, ev: l.ev, nom: l.nom, nb: l.nb, score: l.score, debut: l.debut, ytb: l.ytb || '', q: l.q || 0 })).sort((a, b) => a.debut - b.debut);
    if (req.method !== 'POST') return rep(enCours());
    const b = await req.json();
    // Accord YouTube (ytapi.js) : jeton gardé ici, jamais renvoyé ailleurs qu'au serveur lui-même
    if (chemin === '/ytetat') { await this.etat.storage.put('ytetat', { etat: String(b.etat || ''), t }); return rep({ ok: 1 }); }
    if (chemin === '/ytverifie') { const e = await this.etat.storage.get('ytetat'); await this.etat.storage.delete('ytetat');
      return rep({ ok: !!e && /^[0-9a-f]{32}$/.test(b.etat || '') && e.etat === b.etat && t - e.t < 600e3 }); }
    if (chemin === '/ytmet') { await this.etat.storage.put('ytjeton', String(b.jeton || '')); return rep({ ok: 1 }); }
    if (chemin === '/ytjeton') return rep({ jeton: (await this.etat.storage.get('ytjeton')) || '' });
    // 2e et 3e clés YouTube, créées par le serveur : jusqu'à 3 lives en même temps sur la chaîne
    const n = b.n === 3 ? 3 : 2;
    if (chemin === '/ytmetcle') { await this.etat.storage.put('ytcle' + n, String(b.cle || '')); return rep({ ok: 1 }); }
    if (chemin === '/ytcle') return rep({ cle: (await this.etat.storage.get('ytcle' + n)) || '' });
    if (chemin === '/stat') { const l = (await this.etat.storage.get('stats')) || []; l.push(b); await this.etat.storage.put('stats', l.slice(-NB_STATS)); return rep({ ok: 1 }); }
    if (chemin === '/stats') {
      const j = (await this.etat.storage.get('jours')) || {};
      return rep({ jours: Object.entries(j).map(([d, x]) => ({ d, pic: x.pic || 0, appareils: x.nv || 0, inscrits: (x.u || []).length + (x.nu || 0) })).sort((a, b) => b.d < a.d ? -1 : 1), lives: ((await this.etat.storage.get('stats')) || []).slice().reverse() });
    }
    if (chemin === '/qui') return rep(Object.entries((await this.etat.storage.get('en')) || {}).filter(([, x]) => t - x.t < PRESENCE).map(([i, x]) => ({ i, u: x.u || '' })));
    // Actualiser tous les téléphones : chaque appli ouverte le voit à son prochain signe de vie
    if (chemin === '/actualise') { await this.etat.storage.put('maj', t); return rep({ ok: 1, maj: t }); }
    // Déconnecter : ces ouvertures de l'appli reçoivent « dehors » à leur prochain signe de vie
    if (chemin === '/sors') {
      const en = (await this.etat.storage.get('en')) || {}, hors = (await this.etat.storage.get('hors')) || {};
      for (const [i, q] of Object.entries(hors)) if (t - q > 12 * 3600e3) delete hors[i];
      for (const i of b.l) { delete en[i]; hors[i] = t; }
      await this.etat.storage.put('en', en); await this.etat.storage.put('hors', hors);
      return rep({ ok: 1 });
    }
    // Nombre d'applis ouvertes : un numéro au hasard par ouverture, oublié au bout de 100 secondes sans nouvelles
    if (chemin === '/etat' || chemin === '/parti') {
      const en = (await this.etat.storage.get('en')) || {};
      if (((await this.etat.storage.get('hors')) || {})[b.i]) return rep({ lives: [], enligne: 0, dehors: 1 });
      for (const [i, x] of Object.entries(en)) if (!(t - x.t < PRESENCE)) delete en[i];
      if (chemin === '/parti') delete en[b.i]; else if (en[b.i] || Object.keys(en).length < 1000) en[b.i] = { t, u: b.u || (en[b.i] || {}).u || '' };
      await this.etat.storage.put('en', en);
      if (chemin === '/etat') await this.jour(b, Object.keys(en).length, t);
      return rep({ lives: enCours(), enligne: Object.keys(en).length, connu: !!(en[b.i] || {}).u, maj: (await this.etat.storage.get('maj')) || 0 });
    }
    // yt : place sur la chaîne (1, 2 ou 3), gardée telle quelle à chaque signe de vie
    let non = '', remplace = [], yt = [1, 2, 3].includes(b.yt) ? b.yt : 0;
    if (chemin === '/ouvre') {
      // La même personne relance un live (appli rechargée…) : le nouveau remplace l'ancien
      const sien = Object.entries(x.lives).filter(([i, l]) => i !== b.id && l.uid === b.uid).map(e => e[0]);
      const autres = Object.entries(x.lives).filter(([i, l]) => i !== b.id && l.uid !== b.uid).map(e => e[1]);
      const meme = b.ev[0] === 'm' && autres.find(l => l.ev === b.ev);
      if (meme) non = `${meme.nom} filme déjà ce match.`;
      else if (autres.length >= MAX_LIVES) non = 'Il y a déjà trop de lives en même temps.';
      // Trois places sur la chaîne : la clé de Cloudflare (1), puis les clés créées par le serveur (2, 3). Un live garde sa place s'il redémarre.
      if (yt) { const deja = (x.lives[b.id] || {}).yt, pris = autres.map(l => l.yt), places = [1, ...(Array.isArray(b.places) ? b.places : [])];
        yt = deja && places.includes(deja) && !pris.includes(deja) ? deja : places.find(p => !pris.includes(p)) || 0; }
      if (!non) { remplace = sien; for (const i of sien) delete x.lives[i]; }
    }
    if (chemin === '/ferme') delete x.lives[b.id];
    else if (!non) x.lives[b.id] = { ev: b.ev, nom: b.nom, uid: b.uid, yt, ytb: /^[\w-]{11}$/.test(b.ytb || '') ? b.ytb : '', q: [1, 2, 3].includes(b.q) ? b.q : 0, nb: b.nb || 0, score: b.score || null, debut: b.debut, vu: t };
    await this.etat.storage.put('x', x);
    return rep({ non, remplace, yt });
  }
  // Connexions du jour : le plus de personnes en même temps, le nombre d'appareils et d'inscrits différents (heure de Paris)
  async jour(b, n, t) {
    const d = new Date(t).toLocaleDateString('fr-CA', { timeZone: 'Europe/Paris' }), J = (await this.etat.storage.get('jours')) || {};
    const x = J[d] || (J[d] = { pic: 0, v: [], u: [], nv: 0, nu: 0 });
    let neuf = n > x.pic; if (neuf) x.pic = n;
    const a = b.a || b.i;
    if (x.v && !x.v.includes(a)) { x.nv++; neuf = true; if (x.v.length < 3000) x.v.push(a); }
    if (b.u && x.u && !x.u.includes(b.u)) { neuf = true; if (x.u.length < 1000) x.u.push(b.u); else x.nu++; }
    if (!neuf) return;
    for (const k of Object.keys(J)) if (k !== d) { delete J[k].v; if (J[k].u) { J[k].nu = (J[k].nu || 0) + J[k].u.length; delete J[k].u; } }
    for (const k of Object.keys(J).sort().slice(0, -JOURS)) delete J[k];
    await this.etat.storage.put('jours', J);
  }
}

// ---------- Une salle = un live ----------
export class Salle {
  constructor(etat, env) { this.etat = etat; this.env = env; this.groupe = []; this.vus = new Map(); this.heure = 0; this.signe = 0; this.garde = 0; this.info = null; this.mots = []; this.bloques = new Set(); this.rythme = new WeakMap(); this.num = 0; this.ferme = false; this.demandes = new Map(); this.refus = new Map(); }
  async lisInfo() {
    if (!this.info) { this.info = (await this.etat.storage.get('salle')) || null; if (this.info) { this.ferme = !!this.info.ferme; this.bloques = new Set(this.info.bloques || []); } }
    return this.info;
  }
  // Chiffres du live (sans noms) : gardés avec la salle, envoyés au tableau à la fin
  st() { const i = this.info; if (!i) return {}; if (!i.st) i.st = { pic: 0, entrees: 0, u: [], mots: 0, emojis: 0, coupures: 0, der: 0 }; return i.st; }
  async gardeRegles() { const i = await this.lisInfo(); if (i && !i.fini) await this.gardeInfo({ ...i, ferme: this.ferme, bloques: [...this.bloques].slice(-200) }); }
  async gardeInfo(i) { this.info = i; await this.etat.storage.put('salle', i); }
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/remplace') { await this.finit('Le live a été relancé.', url.searchParams.get('vers')); return new Response('{}'); }
    if (url.pathname === '/qui') return new Response(JSON.stringify({ film: ((await this.lisInfo()) || {}).uid || '', voir: this.voir().map(w => (w.deserializeAttachment() || {}).uid || '') }));
    const role = url.searchParams.get('role'), [a, b] = Object.values(new WebSocketPair());
    this.etat.acceptWebSocket(b, [role]);
    if (role === 'voir') {
      const i = await this.lisInfo();
      if (!i || i.fini) { this.dit(b, { t: 'fin', m: 'Ce live est terminé.' }); b.close(1000); }
      else if (this.voir().length > MAX_SPECTATEURS) { this.dit(b, { t: 'non', m: 'Trop de monde regarde déjà ce live.' }); b.close(1000); }
      else {
        this.dit(b, { t: this.film() ? 'live' : 'attente' });
        this.dit(b, { t: 'score', s: i.score, eq: i.eq || null, yt: i.yt ? 1 : 0 });
        this.dit(b, { t: 'mots', l: this.vusMots(), ferme: this.ferme });
        if (this.groupe.length) b.send(this.colle());
        this.vus.set(b, { recu: this.heure, saute: false });
        const st = this.st(); st.entrees++; st.pic = Math.max(st.pic, this.voir().length);
        this.compte();
      }
    }
    return new Response(null, { status: 101, webSocket: a });
  }
  voir() { return this.etat.getWebSockets('voir').filter(w => w.readyState < 2); }
  film() { return this.etat.getWebSockets('film').find(w => w.readyState < 2 && (w.deserializeAttachment() || {}).ok); }
  dit(ws, o) { try { ws.send(JSON.stringify(o)); } catch (e) {} }
  tous(o) { for (const w of this.voir()) this.dit(w, o); }
  vusMots() { return this.mots.map(({ id, n, m, inv }) => ({ id, n, m, inv })); }
  partout(o, sauf) { for (const w of [this.film(), ...this.voir()]) if (w && w !== sauf) this.dit(w, o); }
  // Messages et emojis : gardés en mémoire le temps du live, jamais enregistrés
  parle(ws, o, modo) {
    const droit = ws.deserializeAttachment() || {}, r = this.rythme.get(ws) || { mot: 0, emo: 0 }, t = Date.now();
    this.rythme.set(ws, r);
    if (o.t === 'cache' || o.t === 'bloque' || o.t === 'ferme') {
      if (!modo) return;
      if (o.t === 'ferme') { this.ferme = !!o.v; this.partout({ t: 'ferme', v: this.ferme }); return this.gardeRegles(); }
      const x = this.mots.find(e => e.id === o.id); if (!x) return;
      const ids = o.t === 'bloque' ? this.mots.filter(e => e.qui === x.qui).map(e => e.id) : [x.id];
      if (o.t === 'bloque') this.bloques.add(x.qui);
      this.mots = this.mots.filter(e => !ids.includes(e.id));
      this.partout({ t: 'cache', ids });
      return o.t === 'bloque' ? this.gardeRegles() : undefined;
    }
    const qui = droit.uid || (/^[0-9a-f]{16}$/.test(o.i) ? 'i' + o.i : '');
    if (!qui || (this.ferme && !modo)) return;
    if (this.bloques.has(qui) && !modo) return o.t === 'mot' && this.dit(ws, { t: 'info', m: 'Vous ne pouvez plus écrire sur ce live.' });
    if (o.t === 'emoji') {
      const n = Array.from({ length: EMOJIS }, (_, k) => Math.max(0, Math.min(5, Math.floor(+(o.n || [])[k]) || 0)));
      if (t - r.emo < 900 || !n.some(Boolean)) return;
      r.emo = t; this.st().emojis += n.reduce((s, v) => s + v, 0); return this.partout({ t: 'emoji', n }, ws);
    }
    const m = propre(o.m, 100), n = droit.nom || propre(o.n, 20);
    if (!m) return;
    if (!n) return this.dit(ws, { t: 'info', m: 'Écrivez d’abord votre prénom.' });
    if (t - r.mot < 3000) return this.dit(ws, { t: 'info', m: 'Pas si vite : attendez quelques secondes.' });
    if (deplace(m) || (!droit.nom && deplace(n))) return this.dit(ws, { t: 'info', m: 'Message non envoyé : pas d’insulte ni de lien.' });
    r.mot = t;
    const e = { id: ++this.num, n, m, inv: droit.nom ? 0 : 1, qui };
    this.mots.push(e); if (this.mots.length > 30) this.mots.shift(); this.st().mots++;
    this.partout({ t: 'mot', id: e.id, n, m, inv: e.inv });
  }
  compte() { const f = this.film(), m = { t: 'nb', n: this.voir().length }; if (f) this.dit(f, m); this.tous(m); }
  async signale() {
    const i = this.info;
    this.signe = Date.now();
    if (i && !i.fini) { this.st().der = this.signe; await this.gardeInfo(i); }
    if (i && !i.fini) try { await tableau(this.env, 'vie', { ...i, cle: undefined, nb: this.voir().length }); } catch (e) {}
  }
  colle() {
    const u = new Uint8Array(this.groupe.reduce((s, g) => s + g.byteLength, 0));
    let p = 0;
    for (const g of this.groupe) { u.set(new Uint8Array(g), p); p += g.byteLength; }
    return u.buffer;
  }
  async webSocketMessage(ws, m) {
    const role = this.etat.getTags(ws)[0];
    if (typeof m === 'string') {
      if (m[0] !== 'a') await this.lisInfo();
      if (m[0] === 'a') { const v = this.vus.get(ws); if (v) v.recu = +m.slice(1) || 0; return; }
      if (m.length > 6000) return;
      let o; try { o = JSON.parse(m); } catch (e) { return; }
      try { return await (role === 'film' ? this.ordreFilm(ws, o) : this.ordreVoir(ws, o)); }
      catch (e) { if (!e.clair) console.log('Erreur', e.stack); return this.refuse(ws, role, e.clair ? e.message : 'Le service ne répond pas, réessayez.'); }
    }
    if (role === 'film') return this.image(ws, m);
  }
  refuse(ws, role, t) { this.dit(ws, { t: role === 'film' ? 'non' : 'refus', m: t }); if (role === 'film') try { ws.close(1000); } catch (e) {} }
  async image(ws, m) {
    const droit = ws.deserializeAttachment();
    if (!droit || !droit.ok || m.byteLength < 13) return;
    if (m.byteLength > 3e6 || Date.now() - droit.debut > DUREE) return this.finit('Le live s’arrête au bout de 3 heures.');
    // Vers YouTube : on prend l'image et le son AAC, et on retire ce son du paquet des spectateurs
    if (droit.yt) { m = this.versYoutube().prend(m); if (m.byteLength < 13) return; }
    const debut = new Uint8Array(m, 0, 1)[0] === 0;
    this.heure = new DataView(m).getFloat64(1);
    if (debut) this.groupe = [];
    else if (!this.groupe.length) return;
    this.groupe.push(m);
    for (const w of this.voir()) {
      const v = this.vus.get(w) || { recu: this.heure, saute: true };
      this.vus.set(w, v);
      const retard = this.heure - v.recu;
      // Spectateur trop lent : on lui saute des images, il reprend à la prochaine image complète
      if (retard > 10000) v.saute = true; else if (debut && retard < 6000) v.saute = false;
      if (v.saute && (!debut || v.sonde > this.heure - 4000)) continue;
      if (v.saute) v.sonde = this.heure;
      try { w.send(m); } catch (e) {}
    }
    if (Date.now() - this.garde > 30e3) { this.garde = Date.now(); await this.etat.storage.setAlarm(Date.now() + SILENCE); }
    if (Date.now() - this.signe > 30e3) await this.signale();
  }
  versYoutube() {
    if (!this.yt) {
      const cle = this.ytCle || cleYoutube(this.env);
      this.yt = new Relais(cle, (e, m) => { const f = this.film(); if (f) this.dit(f, { t: 'yt', e, m }); });
      // Le serveur crée lui-même le direct YouTube (public, pas pour enfants, bonne clé) ; sinon YouTube Studio comme avant
      // Une seule fois par live, même si la salle redémarre en cours de route
      const i = this.info;
      if (i && !i.ytb) {
        i.ytb = 'en cours'; this.gardeInfo(i).catch(() => {});
        const titre = i.eq ? `${i.eq[0]} – ${i.eq[1]}` : i.ev === 'entrainement' ? 'Entraînement' : 'Match';
        const p = creeDirect(this.env, tableau, cle, 'ASLM Volley en direct · ' + titre)
          .then(async id => { if (this.info === i) { i.ytb = id || 'non'; await this.gardeInfo(i); if (id) await this.signale(); } }).catch(() => {});
        if (this.etat.waitUntil) this.etat.waitUntil(p);
      }
    }
    return this.yt;
  }
  async ordreFilm(ws, o) {
    const droit = ws.deserializeAttachment();
    if (droit && droit.ok) {
      if (o.t === 'fin') return this.finit(o.quitte ? '📴 La personne qui filme a quitté le live.' : 'Le live est terminé.');
      if (o.t === 'score') return this.score(o.s, droit.nom);
      if (o.t === 'repond') return this.repond(o);
      return this.parle(ws, o, true);
    }
    if (o.t !== 'film') return;
    if (!/^[0-9a-f]{32}$/.test(o.cle) || !/^(m[\w-]{1,30}|entrainement|autre)$/.test(o.ev)) throw panne('Demande incorrecte.');
    const uid = await identifie(o.jeton), nom = await joueur(uid);
    let i = await this.lisInfo();
    if (i && (i.fini || i.cle !== o.cle || i.uid !== uid)) throw panne('Ce live est terminé.');
    // Entraînement, tournoi… : la personne qui filme donne le nom des deux équipes, pour le score
    const eq = o.ev[0] === 'm' ? null : [0, 1].map(k => { const x = propre((Array.isArray(o.eq) ? o.eq : [])[k], 24); return x && !deplace(x) ? x : 'Équipe ' + 'AB'[k]; });
    const neuf = i || { id: o.id, cle: o.cle, uid, nom, ev: o.ev, eq, q: [1, 2, 3].includes(o.q) ? o.q : 0, debut: Date.now(), score: null, yt: 0 };
    // YouTube : réservé aux admins du club, et seulement si la clé est dans Cloudflare
    if (!i && o.yt && cleYoutube(this.env) && await estAdmin(uid, o.jeton)) neuf.yt = 1;
    if (!/^[0-9a-f]{24}$/.test(neuf.id) || this.env.SALLES.idFromName(neuf.id).toString() !== this.etat.id.toString()) throw panne('Demande incorrecte.');
    // Places 2 et 3 sur YouTube : leurs clés (créées une fois par le serveur, jamais montrées)
    const cles = neuf.yt ? await clesEnPlus(this.env, tableau).catch(() => ({})) : {};
    const { non, remplace, yt } = await tableau(this.env, 'ouvre', { ...neuf, cle: undefined, places: [2, 3].filter(p => cles[p]), nb: this.voir().length });
    if (non) throw panne(non);
    const avant = neuf.yt, pris = !!neuf.yt && !yt; neuf.yt = yt || 0;
    if (i && avant !== neuf.yt) await this.gardeInfo(i);
    this.ytCle = neuf.yt > 1 ? cles[neuf.yt] || '' : '';
    if (!i) await this.gardeInfo(neuf);
    this.garde = Date.now(); await this.etat.storage.setAlarm(Date.now() + SILENCE);
    for (const w of this.etat.getWebSockets('film')) if (w !== ws && w.readyState < 2) { w.serializeAttachment(null); try { w.close(1000); } catch (e) {} }
    ws.serializeAttachment({ ok: 1, debut: neuf.debut, nom, uid, yt: neuf.yt ? 1 : 0 });
    this.groupe = []; this.signe = Date.now();
    this.dit(ws, { t: 'ok', score: neuf.score, eq: neuf.eq || null, yt: neuf.yt ? 1 : pris ? 2 : 0 });
    if (neuf.yt && this.yt && this.yt.etat) this.dit(ws, { t: 'yt', e: this.yt.etat, m: '' });
    this.dit(ws, { t: 'mots', l: this.vusMots(), ferme: this.ferme }); this.tous({ t: 'live' }); this.compte(); this.ditDemandes();
    // Les spectateurs de l'ancien live passent tout seuls sur le nouveau
    for (const r of remplace || []) try { await this.env.SALLES.get(this.env.SALLES.idFromName(r)).fetch('https://salle/remplace?vers=' + neuf.id); } catch (e) {}
  }
  async ordreVoir(ws, o) {
    const droit = ws.deserializeAttachment() || {};
    if (o.t === 'droits') {
      const uid = await identifie(o.jeton), nom = await joueur(uid), admin = await estAdmin(uid, o.jeton), sup = admin && await estAdmin(uid, o.jeton, ['supers/']);
      ws.serializeAttachment({ nom, admin, uid, sup });
      const st = this.st(); if (st.u && !st.u.includes(uid) && st.u.length < 300) st.u.push(uid);
      return this.dit(ws, { t: 'droits', admin, sup, marque: this.tient(uid), demande: this.demandes.has(uid) });
    }
    if (o.t === 'score') return this.tient(droit.uid) && this.score(o.s, droit.nom);
    if (o.t === 'coupe') return droit.sup && this.finit('Le live a été arrêté par le super admin. Il peut être relancé tout de suite.');
    if (o.t === 'demande') return this.demande(ws, droit);
    if (['mot', 'emoji', 'cache', 'bloque', 'ferme'].includes(o.t)) return this.parle(ws, o, !!droit.admin);
  }
  // ---------- Qui tient le score : une personne à la fois, acceptée par celle qui filme ----------
  tient(uid) { return !!uid && !!this.info && (this.info.marqueur || {}).uid === uid; }
  aUid(uid, o) { for (const w of this.voir()) if ((w.deserializeAttachment() || {}).uid === uid) this.dit(w, o); }
  ditDemandes() {
    const f = this.film(), i = this.info; if (!f || !i) return;
    this.dit(f, { t: 'demandes', l: [...this.demandes].map(([uid, n]) => ({ uid, n })), marqueur: (i.marqueur || {}).nom || '' });
  }
  async demande(ws, droit) {
    const i = await this.lisInfo();
    if (!droit.uid || !i || i.fini || (i.ev[0] !== 'm' && !i.eq) || this.tient(droit.uid) || this.demandes.size > 9) return;
    if (Date.now() - (this.refus.get(droit.uid) || 0) < REFUS) return this.dit(ws, { t: 'marque', ok: false, m: 'Demande refusée. Vous pourrez redemander dans une minute.' });
    this.demandes.set(droit.uid, droit.nom); this.ditDemandes();
  }
  async repond(o) {
    const i = await this.lisInfo(); if (!i || i.fini) return;
    if (o.retire) {
      const m = i.marqueur; if (!m) return;
      await this.gardeInfo({ ...this.info, marqueur: null });
      this.aUid(m.uid, { t: 'marque', ok: false, m: `${i.nom} a repris le score.` });
    } else {
      const nom = this.demandes.get(o.uid); if (!nom) return;
      this.demandes.delete(o.uid);
      if (o.ok) {
        const avant = i.marqueur;
        await this.gardeInfo({ ...this.info, marqueur: { uid: o.uid, nom } });
        if (avant) this.aUid(avant.uid, { t: 'marque', ok: false, m: `${nom} tient maintenant le score.` });
        this.aUid(o.uid, { t: 'marque', ok: true, m: `✅ ${i.nom} a accepté : vous tenez le score.` });
      } else { this.refus.set(o.uid, Date.now()); this.aUid(o.uid, { t: 'marque', ok: false, m: `${i.nom} a refusé votre demande.` }); }
    }
    this.ditDemandes();
  }
  // a, b : points du set ; sa, sb : sets gagnés
  async score(s, par) {
    const i = await this.lisInfo(), n = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
    if (!i || i.fini || (i.ev[0] !== 'm' && !i.eq) || !s || !n(s.a, 99) || !n(s.b, 99) || !n(s.sa, 3) || !n(s.sb, 3)) return;
    // Points de chaque set terminé (5 au plus)
    const l = (Array.isArray(s.l) ? s.l : []).slice(0, 5).filter(p => Array.isArray(p) && n(p[0], 99) && n(p[1], 99)).map(p => [p[0], p[1]]);
    await this.gardeInfo({ ...this.info, score: { a: s.a, b: s.b, sa: s.sa, sb: s.sb, l, par } });
    const m = { t: 'score', s: this.info.score, eq: this.info.eq || null, yt: this.info.yt ? 1 : 0 };
    this.tous(m); const f = this.film(); if (f) this.dit(f, m);
    if (Date.now() - this.signe > 5e3) await this.signale();
  }
  async finit(motif, vers) {
    const i = await this.lisInfo();
    if (i && !i.fini) {
      const st = this.st(), fin = Date.now();
      try { await tableau(this.env, 'stat', { ev: i.ev, eq: i.eq || null, nom: i.nom, debut: i.debut, fin, duree: Math.max(0, (st.der || fin) - i.debut), pic: st.pic, entrees: st.entrees, inscrits: (st.u || []).length, mots: st.mots, emojis: st.emojis, coupures: st.coupures, score: i.score ? { a: i.score.a, b: i.score.b, sa: i.score.sa, sb: i.score.sb } : null, motif: vers ? 'Relancé' : propre(motif.replace(/^\W+/u, ''), 80) }); } catch (e) {}
      await this.gardeInfo({ id: i.id, fini: 1 });
      // Le club valide l'enregistrement avant qu'il soit public sur la chaîne
      if (i.ytb && i.ytb !== 'en cours' && i.ytb !== 'non') { const p = cacheReplay(this.env, tableau, i.ytb); if (this.etat.waitUntil) this.etat.waitUntil(p); }
      await this.etat.storage.deleteAlarm();
      try { await tableau(this.env, 'ferme', { id: i.id }); } catch (e) {}
    }
    if (this.yt) { const p = this.yt.fin(); this.yt = null; if (this.etat.waitUntil) this.etat.waitUntil(p); }
    this.groupe = [];
    for (const w of this.etat.getWebSockets()) if (w.readyState < 2) { this.dit(w, { t: 'fin', m: motif, vers }); try { w.close(1000); } catch (e) {} }
  }
  async alarm() { await this.finit(this.film() ? '📴 Plus d’image depuis 2 minutes : le live est fermé.' : '📴 La personne qui filme a quitté le live.'); }
  async webSocketClose(ws) {
    const role = this.etat.getTags(ws)[0], droit = ws.deserializeAttachment();
    try { ws.close(1000); } catch (e) {}
    this.vus.delete(ws);
    if (role === 'voir') {
      if (droit && this.demandes.has(droit.uid) && !this.voir().some(w => w !== ws && (w.deserializeAttachment() || {}).uid === droit.uid)) { this.demandes.delete(droit.uid); this.ditDemandes(); }
      return this.compte();
    }
    const i = await this.lisInfo();
    if (droit && droit.ok && !this.film() && i && !i.fini) {
      this.st().coupures++; await this.gardeInfo(i);
      this.groupe = []; this.tous({ t: 'attente' });
      await this.etat.storage.setAlarm(Date.now() + ABSENCE);
    }
  }
  async webSocketError(ws) { return this.webSocketClose(ws); }
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    const i = u.searchParams.get('i') || '';
    const json = o => new Response(JSON.stringify(o), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': APPLI } });
    const corps = req.method === 'POST' && u.pathname !== '/parti' ? (await req.text()).slice(0, 5000) : '';
    // Qui est en ligne : réservé au super admin, vérifié ici avec sa connexion Firebase
    if (u.pathname === '/qui') {
      try { const uid = await identifie(corps); if (!(await estAdmin(uid, corps, ['supers/']))) return json({ non: 1 });
        const [l, lives] = await Promise.all([tableau(env, 'qui', {}), tableau(env, '')]);
        // Pour chaque live : qui filme et qui regarde
        const enLive = await Promise.all(lives.map(async v => { try { return { ev: v.ev, nom: v.nom, ...(await (await env.SALLES.get(env.SALLES.idFromName(v.id)).fetch('https://salle/qui')).json()) }; } catch (e) { return { ev: v.ev, nom: v.nom, film: '', voir: [] }; } }));
        return json({ l, lives: enLive }); }
      catch (e) { return json({ non: 1 }); }
    }
    if (u.pathname === '/stats') {
      try { const uid = await identifie(corps); return json((await estAdmin(uid, corps, ['supers/'])) ? await tableau(env, 'stats', {}) : { non: 1 }); }
      catch (e) { return json({ non: 1 }); }
    }
    if (u.pathname === '/actualise') {
      try { const uid = await identifie(corps); return json((await estAdmin(uid, corps, ['supers/'])) ? await tableau(env, 'actualise', {}) : { non: 1 }); }
      catch (e) { return json({ non: 1 }); }
    }
    if (u.pathname === '/sors') {
      try {
        const o = JSON.parse(corps), uid = await identifie(o.j), l = (Array.isArray(o.l) ? o.l : []).filter(i => /^[0-9a-f]{16}$/.test(i)).slice(0, 100);
        return json((await estAdmin(uid, o.j, ['supers/'])) ? await tableau(env, 'sors', { l }) : { non: 1 });
      } catch (e) { return json({ non: 1 }); }
    }
    if ((u.pathname === '/etat' || (u.pathname === '/parti' && req.method === 'POST')) && /^[0-9a-f]{16}$/.test(i))
    {
      let qui = ''; if (corps) try { qui = await identifie(corps); } catch (e) {}
      const a = u.searchParams.get('a') || '';
      return json({ ...await tableau(env, u.pathname.slice(1), { i, u: qui, a: /^[0-9a-f]{16}$/.test(a) ? a : i }), yt: cleYoutube(env) ? 1 : 0 });
    }
    // Lien fixe par équipe : /yt/aslm1, /yt/aslm2, /yt/aslm3 mènent au direct YouTube en cours de l'équipe, même après une relance ; sinon à la chaîne
    const equipe = u.pathname.match(/^\/yt\/aslm([123])$/i);
    if (equipe) {
      const l = (await tableau(env, '').catch(() => [])).filter(x => x.q === +equipe[1] && /^[\w-]{11}$/.test(x.ytb || '')).pop();
      return new Response(null, { status: 302, headers: { Location: l ? 'https://www.youtube.com/watch?v=' + l.ytb : 'https://www.youtube.com/@ASLMVolley-Ball', 'Cache-Control': 'no-store' } });
    }
    if (u.pathname === '/yt/connexion') return connexion(env, tableau);
    if (u.pathname === '/yt/accueil') return accueil();
    if (u.pathname === '/yt/confidentialite') return confidentialite();
    if (u.pathname === '/yt/retour') return retour(env, tableau, u);
    if (u.pathname === '/lives') return new Response(JSON.stringify(await tableau(env, '')), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': APPLI } });
    if (u.pathname === '/salle') {
      const r = u.searchParams.get('r') || '';
      if (req.headers.get('Upgrade') !== 'websocket' || req.headers.get('Origin') !== APPLI || !/^[0-9a-f]{24}$/.test(r) || !['film', 'voir'].includes(u.searchParams.get('role'))) return new Response('Demande incorrecte', { status: 400 });
      return env.SALLES.get(env.SALLES.idFromName(r), { locationHint: 'weur' }).fetch(req);
    }
    if (u.pathname === '/') return Response.redirect(APPLI + '/#live', 302);
    return new Response('Introuvable', { status: 404 });
  }
};
