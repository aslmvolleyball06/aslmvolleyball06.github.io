// Envoi d'un live vers la chaîne YouTube du club.
// Le téléphone envoie déjà l'image (H.264) et le son (AAC) : ici on les range dans des morceaux vidéo « .ts »
// de 1 à 4 secondes, envoyés à YouTube avec leur liste de lecture (HLS, https). Rien n'est gardé ici.
// La clé de flux est secrète : elle reste dans Cloudflare (YOUTUBE_CLE) et n'est jamais affichée ni écrite dans un journal.
const CONFIG = 0, CLE = 1, SON = 3, AAC = 4;
const PIDV = 0x100, PIDA = 0x101, PIDM = 0x1000, TOUR = 2 ** 33;
const TAUX = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000];
const attend = ms => new Promise(r => setTimeout(r, ms));
export const cleYoutube = env => { const c = String(env.YOUTUBE_CLE || '').trim(); return /^[\w-]{10,80}$/.test(c) ? c : ''; };

// ---------- Morceaux vidéo (MPEG-TS) ----------
function crc(u) {
  let c = 0xffffffff;
  for (const x of u) { c ^= x << 24; for (let k = 0; k < 8; k++) c = c & 0x80000000 ? (c << 1) ^ 0x04c11db7 : c << 1; }
  return [c >>> 24, (c >>> 16) & 255, (c >>> 8) & 255, c & 255];
}
const PAT = [0x00, 0xb0, 0x0d, 0, 1, 0xc1, 0, 0, 0, 1, 0xe0 | PIDM >> 8, PIDM & 255];
const PMT = [0x02, 0xb0, 0x17, 0, 1, 0xc1, 0, 0, 0xe0 | PIDV >> 8, PIDV & 255, 0xf0, 0, 0x1b, 0xe0 | PIDV >> 8, PIDV & 255, 0xf0, 0, 0x0f, 0xe0 | PIDA >> 8, PIDA & 255, 0xf0, 0];
const AUD = [0, 0, 0, 1, 9, 0xf0];   // début d'image, demandé par le format .ts
// Trame AAC de silence (mono), quand le téléphone n'envoie pas de son
const MUET = [0x00, 0xc8, 0x00, 0x80, 0x23, 0x80];
function silence(hz) {
  const n = 7 + MUET.length, f = Math.max(0, TAUX.indexOf(hz));
  return Uint8Array.from([0xff, 0xf1, 0x40 | f << 2, 0x40 | n >> 11, (n >> 3) & 255, (n & 7) << 5 | 0x1f, 0xfc, ...MUET]);
}
// Réglages de l'image (SPS, PPS). Certains téléphones (iPhone…) ne les donnent qu'une fois, au tout début :
// sans eux YouTube reçoit le flux mais ne peut pas l'afficher (« Préparation du flux… »). On les garde
// et on les remet devant chaque image clé.
function unites(d) {
  const o = [];
  for (let i = 0; i + 3 < d.length; i++) {
    if (d[i] === 0 && d[i + 1] === 0 && (d[i + 2] === 1 || (d[i + 2] === 0 && d[i + 3] === 1))) {
      const s = d[i + 2] === 1 ? 3 : 4; o.push({ debut: i, type: d[i + s] & 31 }); i += s;
    }
  }
  return o.map((u, k) => ({ type: u.type, d: d.subarray(u.debut, k + 1 < o.length ? o[k + 1].debut : d.length) }));
}
const tauxAdts = d => d.length > 7 && d[0] === 0xff && (d[1] & 0xf6) === 0xf0 ? TAUX[(d[2] >> 2) & 15] || 0 : 0;

