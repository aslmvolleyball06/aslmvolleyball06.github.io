// Essai de live ASLM Volley, sans carte bancaire.
// Le téléphone qui filme envoie image et son par petits paquets à une « Salle » (Durable Object),
// qui les renvoie à ceux qui regardent. Rien n'est enregistré.
const MAX_SPECTATEURS = 60;
const DUREE = 16 * 60 * 1000;
const PAGE = String.raw`<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex">
<title>Essai live ASLM Volley</title>
<style>
*{box-sizing:border-box}
[hidden]{display:none!important}
body{margin:0;min-height:100vh;background:#0b1f4d;color:#fff;font:17px/1.45 system-ui,sans-serif;text-align:center}
main{max-width:860px;margin:auto;padding:14px}
h1{font-size:23px;margin:4px 0 12px}
video,canvas{max-width:100%;max-height:78vh;background:#000;border-radius:14px;border:2px solid #e0141e;display:block;margin:auto}
button,input{width:100%;min-height:54px;border-radius:14px;border:0;font:700 18px system-ui,sans-serif;margin-top:12px;padding:0 14px}
input{text-align:center;font-weight:500;color:#111;background:#fff}
button{background:#ffc928;color:#0b3a8c}
button:disabled{opacity:.5}
#stop{background:#d0101a;color:#fff}
#msg{margin:12px 0 0;min-height:26px;font-weight:600}
#etat{margin:6px 0 0;font-size:15px;opacity:.85;font-variant-numeric:tabular-nums}
@media (orientation:landscape) and (max-height:520px){main{padding:4px}h1{display:none}video,canvas{max-height:96vh}}
</style>
</head>
<body>
<main>
<h1>🔴 Essai live · ASLM Volley</h1>
<video id="v" playsinline autoplay muted hidden></video>
<canvas id="c" hidden></canvas>
<p id="msg" role="status"></p>
<p id="etat"></p>
<section id="filmer" hidden>
<label for="code">Code de l’essai</label>
<input id="code" type="password" autocomplete="off">
<button id="go">🎥 Filmer en direct</button>
</section>
<button id="part" hidden>📲 Envoyer le lien pour regarder</button>
<button id="stop" hidden>■ Arrêter le live</button>
<button id="voir" hidden>▶️ Regarder le live</button>
<button id="son" hidden>🔊 Mettre le son</button>
</main>
<script>
const $ = i => document.getElementById(i);
const VU = new URLSearchParams(location.search).get('v');
const CONFIG = 0, CLE = 1, IMAGE = 2, SON = 3, HZ = 16000;
const hasard = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => x.toString(16).padStart(2, '0')).join('');
const attend = ms => new Promise(r => setTimeout(r, ms));
const dit = t => { $('msg').textContent = t; };
const virgule = x => x.toFixed(1).replace('.', ',');
const adresse = (salle, role) => location.origin.replace(/^http/, 'ws') + '/salle?r=' + salle + '&role=' + role;
let veille = null, actif = false;
async function eveil() { try { veille = await navigator.wakeLock.request('screen'); } catch (e) { veille = null; } }
document.addEventListener('visibilitychange', () => { if (actif && document.visibilityState === 'visible') eveil(); });

// Paquet : suite de [type 1 octet][heure 8 octets][taille 4 octets][données]
function assemble(L) {
const u = new Uint8Array(L.reduce((s, e) => s + 13 + e.d.byteLength, 0)), w = new DataView(u.buffer);
let p = 0;
for (const e of L) { u[p] = e.y; w.setFloat64(p + 1, e.t); w.setUint32(p + 9, e.d.byteLength); u.set(e.d, p + 13); p += 13 + e.d.byteLength; }
return u;
}
function ouvre(b) {
const u = new Uint8Array(b), w = new DataView(b), L = [];
for (let p = 0; p + 13 <= u.length;) { const n = w.getUint32(p + 9); L.push({ y: u[p], t: w.getFloat64(p + 1), d: u.subarray(p + 13, p + 13 + n) }); p += 13 + n; }
return L;
}
// Son en µ-law 8 bits : 128 kb/s, lisible par tous les téléphones
function serre(f) {
const o = new Uint8Array(f.length);
for (let i = 0; i < f.length; i++) { const x = Math.max(-1, Math.min(1, f[i])); o[i] = 128 + Math.round(Math.sign(x) * Math.log(1 + 255 * Math.abs(x)) / Math.log(256) * 127); }
return o;
}
function desserre(u) {
const o = new Float32Array(u.length);
for (let i = 0; i < u.length; i++) { const y = (u[i] - 128) / 127; o[i] = Math.sign(y) * (Math.pow(256, Math.abs(y)) - 1) / 255; }
return o;
}

// ---------- Filmer ----------
let F = null;
async function choisitCodec(l, h) {
for (const codec of ['avc1.42E01F', 'avc1.42001F', 'avc1.4D401F', 'avc1.640020', 'vp8']) {
const c = { codec, width: l, height: h, bitrate: 1200000, framerate: 25, latencyMode: 'realtime' };
if (codec[0] === 'a') c.avc = { format: 'annexb' };
try { if ((await VideoEncoder.isConfigSupported(c)).supported) return c; } catch (e) {}
}
throw Error('Ce téléphone ne sait pas envoyer la vidéo. Mettez à jour le navigateur.');
}
const ecris = (y, t, d) => { if (F) F.file.push({ y, t, d }); };
function envoie() {
if (!F || !F.file.length) return;
const L = F.file; F.file = [];
if (!F.ws || F.ws.readyState !== 1 || !F.pret) { F.repart = true; return; }
const u = assemble(L); F.octets += u.length; F.ws.send(u);
}
async function regle() {
const l = $('v').videoWidth & ~1, h = $('v').videoHeight & ~1;
const c = await choisitCodec(l, h);
if (!F) return;
c.bitrate = F.debit; F.conf = c; F.enc.configure(c); F.repart = true;
}
function nouvelEncodeur() {
return new VideoEncoder({
output: m => {
const d = new Uint8Array(m.byteLength); m.copyTo(d);
const t = m.timestamp / 1000;
if (m.type === 'key') { envoie(); ecris(CONFIG, t, new TextEncoder().encode(JSON.stringify({ codec: F.conf.codec, l: F.conf.width, h: F.conf.height }))); }
ecris(m.type === 'key' ? CLE : IMAGE, t, d);
},
error: e => { if (F) { F.enc = nouvelEncodeur(); regle(); } }
});
}
let enReglage = false;
async function image() {
if (!F) return;
const v = $('v'), t = performance.now();
if (!enReglage && F.conf && ((v.videoWidth & ~1) !== F.conf.width || (v.videoHeight & ~1) !== F.conf.height)) { enReglage = true; try { await regle(); } finally { enReglage = false; } }
if (!F) return;
const bouche = F.ws && F.ws.bufferedAmount > 400000;
if (bouche) { F.repart = true; F.lent++; }
else if (!enReglage && F.pret && F.enc.state === 'configured' && F.enc.encodeQueueSize < 3 && t >= F.der) {
const cle = F.repart || t - F.derCle > 2000;
const im = new VideoFrame(v, { timestamp: Math.round(t * 1000) });
F.enc.encode(im, { keyFrame: cle }); im.close();
F.der = Math.max(F.der + 40, t - 10); F.images++; if (cle) { F.derCle = t; F.repart = false; }
}
suivante();
}
function suivante() {
if (!F) return;
if ($('v').requestVideoFrameCallback) $('v').requestVideoFrameCallback(image); else setTimeout(image, 40);
}
async function micro(flux) {
const a = F.audio; await a.resume();
const code = 'registerProcessor("m",class extends AudioWorkletProcessor{constructor(){super();this.r=sampleRate/' + HZ + ';this.s=0;this.n=0;this.p=0;this.b=[]}process(i){const c=i[0][0];if(c)for(const x of c){this.s+=x;this.n++;this.p++;if(this.p>=this.r){this.p-=this.r;this.b.push(this.s/this.n);this.s=0;this.n=0;if(this.b.length>=1600){const f=Float32Array.from(this.b);this.port.postMessage(f,[f.buffer]);this.b=[]}}}return true}})';
const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
await a.audioWorklet.addModule(url); URL.revokeObjectURL(url);
const n = new AudioWorkletNode(a, 'm');
n.port.onmessage = e => { if (F && F.pret) ecris(SON, performance.now() - 1000 * e.data.length / HZ, serre(e.data)); };
const muet = a.createGain(); muet.gain.value = 0;
a.createMediaStreamSource(flux).connect(n); n.connect(muet); muet.connect(a.destination);
}
function branche() {
const f = F, ws = new WebSocket(adresse(f.salle, 'film'));
ws.binaryType = 'arraybuffer'; f.ws = ws; f.pret = false;
ws.onopen = () => ws.send(JSON.stringify({ code: f.code, cle: f.cle }));
ws.onmessage = e => {
if (F !== f) return;
const m = JSON.parse(e.data);
if (m.t === 'ok') { f.pret = true; f.repart = true; f.essais = 0; dit('🔴 Vous êtes en direct'); $('filmer').hidden = true; $('part').hidden = false; $('stop').hidden = false; }
if (m.t === 'nb') f.nb = m.n;
if (m.t === 'non') arrete(m.m);
};
ws.onclose = async () => {
if (F !== f || f.ws !== ws) return;
f.pret = false;
if (++f.essais > 40) return arrete('Le réseau a coupé trop longtemps. Relancez le live.');
dit('⚠️ Réseau coupé, on réessaie…');
await attend(Math.min(5000, 500 * f.essais));
if (F === f) branche();
};
}
async function filmer() {
$('go').disabled = true;
const audio = new (window.AudioContext || window.webkitAudioContext)();
let flux = null;
try {
if (!window.VideoEncoder) throw Error('Ce navigateur ne sait pas filmer en direct. Mettez-le à jour, ou utilisez Chrome ou Safari.');
if (!$('code').value.trim()) throw Error('Entrez le code de l’essai.');
dit('Ouverture de la caméra…');
flux = await navigator.mediaDevices.getUserMedia({
video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 25, max: 30 } },
audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true }
});
$('v').srcObject = flux; $('v').hidden = false; await $('v').play();
while (!$('v').videoWidth) await attend(50);
dit('Connexion…');
F = { flux, audio, salle: hasard(12), cle: hasard(16), code: $('code').value.trim(), file: [], octets: 0, images: 0, debit: 1200000, der: 0, derCle: 0, repart: true, pret: false, nb: 0, essais: 0, lent: 0, bloque: 0 };
F.enc = nouvelEncodeur(); await regle(); await micro(flux);
branche(); suivante(); actif = true; eveil();
F.horloge = setInterval(envoie, 250);
let o = 0;
F.mesure = setInterval(() => {
if (!F) return;
$('etat').textContent = '👀 ' + F.nb + ' · ' + F.conf.width + ' × ' + F.conf.height + ' · ' + Math.round(F.images / 2) + ' images/s · ' + virgule((F.octets - o) * 8 / 2e6) + ' Mb/s · ' + Math.round(F.octets / 1e6) + ' Mo';
const avant = F.debit;
F.debit = F.lent ? Math.max(250000, F.debit * 0.7) : Math.min(1200000, F.debit * 1.05);
if (F.pret && !enReglage && (F.debit < avant * 0.8 || F.debit > F.conf.bitrate * 1.3)) { F.conf.bitrate = F.debit; F.enc.configure(F.conf); F.repart = true; }
F.bloque = F.ws.bufferedAmount > 400000 ? F.bloque + 1 : 0;
if (F.bloque >= 4) { F.bloque = 0; const w = F.ws; branche(); w.close(); dit('⚠️ Réseau coupé, on réessaie…'); }
o = F.octets; F.images = 0; F.lent = 0;
}, 2000);
F.fin = setTimeout(() => arrete('Essai terminé : 15 minutes maximum.'), 15 * 60 * 1000);
} catch (e) {
if (F) arrete(e.message); else { if (flux) flux.getTracks().forEach(t => t.stop()); audio.close(); $('v').hidden = true; }
dit(e.name === 'NotAllowedError' ? 'Il faut autoriser la caméra et le micro.' : e.name === 'NotFoundError' ? 'Aucune caméra trouvée.' : e.message);
}
$('go').disabled = false;
}
function arrete(t) {
const f = F; F = null; actif = false;
if (f) {
clearInterval(f.horloge); clearInterval(f.mesure); clearTimeout(f.fin);
if (f.ws && f.ws.readyState === 1) { f.ws.send('{"t":"fin"}'); f.ws.close(); }
f.flux.getTracks().forEach(x => x.stop());
if (f.enc && f.enc.state !== 'closed') f.enc.close();
f.audio.close();
}
if (veille) veille.release().catch(() => {});
$('v').srcObject = null; $('v').hidden = true; $('etat').textContent = '';
$('part').hidden = $('stop').hidden = true; $('filmer').hidden = false; dit(t);
}
async function partager() {
const url = location.origin + '/?v=' + F.salle;
try {
if (navigator.share) await navigator.share({ title: 'Live ASLM Volley', url });
else { await navigator.clipboard.writeText(url); dit('Lien copié : collez-le dans WhatsApp.'); }
} catch (e) { if (e.name !== 'AbortError') dit(url); }
}

// ---------- Regarder ----------
let S = null;
const MARGE = 700;
function recoit(b) {
const L = ouvre(b), t = performance.now();
if (!L.length) return;
S.octets += b.byteLength; S.recu = t;
const der = L.reduce((m, e) => Math.max(m, e.t), 0);
if (S.ecart === null || Math.abs(t - der - S.ecart) > 20000) { S.ecart = t - der + MARGE; S.suite = 0; S.file = []; }
const avance = der + S.ecart - t;
if (avance < 100) { S.ecart += MARGE - avance; S.suite = 0; }
S.min = Math.min(S.min, avance);
if (L[0].y === CONFIG) S.ws.send('a' + L[0].t);
for (const e of L) { if (e.y === SON) joue(e); else S.file.push(e); }
}
function joue(e) {
const a = S.audio;
if (!a || a.state !== 'running') return;
const f = desserre(e.d), quand = a.currentTime + (e.t + S.ecart - performance.now()) / 1000;
if (quand < a.currentTime) return;
const debut = Math.abs(quand - S.suite) < 0.15 && S.suite > a.currentTime ? S.suite : quand;
const b = a.createBuffer(1, f.length, HZ); b.getChannelData(0).set(f);
const n = a.createBufferSource(); n.buffer = b; n.connect(a.destination); n.start(debut);
S.suite = debut + f.length / HZ;
}
function decodeur() {
return new VideoDecoder({
output: im => { if (!S) return im.close(); S.images.push(im); },
error: () => { if (S) { S.dec = null; S.codec = ''; } }
});
}
function tourne() {
if (!S) return;
const t = performance.now();
// Retour après une mise en veille : on repart à la dernière image complète
let i = S.file.findLastIndex ? S.file.findLastIndex(e => e.y === CONFIG && e.t + S.ecart <= t + 150) : -1;
if (i > 0 && S.file[0].t + S.ecart < t - 1500) S.file.splice(0, i);
while (S.file.length && S.file[0].t + S.ecart <= t + 150) {
const e = S.file.shift();
if (e.y === CONFIG) {
const j = new TextDecoder().decode(e.d);
if (j !== S.codec || !S.dec) {
if (!S.dec) S.dec = decodeur();
S.dec.configure({ codec: JSON.parse(j).codec, optimizeForLatency: true }); S.codec = j; S.cle = false;
}
} else if (S.dec && S.dec.state === 'configured') {
if (e.y === CLE) S.cle = true;
if (S.cle) S.dec.decode(new EncodedVideoChunk({ type: e.y === CLE ? 'key' : 'delta', timestamp: Math.round(e.t * 1000), data: e.d }));
}
}
let im = null;
while (S.images.length && S.images[0].timestamp / 1000 + S.ecart <= t) { if (im) im.close(); im = S.images.shift(); }
if (im) {
const c = $('c');
if (c.width !== im.displayWidth || c.height !== im.displayHeight) { c.width = im.displayWidth; c.height = im.displayHeight; }
c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
S.retard = t - im.timestamp / 1000 - S.ecart; S.vues++; S.derniere = t; im.close(); c.hidden = false;
}
requestAnimationFrame(tourne);
}
function ecoute() {
const s = S, ws = new WebSocket(adresse(VU, 'voir'));
ws.binaryType = 'arraybuffer'; s.ws = ws;
ws.onmessage = e => {
if (S !== s) return;
if (typeof e.data !== 'string') return recoit(e.data);
const m = JSON.parse(e.data);
if (m.t === 'live') { s.live = true; s.essais = 0; dit('🔴 En direct'); }
if (m.t === 'attente') { s.live = false; dit('⏳ Le live n’a pas encore commencé, ou le réseau a coupé. Ça reprendra tout seul.'); }
if (m.t === 'fin' || m.t === 'non') quitte(m.t === 'fin' ? 'Le live est terminé.' : m.m);
};
ws.onclose = async () => {
if (S !== s || s.ws !== ws) return;
dit('⚠️ Réseau coupé, on réessaie…');
await attend(Math.min(5000, 700 * ++s.essais));
if (S === s) ecoute();
};
}
function regarder() {
if (!window.VideoDecoder) return dit('Ce navigateur est trop ancien pour regarder le live. Mettez-le à jour.');
$('voir').hidden = true; $('son').hidden = false; dit('Connexion au live…');
S = { file: [], images: [], ecart: null, min: 1e9, suite: 0, octets: 0, vues: 0, essais: 0, codec: '', dec: null, derniere: 0, recu: performance.now() };
ecoute(); tourne(); actif = true; eveil();
let o = 0, n = 0;
S.mesure = setInterval(() => {
if (!S) return;
$('etat').textContent = $('c').hidden ? '' : $('c').width + ' × ' + $('c').height + ' · ' + Math.round(S.vues / 2) + ' images/s · ' + virgule((S.octets - o) * 8 / 2e6) + ' Mb/s · ' + Math.round(S.octets / 1e6) + ' Mo';
if (S.live) dit(performance.now() - S.derniere > 4000 && S.derniere ? '⏸ L’image est en pause, ça va reprendre.' : '🔴 En direct');
o = S.octets; S.vues = 0;
if (S.live && performance.now() - S.recu > 8000) { S.recu = performance.now(); const w = S.ws; ecoute(); w.close(); }
// Trop de réserve depuis 20 s : on se rapproche du direct
if (++n % 10 === 0 || (S.min < 1e9 && S.min > 4000)) { if (S.min < 1e9 && S.min > 1500) { S.ecart -= S.min - MARGE; S.suite = 0; } S.min = 1e9; }
}, 2000);
}
function quitte(t) {
const s = S; S = null; actif = false;
if (s) { clearInterval(s.mesure); if (s.ws) s.ws.close(); s.images.forEach(i => i.close()); if (s.dec && s.dec.state !== 'closed') s.dec.close(); if (s.audio) s.audio.close(); }
if (veille) veille.release().catch(() => {});
$('c').hidden = $('son').hidden = true; $('voir').hidden = false; $('etat').textContent = ''; dit(t);
}
$('go').onclick = filmer;
$('stop').onclick = () => arrete('Live arrêté.');
$('part').onclick = partager;
$('voir').onclick = regarder;
$('son').onclick = async () => {
if (!S) return;
if (!S.audio) S.audio = new (window.AudioContext || window.webkitAudioContext)();
await S.audio.resume(); $('son').hidden = true;
};
$(VU ? 'voir' : 'filmer').hidden = false;
</script>
</body>
</html>`;