class Morceau {
  constructor(suites) { this.suites = suites; this.blocs = []; this.taille = 0; this.table(0, PAT); this.table(PIDM, PMT); }
  paquet() { const u = new Uint8Array(188); this.blocs.push(u); this.taille += 188; return u; }
  suite(pid) { const n = this.suites[pid] || 0; this.suites[pid] = (n + 1) & 15; return n; }
  table(pid, t) {
    const u = this.paquet().fill(0xff);
    u.set([0x47, 0x40 | pid >> 8, pid & 255, 0x10 | this.suite(pid), 0, ...t, ...crc(t)]);
  }
  // Une image ou un peu de son, avec son heure (90 000 par seconde)
  ajoute(pid, morceaux, pts, cle) {
    const video = pid === PIDV, n = morceaux.reduce((s, d) => s + d.length, 0), l = video ? 0 : n + 8;
    const tete = [0, 0, 1, video ? 0xe0 : 0xc0, l >> 8, l & 255, 0x80, 0x80, 5,
      0x21 | Math.floor(pts / 2 ** 30) << 1, Math.floor(pts / 2 ** 22) & 255, 1 | (Math.floor(pts / 2 ** 15) & 127) << 1, Math.floor(pts / 128) & 255, 1 | (pts & 127) << 1];
    const d = new Uint8Array(tete.length + n); d.set(tete); let p = tete.length;
    for (const m of morceaux) { d.set(m, p); p += m.length; }
    for (p = 0; p < d.length;) {
      const u = this.paquet(), debut = p === 0, reste = d.length - p;
      let a = 4;
      u[0] = 0x47; u[1] = (debut ? 0x40 : 0) | pid >> 8; u[2] = pid & 255;
      let plus = [];
      if (debut && video) {   // horloge du morceau, un peu en avance sur l'image
        const h = (pts - 18000 + TOUR) % TOUR;
        plus = [cle ? 0x50 : 0x10, Math.floor(h / 2 ** 25) & 255, Math.floor(h / 2 ** 17) & 255, Math.floor(h / 512) & 255, Math.floor(h / 2) & 255, (h % 2) << 7 | 0x7e, 0];
      }
      let creux = 184 - reste - (plus.length ? plus.length + 1 : 0);
      if (plus.length || creux > 0) {
        if (!plus.length) { creux--; if (creux > 0) { plus = [0]; creux--; } }   // l'octet de taille, puis l'octet de réglages
        creux = Math.max(0, creux);
        u[4] = plus.length + creux; u.set(plus, 5); u.fill(0xff, 5 + plus.length, 5 + plus.length + creux);
        a = 5 + plus.length + creux; u[3] = 0x30;
      } else u[3] = 0x10;
      u[3] |= this.suite(pid);
      const k = Math.min(188 - a, reste); u.set(d.subarray(p, p + k), a); p += k;
    }
  }
  octets() { const u = new Uint8Array(this.taille); let p = 0; for (const b of this.blocs) { u.set(b, p); p += 188; } return u; }
}

// ---------- Un live envoyé à YouTube ----------
export class Relais {
  // dit(etat, message) : prévient la personne qui filme
  constructor(cle, dit) {
    this.cle = cle; this.dit = dit;
    this.nom = 'aslm' + Date.now().toString(36) + crypto.getRandomValues(new Uint32Array(1))[0].toString(36);
    this.images = []; this.sons = []; this.suites = {}; this.hz = 48000; this.son = 0; this.vrai = 0;
    this.file = []; this.recus = []; this.num = 0; this.etat = ''; this.rates = 0; this.mort = false; this.base = null;
  }
  change(e, m) { if (this.etat !== e) { this.etat = e; this.dit(e, m || ''); } }
  // Reçoit un paquet du téléphone, rend le même sans le son réservé à YouTube
  prend(b) {
    const u = new Uint8Array(b), v = new DataView(b), garde = []; let taille = 0;
    for (let p = 0; p + 13 <= u.length;) {
      const n = v.getUint32(p + 9), y = u[p], t = v.getFloat64(p + 1), d = u.subarray(p + 13, p + 13 + n);
      if (y !== AAC) { garde.push(u.subarray(p, p + 13 + n)); taille += 13 + n; }
      if (!this.mort && Number.isFinite(t)) this.entre(y, t, d);
      p += 13 + n;
    }
    if (taille === u.length) return b;
    const s = new Uint8Array(taille); let p = 0;
    for (const g of garde) { s.set(g, p); p += g.length; }
    return s.buffer;
  }
  entre(y, t, d) {
    if (y === SON) return;
    if (y === AAC) {
      const hz = tauxAdts(d), im = this.derImage;
      if (!this.sonVu) { this.sonVu = true; console.log('YouTube son', d.length, 'octets', hz ? hz + ' Hz' : 'SANS en-tête ' + [...d.slice(0, 2)].map(x => x.toString(16)).join(' '), 'écart avec l’image', im ? Math.round(t - im) + ' ms' : '?'); }
      if (!hz) { this.sansTete = (this.sansTete || 0) + 1; return; }
      // Son et image doivent avoir la même heure : si le téléphone les décale, on recale le son
      if (im && Math.abs(t + (this.decalSon || 0) - im) > 5000) { this.decalSon = im - t; this.recales = (this.recales || 0) + 1; }
      this.hz = hz; this.sons.push({ t: t + (this.decalSon || 0), d: d.slice(), duree: 1024e3 / hz }); if (this.sons.length > 600) this.sons.shift();
      return;
    }
    if (y === CONFIG) {
      let c = ''; try { c = JSON.parse(new TextDecoder().decode(d)).codec; } catch (e) {}
      this.ok = /^avc1/.test(c);
      if (!this.ok) this.change('non', 'ce téléphone ne sait pas envoyer la vidéo à YouTube.');
      return;
    }
    if (!this.ok) return;
    const L = this.images, der = L.length ? L[L.length - 1].t : 0;
    // Le réseau a coupé : on ferme le morceau, on reprend à la prochaine image complète
    if (L.length && (t - der > 2000 || t < der)) this.coupe(der + 40);
    else if (L.length && y === CLE && t - L[0].t >= 1000) this.coupe(t);
    if (!L.length && y !== CLE && !this.images.length) return;
    if (y === CLE) {
      const u = unites(d), r = u.filter(x => x.type === 7 || x.type === 8);
      if (r.some(x => x.type === 7)) this.reglages = Uint8Array.from(r.flatMap(x => [...x.d]));
      else if (this.reglages) { const n = new Uint8Array(this.reglages.length + d.length); n.set(this.reglages); n.set(d, this.reglages.length); d = n; this.ajoutes = (this.ajoutes || 0) + 1; }
      if (!this.vu) { this.vu = true; console.log('YouTube image clé', u.map(x => x.type).join(','), this.reglages ? 'réglages ok' : 'SANS réglages'); }
    }
    this.images.push({ t, cle: y === CLE, d: d.slice() }); this.derImage = t;
    if (t - this.images[0].t > 4900) this.coupe(t);
  }
  // Son continu, sans trou : les silences sont remplis
  bande(debut, fin) {
    const S = this.sons, o = [], vide = silence(this.hz), dv = 1024e3 / this.hz;
    S.sort((a, b) => a.t - b.t);
    if (!this.son || this.son < debut - 2000 || this.son > fin + 1000) this.son = debut;
    while (S.length && S[0].t < fin) {
      const s = S.shift();
      if (s.t < this.son - 45) continue;
      while (s.t - this.son > 45) { o.push({ t: this.son, d: vide }); this.son += dv; }
      o.push({ t: this.son, d: s.d }); this.son += s.duree;
    }
    // Le son arrive parfois un peu après l'image : on ne remplit pas la dernière demi-seconde
    while (this.son < fin - 500) { o.push({ t: this.son, d: vide }); this.son += dv; }
    return o;
  }
  coupe(fin) {
    const L = this.images; this.images = [];
    if (!L.length || !L[0].cle) return;
    const debut = L[0].t, duree = Math.max(0.04, (fin - debut) / 1000);
    if (this.base === null) this.base = 10000 - debut;   // l'heure du film commence à 10 secondes
    const h = t => Math.round((t + this.base) * 90) % TOUR, M = new Morceau(this.suites), A = this.bande(debut, fin);
    let k = 0;
    const son = avant => {
      while (k < A.length && A[k].t <= avant) { const p = []; const t0 = A[k].t; while (k < A.length && p.length < 6 && A[k].t <= avant + 120) p.push(A[k++].d); M.ajoute(PIDA, p, h(t0)); }
    };
    for (const i of L) { son(i.t); M.ajoute(PIDV, [Uint8Array.from(AUD), i.d], h(i.t), i.cle); }
    son(Infinity);
    this.file.push({ duree, d: M.octets() });
    while (this.file.length > 4) this.file.shift();   // YouTube ou le réseau trop lent : on garde le plus récent
    this.vide();
  }
  async vide() {
    if (this.actif) return this.actif;
    this.actif = (async () => { while (this.file.length && !this.mort) await this.envoie(this.file.shift()); })().catch(() => {}).finally(() => { this.actif = null; });
    return this.actif;
  }
  async envoie(s) {
    s.nom = `${this.nom}-${this.num}.ts`; s.num = this.num++;
    const L = [...this.recus, s];
    const liste = `#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:5\n#EXT-X-MEDIA-SEQUENCE:${L[0].num}\n` + L.map(x => `#EXTINF:${x.duree.toFixed(3)},\n${x.nom}\n`).join('');
    const ok = await this.met(`${this.nom}.m3u8`, liste, 'application/x-mpegURL') && await this.met(s.nom, s.d, 'video/mp2t');
    this.recus.push({ nom: s.nom, num: s.num, duree: s.duree }); this.recus = this.recus.slice(-2);
    if (ok && s.num < 3) console.log('YouTube morceau', s.num, 'envoyé', s.d.length, 'octets', s.duree.toFixed(1) + ' s', 'réglages remis', this.ajoutes || 0, 'son', this.sons.length, 'en attente', this.sansTete || 0, 'sans en-tête', this.recales || 0, 'recalés');
    if (ok) { this.rates = 0; this.change('ok'); } else if (++this.rates >= 2 && !this.mort) this.change('panne', 'YouTube ne reçoit pas l’image, on réessaie…');
  }
  async met(nom, corps, type) {
    for (let n = 0; n < 3 && !this.mort; n++) {
      if (n) await attend(400 * 2 ** n);
      try {
        const r = await fetch(`https://a.upload.youtube.com/http_upload_hls?cid=${this.cle}&copy=0&file=${nom}`, { method: 'PUT', body: corps, headers: { 'Content-Type': type, 'User-Agent': 'ASLM / aslm-live / 1' }, signal: AbortSignal.timeout(8000) });
        if (r.body) await r.body.cancel();
        if (r.ok) return true;
        console.log('YouTube', r.status, nom.split('.').pop());
        if (r.status === 401 || r.status === 403) { this.mort = true; this.change('non', 'la clé YouTube est refusée. Prévenez le super admin.'); return false; }
        if (r.status < 500) return false;
      } catch (e) { console.log('YouTube', e.name, /subrequest/i.test(e.message) ? 'trop de requêtes' : ''); }
    }
    return false;
  }
  // Fin du live : on envoie ce qui reste
  async fin() {
    const L = this.images; if (L.length) this.coupe(L[L.length - 1].t + 40);
    await Promise.race([this.vide(), attend(10000)]);
    this.mort = true;
  }
}