export class Salle {
constructor(etat, env) { this.etat = etat; this.env = env; this.groupe = []; this.vus = new Map(); this.heure = 0; }
async fetch(req) {
const role = new URL(req.url).searchParams.get('role'), [a, b] = Object.values(new WebSocketPair());
this.etat.acceptWebSocket(b, [role]);
if (role === 'voir') {
if (((await this.etat.storage.get('salle')) || {}).fini) { this.dit(b, { t: 'fin' }); b.close(1000); }
else if (this.voir().length > MAX_SPECTATEURS) { this.dit(b, { t: 'non', m: 'Trop de monde regarde déjà ce live.' }); b.close(1000); }
else {
this.dit(b, { t: this.film() ? 'live' : 'attente' });
if (this.groupe.length) b.send(this.colle());
this.vus.set(b, { recu: this.heure, saute: false });
this.compte();
}
}
return new Response(null, { status: 101, webSocket: a });
}
voir() { return this.etat.getWebSockets('voir').filter(w => w.readyState < 2); }
film() { return this.etat.getWebSockets('film').find(w => w.readyState < 2 && (w.deserializeAttachment() || {}).ok); }
dit(ws, o) { try { ws.send(JSON.stringify(o)); } catch (e) {} }
tous(o) { for (const w of this.voir()) this.dit(w, o); }
compte() { const f = this.film(); if (f) this.dit(f, { t: 'nb', n: this.voir().length }); }
colle() {
const u = new Uint8Array(this.groupe.reduce((s, g) => s + g.byteLength, 0));
let p = 0;
for (const g of this.groupe) { u.set(new Uint8Array(g), p); p += g.byteLength; }
return u.buffer;
}
async webSocketMessage(ws, m) {
if (this.etat.getTags(ws)[0] === 'voir') {
const v = this.vus.get(ws);
if (v && typeof m === 'string' && m[0] === 'a') v.recu = +m.slice(1) || 0;
return;
}
if (typeof m === 'string') return this.ordre(ws, m);
const droit = ws.deserializeAttachment();
if (!droit || !droit.ok) return;
if (m.byteLength > 3e6 || Date.now() - droit.debut > DUREE) { this.dit(ws, { t: 'non', m: 'Essai terminé.' }); return this.finit(); }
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
if (retard > 8000) v.saute = true; else if (debut && retard < 4000) v.saute = false;
if (v.saute && !debut) continue;
if (v.saute && v.sonde > this.heure - 4000) continue;
if (v.saute) v.sonde = this.heure;
try { w.send(m); } catch (e) {}
}
}
async ordre(ws, m) {
let o = {};
try { o = JSON.parse(m); } catch (e) { return; }
const droit = ws.deserializeAttachment();
if (droit && droit.ok) { if (o.t === 'fin') await this.finit(); return; }
const refus = t => { this.dit(ws, { t: 'non', m: t }); ws.close(1000); };
if (!this.env.LIVE_CODE || String(o.code || '').trim() !== String(this.env.LIVE_CODE).trim()) return refus('Code de l’essai incorrect.');
if (!/^[0-9a-f]{32}$/.test(o.cle)) return refus('Demande incorrecte.');
let s = await this.etat.storage.get('salle');
if (!s) { s = { cle: o.cle, debut: Date.now() }; await this.etat.storage.put('salle', s); }
if (s.cle !== o.cle || s.fini) return refus('Ce live est terminé.');
for (const w of this.etat.getWebSockets('film')) if (w !== ws && w.readyState < 2) { w.serializeAttachment(null); try { w.close(1000); } catch (e) {} }
ws.serializeAttachment({ ok: 1, debut: s.debut });
this.groupe = [];
this.dit(ws, { t: 'ok' }); this.tous({ t: 'live' }); this.compte();
}
async finit() {
const s = await this.etat.storage.get('salle');
if (s) await this.etat.storage.put('salle', { cle: s.cle, debut: s.debut, fini: 1 });
this.groupe = [];
this.tous({ t: 'fin' });
for (const w of this.etat.getWebSockets()) { if (w.readyState < 2) try { w.close(1000); } catch (e) {} }
}
async webSocketClose(ws) {
const role = this.etat.getTags(ws)[0], droit = ws.deserializeAttachment();
try { ws.close(1000); } catch (e) {}
this.vus.delete(ws);
if (role === 'voir') return this.compte();
if (droit && droit.ok) { const s = await this.etat.storage.get('salle'); if (!this.film() && s && !s.fini) { this.groupe = []; this.tous({ t: 'attente' }); } }
}
async webSocketError(ws) { return this.webSocketClose(ws); }
}

export default {
async fetch(req, env) {
const u = new URL(req.url);
if (u.pathname === '/salle') {
const r = u.searchParams.get('r') || '', role = u.searchParams.get('role');
if (req.headers.get('Upgrade') !== 'websocket' || req.headers.get('Origin') !== u.origin || !/^[0-9a-f]{24}$/.test(r) || !['film', 'voir'].includes(role)) return new Response('Demande incorrecte', { status: 400 });
return env.SALLES.get(env.SALLES.idFromName(r), { locationHint: 'weur' }).fetch(req);
}
if (u.pathname !== '/') return new Response('Introuvable', { status: 404 });
return new Response(PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}
};
