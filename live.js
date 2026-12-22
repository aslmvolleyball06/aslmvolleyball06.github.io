// Onglet Live : filmer un match avec le téléphone et le regarder dans l'appli.
// Chargé seulement quand on ouvre l'onglet. Serveur : dossier live/ (Cloudflare).
// L'image est compressée par le téléphone (H.264), envoyée par petits paquets, et affichée avec environ 1 seconde de retard.
(() => {
const CONFIG = 0, CLE = 1, IMAGE = 2, SON = 3, AAC = 4, HZ = 16000, MARGE = 700;
const attend = ms => new Promise(r => setTimeout(r, ms));
const hasard = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => x.toString(16).padStart(2, '0')).join('');
const virgule = x => x.toFixed(1).replace('.', ',');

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

const STYLE = `
#v-live h2{margin:14px 0 12px}#v-live .lv{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px;margin:0 0 14px}
#v-live .lv.dir{border:2px solid #e0141e}#v-live .lv b.t{display:block;font:800 24px/1.1 "Barlow Condensed",Barlow,sans-serif}#v-live .lv p{margin:6px 0 0;color:var(--mut);font-size:15px}
#v-live .lvb{display:block;width:100%;min-height:52px;margin-top:12px;border:0;border-radius:14px;background:var(--yel);color:#0b3a8c;font:800 19px Barlow,sans-serif;cursor:pointer}
#v-live .lvb:disabled{opacity:.5}#v-live .lvb.r{background:#d0101a;color:#fff}#v-live .lvb.s{background:none;border:1.5px solid var(--line);color:var(--ink);font-weight:700;font-size:17px}
.lvDuo{display:flex;gap:8px}#lvCmd{margin-top:8px}.lvDuo .lvb{flex:1;min-width:0}
#v-live select{width:100%;min-height:50px;border-radius:12px;border:1.5px solid var(--line);background:var(--card);color:var(--ink);font:600 17px Barlow,sans-serif;padding:0 12px;margin-top:6px}
#v-live [hidden]{display:none!important}
#lvEcran{position:relative;background:#000;border-radius:14px;overflow:hidden;border:2px solid #e0141e;display:flex;align-items:center;justify-content:center;min-height:180px}
#lvEcran video,#lvEcran canvas{max-width:100%;max-height:68vh;display:block}
#lvEcran.plein{position:fixed;inset:0;z-index:60;border:0;border-radius:0}#lvEcran.plein video,#lvEcran.plein canvas{width:100%;height:100%;max-height:none;object-fit:contain}
#lvTab{position:absolute;left:8px;top:8px;max-width:calc(100% - 100px);box-sizing:border-box;background:#000b;color:#fff;border-radius:10px;padding:5px 10px;font:700 16px/1.35 "Barlow Condensed",Barlow,sans-serif;text-align:left;font-variant-numeric:tabular-nums}
#lvTab:not([hidden]){display:grid;column-gap:8px;align-items:baseline}#lvTab div{display:contents}#lvTab span{white-space:nowrap}#lvTab .n{min-width:0;overflow:hidden;text-overflow:ellipsis}#lvTab .p{text-align:center;color:#fffb;font-weight:600}#lvTab .p.g{color:#fff;font-weight:800}#lvTab .c{color:var(--yel);text-align:right}
#lvNb{position:absolute;right:8px;top:8px;background:#000b;color:#fff;border-radius:10px;padding:5px 10px;font:700 16px/1.35 Barlow,sans-serif;font-variant-numeric:tabular-nums}#v-live.plein #lvNb{right:calc(62px + env(safe-area-inset-right));top:max(3px,calc(env(safe-area-inset-top) - 24px))}
#v-live .lvMo{position:absolute;left:100%;z-index:1;white-space:nowrap;color:#fff;background:#0b3a8cd9;border-radius:14px;padding:2px 12px;font:700 17px/1.5 Barlow,sans-serif;pointer-events:none;will-change:transform}#v-live .lvMo b{color:var(--yel)}
#v-live .lvMo.fixe{left:50%;transform:translateX(-50%);max-width:92%;overflow:hidden;text-overflow:ellipsis}
#v-live .lvFl{position:absolute;bottom:0;z-index:1;font-size:28px;line-height:1;pointer-events:none;will-change:transform}
#lvEmo{display:grid;grid-template-columns:repeat(8,minmax(0,42px));justify-content:center;gap:5px;margin-top:10px}#lvEmo button{min-height:38px;padding:0;border:1px solid var(--line);border-radius:10px;background:var(--card);font-size:19px;line-height:1;cursor:pointer;touch-action:manipulation;-webkit-user-select:none;user-select:none}#lvEmo button:active{transform:scale(1.25)}
#lvEcrit{margin-top:8px;display:grid;gap:6px}#lvEcrit div{display:flex;gap:6px}#lvEcrit input{flex:1;min-width:0;min-height:48px;border:1.5px solid var(--line);border-radius:12px;background:var(--card);color:var(--ink);font:600 16px Barlow,sans-serif;padding:0 12px}
#lvEcrit button{min-width:54px;border:0;border-radius:12px;background:var(--yel);color:#0b3a8c;font:800 17px Barlow,sans-serif;padding:0 14px;cursor:pointer}
#lvDem{display:grid;gap:8px;margin-top:10px}#lvDem>div{background:var(--card);border:2px solid var(--yel);border-radius:14px;padding:10px 12px;font-weight:700;color:var(--ink)}#lvDem .b{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}
#lvDem button{min-height:46px;border-radius:12px;border:1.5px solid var(--line);background:none;color:var(--ink);font:800 16px Barlow,sans-serif;cursor:pointer}#lvDem .o{background:#127a3d;border-color:#127a3d;color:#fff}#lvDem .m{display:flex;align-items:center;gap:10px;border:1px solid var(--line);font-weight:600}#lvDem .m span{flex:1}#lvDem .m button{padding:0 12px;min-height:40px;font-size:14px}
#v-live.plein #lvDem{position:fixed;z-index:62;top:calc(max(8px,env(safe-area-inset-top)) + 70px);left:50%;transform:translateX(-50%);width:min(380px,92vw);margin:0}#v-live.plein #lvDem .m{display:none}
#lvInfo{margin:6px 0 0;font-size:14px;font-weight:700;color:var(--loss)}
#lvFil{margin-top:8px;display:grid;gap:4px;font-size:15px}#lvFil p{margin:0;color:var(--ink);display:flex;gap:8px;align-items:center}#lvFil span{flex:1;min-width:0;overflow-wrap:anywhere}#lvFil small{color:var(--mut)}#lvFil button{flex:none;min-width:40px;min-height:36px;border:1px solid var(--line);border-radius:10px;background:none;font-size:16px;cursor:pointer}
#v-live .lvl{display:block;border:0;background:none;color:var(--mut);font:600 14px Barlow,sans-serif;text-decoration:underline;min-height:40px;padding:0;cursor:pointer}
#v-live.plein #lvEmo{position:fixed;z-index:61;left:50%;transform:translateX(-50%);bottom:max(8px,env(safe-area-inset-bottom));width:min(360px,92vw);margin:0;opacity:.85}#v-live.plein.tient #lvEmo{bottom:var(--bas,130px);gap:2px}#v-live.plein.tient #lvEmo button{min-height:36px;background:#0006;border-color:#0000}
#lvPlein{position:absolute;z-index:2;right:8px;bottom:8px;min-width:46px;min-height:46px;border:0;border-radius:12px;background:#000a;color:#fff;font-size:22px;cursor:pointer}
#lvNoms .nm{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:6px}#lvNoms input{font:inherit;font-size:17px;min-height:46px;padding:0 10px;border-radius:12px;border:1.5px solid var(--line);background:var(--card);color:var(--ink);min-width:0}
#lvTitre{text-align:center}#lvMsg{margin:12px 0 0;font-weight:700;text-align:center;min-height:24px}#lvEtat{margin:4px 0 0;font-size:13px;color:var(--mut);text-align:center;font-variant-numeric:tabular-nums}
#lvJeu{margin-top:12px}#lvScore{margin-top:10px}#v-live.tient #lvEcran:not(.plein) video,#v-live.tient #lvEcran:not(.plein) canvas{max-height:42vh}
#lvScore button{touch-action:manipulation;-webkit-user-select:none;user-select:none;cursor:pointer;font-family:Barlow,sans-serif}
#lvScore .gr{display:grid;grid-template-columns:1fr 1fr;gap:10px}
#lvScore .gr button{min-height:124px;min-width:0;border:4px solid #d0101a;border-radius:18px;background:#d0101a;color:#fff;padding:5px 4px;display:flex;flex-direction:column;align-items:center;justify-content:center}
#lvScore .gr .club{background:#ffc928;border-color:#0b3a8c;color:#0b3a8c}#lvScore .gr .club2{background:#0b3a8c;border-color:#ffc928;color:#ffc928}#lvScore .gr button:active{filter:brightness(1.35);transform:scale(.98)}
#lvScore .gr span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:16px;font-weight:700}
#lvScore .gr strong{font:800 58px/1 "Barlow Condensed",Barlow,sans-serif;font-variant-numeric:tabular-nums}#lvScore .gr small{font-size:14px;font-weight:700;opacity:.9}
#lvScore .hs{grid-column:1/-1;margin:0;text-align:center;font-weight:700;font-size:15px;font-variant-numeric:tabular-nums}#v-live.plein #lvScore .hs{color:#fff;background:#000a;border-radius:10px;padding:3px 8px}
#lvScore .bas{display:grid;grid-template-columns:50px 50px minmax(0,1fr) 50px 50px;gap:7px;margin-top:8px}
#lvScore .bas button{min-height:50px;border-radius:12px;border:1.5px solid var(--line);background:var(--card);color:var(--ink);font-size:16px;font-weight:800;padding:0}
#lvScore .bas .duo{grid-column:1/-1;display:grid;grid-template-columns:1fr 1fr 1fr;gap:7px}#lvScore .bas .duo.seul{grid-template-columns:1fr}#lvScore .bas .co,#lvScore .bas .pa,#lvScore .bas .so{min-height:46px;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 4px}#lvScore .bas .so.on,#lvScore .bas .pa.on{background:var(--yel);border-color:var(--yel);color:#0b3a8c}
#v-live.tient #lvPause,#v-live.tient #lvPauseP,#v-live.tient #lvMic,#v-live.tient #lvMicP{display:none!important}
#lvCorr:not([open]),#lvLa:not([open]){display:none}#lvLa .q{grid-template-columns:1fr}#lvCorr,#lvLa{border:0;border-radius:18px;padding:16px;width:min(400px,calc(100vw - 24px));max-height:92vh;overflow:auto;background:var(--card);color:var(--ink);box-shadow:0 12px 40px #0006;font-family:Barlow,sans-serif}#lvCorr::backdrop,#lvLa::backdrop{background:#0009}
#lvCorr h2,#lvLa h2{margin:0 0 10px;font-size:22px}#lvCorr p,#lvLa p{margin:0 0 12px;font-size:16px}#lvCorr button,#lvLa button{min-height:48px;border-radius:12px;border:1.5px solid var(--line);background:none;color:var(--ink);font:800 17px Barlow,sans-serif;cursor:pointer;touch-action:manipulation}
#lvCorr .eq{display:grid;grid-template-columns:minmax(0,1fr) 46px 62px 46px;gap:6px;align-items:center;margin-bottom:12px}#lvCorr .eq b{grid-column:1/-1;font-size:18px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#lvCorr h3{margin:4px 0 6px;font-size:17px}#v-live .ytc{display:flex;gap:10px;align-items:center;min-height:44px;margin-top:10px;font-weight:700;cursor:pointer}#v-live .ytc input{width:24px;height:24px;flex:none;accent-color:#0b3a8c}#lvYt{margin:6px 0;font-weight:700;font-size:15px}#v-live.plein #lvYt{display:none}
#lvSl .slr{display:grid;grid-template-columns:52px minmax(0,1fr) 14px minmax(0,1fr);gap:6px;align-items:center;margin-bottom:6px}#lvSl .slr.t b{font-size:14px;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#lvSl .slr span{font-weight:700;text-align:center}#lvSl .slr span:first-child{text-align:left}
#lvCorr input{min-width:0;width:100%;box-sizing:border-box;min-height:48px;text-align:center;font:800 22px Barlow,sans-serif;border-radius:12px;border:1.5px solid var(--line);background:var(--bg);color:var(--ink)}
#lvCorr .q,#lvLa .q{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}#lvCorr .ok,#lvLa .ok{background:var(--yel);border-color:var(--yel);color:#0b3a8c}#lvCorr .q button{overflow-wrap:anywhere}
@media(orientation:landscape) and (max-height:520px){#lvCorr.deux{width:min(680px,94vw)}#lvCorr .cols{display:grid;grid-template-columns:1fr 1fr;gap:22px}#lvCorr .eq{margin-bottom:4px}}
#lvScore .bas button:disabled{opacity:.4}#lvScore .bas .pret{background:var(--yel);border-color:var(--yel);color:#0b3a8c}
#v-live.plein #lvScore{position:fixed;z-index:61;left:max(10px,env(safe-area-inset-left));right:max(10px,env(safe-area-inset-right));bottom:max(8px,env(safe-area-inset-bottom));margin:0;display:flex;align-items:flex-end;justify-content:space-between;pointer-events:none}
#v-live.plein #lvScore button{pointer-events:auto}#v-live.plein #lvScore .gr{display:contents}
#v-live.plein #lvScore .gr button{width:24%;min-height:118px;opacity:.88}#v-live.plein #lvScore .gr button:last-child{order:3}
#v-live.plein #lvScore .bas{order:2;width:46%;max-width:380px;margin:0;opacity:.92}
#v-live.plein #lvPlein{bottom:auto;top:max(3px,calc(env(safe-area-inset-top) - 24px))}
#lvHaut{display:flex;position:absolute;z-index:2;right:8px;top:calc(max(3px,calc(env(safe-area-inset-top) - 24px)) + 52px);flex-direction:column;align-items:flex-end;gap:6px}#v-live.plein #lvHaut{display:flex}#lvHaut button{min-height:46px;padding:0 14px;border:2px solid #fff;border-radius:12px;background:#000b;color:#fff;font:800 16px Barlow,sans-serif;white-space:nowrap;cursor:pointer}#lvHaut button[hidden]{display:none}#v-live:not(.plein) #lvPauseP,#v-live:not(.plein) #lvMicP,#v-live:not(.plein) #lvStopP{display:none}#lvStopP{background:#c62828e6!important;border-color:#ff8a80!important}#lvCam{min-width:46px;padding:0!important;border-radius:50%!important;font-size:22px!important}#lvCam:disabled{opacity:.5}#lvV.miroir{transform:scaleX(-1)}#lvPauseP.on{background:var(--yel);border-color:var(--yel);color:#0b3a8c}#lvMicP.rouge{border-color:#ff5a5a!important}#lvMicP.on{background:var(--yel)!important;border-color:var(--yel)!important;color:#0b3a8c!important}
#v-live.plein #lvMsg.ok{display:none}#v-live.plein #lvTab{position:fixed;z-index:63;top:max(3px,calc(env(safe-area-inset-top) - 24px));left:max(8px,env(safe-area-inset-left));max-width:calc(100vw - 160px);font-size:19px;padding:6px 12px}
#v-live.plein #lvMsg{position:fixed;z-index:61;top:calc(max(8px,env(safe-area-inset-top)) + 70px);left:50%;transform:translateX(-50%);max-width:55%;min-height:0;margin:0;background:#000b;color:#fff;border-radius:10px;padding:6px 12px;font-size:15px}#v-live.plein #lvMsg:empty{display:none}
@media(orientation:portrait){#v-live.plein #lvScore{flex-wrap:wrap;gap:6px}#v-live.plein #lvScore .gr button{width:calc(50% - 3px);min-height:66px;border-width:3px;border-radius:14px;padding:2px}#v-live.plein #lvScore .gr strong{font-size:36px}#v-live.plein #lvScore .gr span{font-size:13px}#v-live.plein #lvScore .gr small{font-size:11px}#v-live.plein #lvScore .bas{gap:5px}#v-live.plein #lvScore .bas button{min-height:38px;font-size:14px}#v-live.plein #lvScore .bas .co,#v-live.plein #lvScore .bas .pa,#v-live.plein #lvScore .bas .so{min-height:36px;font-size:14px}#v-live.plein #lvScore .gr button:last-child{order:1}#v-live.plein #lvScore .bas{width:100%;max-width:none}}
/* Téléphone couché : des boutons plus petits, pour voir le terrain */
@media(orientation:landscape) and (max-height:520px){#v-live.plein #lvScore .gr button{width:15%;min-height:72px;border-width:3px;border-radius:14px;padding:2px}#v-live.plein #lvScore .gr strong{font-size:36px}#v-live.plein #lvScore .gr span{font-size:12px}#v-live.plein #lvScore .gr small{font-size:11px}#v-live.plein #lvScore .bas{width:36%;max-width:290px;grid-template-columns:34px 34px minmax(0,1fr) 34px 34px;gap:4px}#v-live.plein #lvScore .bas button{min-height:32px;font-size:13px;border-radius:9px}#v-live.plein #lvScore .bas .co,#v-live.plein #lvScore .bas .pa,#v-live.plein #lvScore .bas .so{min-height:30px;font-size:13px}#v-live.plein #lvScore .bas .duo{gap:4px}#v-live.plein #lvScore .hs{font-size:12px;padding:1px 6px}#v-live.plein #lvEmo,#v-live.plein.tient #lvEmo{grid-template-columns:repeat(8,minmax(0,30px));gap:3px;width:auto}#v-live.plein #lvEmo button,#v-live.plein.tient #lvEmo button{min-height:28px;font-size:15px;border-radius:8px}#v-live.plein #lvPlein{min-width:36px;min-height:36px;font-size:17px;border-radius:10px}#v-live.plein #lvHaut{top:calc(max(3px,calc(env(safe-area-inset-top) - 24px)) + 42px);gap:4px}#v-live.plein #lvHaut button{min-height:34px;padding:0 10px;font-size:14px;border-radius:10px}#v-live.plein #lvTab{font-size:15px;padding:3px 9px}#v-live.plein #lvNb{font-size:14px;padding:3px 8px;right:calc(52px + env(safe-area-inset-right))}#v-live.plein #lvDem{width:min(320px,60vw)}#v-live.plein #lvMsg{font-size:13px;padding:4px 10px}}`;

window.LiveASLM = X => {
// X : outils donnés par app.js (serveur, jeton, titre, équipes, choix, inscrit, présente, lives, change, actualise, partage, esc)
const V = document.querySelector('#v-live'), esc = X.esc, $ = i => document.getElementById(i);
document.head.append(Object.assign(document.createElement('style'), { textContent: STYLE }));
V.innerHTML = `<h2>🔴 Live</h2><div id="lvListe"></div>
<div id="lvJeu" hidden><div id="lvEcran"><video id="lvV" playsinline autoplay muted hidden></video><canvas id="lvC" hidden></canvas><div id="lvTab" hidden></div><div id="lvNb" hidden></div><button type="button" id="lvPlein" aria-label="Plein écran">⛶</button><div id="lvHaut"><button type="button" id="lvCam" aria-label="Changer de caméra (avant / arrière)" hidden>🔄</button><button type="button" id="lvPauseP" aria-label="Pause : « On revient très vite »" hidden>❚❚ Pause</button><button type="button" id="lvMicP" aria-label="Remettre le son" hidden>🎙️ Remettre le son</button><button type="button" id="lvStopP" aria-label="Arrêter le live" hidden>■ Stop live</button></div></div>
</div><div id="lvDem" hidden></div><div id="lvScore" hidden></div><div id="lvCmd"><div class="lvDuo"><button type="button" class="lvb s" id="lvPause" hidden>⏸️ Pause</button><button type="button" class="lvb s" id="lvMic" hidden>🔊 Son</button></div><button type="button" class="lvb r" id="lvStop" hidden>■ Arrêter le live</button></div><dialog id="lvCorr" aria-label="Corriger le score"></dialog><dialog id="lvLa" aria-label="Toujours là ?"></dialog><div id="lvEmo" hidden></div><div id="lvEcrit" hidden><div><input id="lvNom" maxlength="20" placeholder="Votre prénom" autocomplete="given-name" aria-label="Votre prénom" hidden></div><div><input id="lvMot" maxlength="100" placeholder="Écrire un message…" autocomplete="off" enterkeyhint="send" aria-label="Votre message"><button type="button" id="lvEnv">Envoyer</button></div></div><p id="lvInfo" role="status"></p><div id="lvFil"></div><button type="button" class="lvl" id="lvFerme" hidden></button><p id="lvMsg" role="status"></p><p id="lvTitre" class="src"></p><p id="lvYt" role="status" hidden></p><p id="lvEtat"></p>
<button type="button" class="lvb" id="lvSon" hidden>🔊 Mettre le son</button>
<button type="button" class="lvb" id="lvPart" hidden>💬 Partager sur WhatsApp</button>
<button type="button" class="lvb s" id="lvTenir" hidden></button>
<button type="button" class="lvb r" id="lvCoupe" hidden>⛔ Arrêter ce live (super admin)</button>
<button type="button" class="lvb s" id="lvRet" hidden>← Retour aux lives</button>`;
$('lvV').muted = true;
$('lvNb').addEventListener('click', () => { if (X.sup()) X.qui(); });   // super admin : qui regarde
// « En direct » : inutile en plein écran (il cachait le score), les autres messages restent
const dit = t => { $('lvMsg').textContent = t; $('lvMsg').classList.toggle('ok', /^🔴 (Vous êtes en direct|En direct)$/u.test(t)); };
let veille = null, score = null, ev = '', avant = [], vueListe = '', noms = null;
// Noms des deux équipes : ceux du match, sinon ceux donnés par la personne qui filme (entraînement, tournoi…)
const eqs = () => X.equipes(ev) || (F && F.eq) || noms;
let dessus = false;   // score déjà dessiné sur l'image (live envoyé aussi à YouTube)
let mots = [], modo = false, clos = false, voies = [0, 0], attenteEmo = null;
let inverse = false, envois = [], envoiLe = 0;
let F = null, demarre = false;   // F : live que je filme
let S = null;                    // S : live que je regarde
let suite = null;                // live regardé qui vient de s'arrêter : s'il est relancé, on y retourne
async function eveil() { try { veille = await navigator.wakeLock.request('screen'); } catch (e) { veille = null; } }
document.addEventListener('visibilitychange', () => { if ((F || S) && document.visibilityState === 'visible') eveil(); });
const adresse = (salle, role) => X.serveur.replace(/^http/, 'ws') + '/salle?r=' + salle + '&role=' + role;

// ---------- Écran ----------
function liste() {
  if (F || S) return;
  const L = X.lives(), choix = X.choix();
  if (suite && Date.now() - suite.t > 600e3) suite = null;
  const relance = suite && !demarre && !V.hidden && L.find(l => l.id !== suite.salle && l.ev === suite.ev && (l.ev[0] === 'm' || l.nom === suite.nom));
  if (relance) return regarder(relance.id);
  const h = L.map(l => `<div class="lv dir"><b class="t">🔴 ${esc(X.titre(l.ev))}</b><p>Filmé par ${esc(l.nom)}${l.nb ? ` · 👀 ${+l.nb}` : ''}${l.score ? ` · sets ${+l.score.sa}-${+l.score.sb} (${+l.score.a}-${+l.score.b})` : ''}</p><button type="button" class="lvb" data-voir="${esc(l.id)}">▶️ Regarder</button><button type="button" class="lvb s" data-wl="${esc(l.ev)}">💬 Partager sur WhatsApp</button></div>`).join('')
    + (L.length ? '' : '<div class="lv"><b class="t">Aucun live en ce moment</b><p>Quand un joueur filme un match, il apparaît ici.</p></div>')
    + (X.inscrit() ? `<div class="lv"><b class="t">🎥 Filmer</b><label class="src" for="lvEv" style="display:block;margin-top:8px">Que filmez-vous ?</label><select id="lvEv">${choix.map(c => `<option value="${esc(c[0])}">${esc(c[1])}</option>`).join('')}</select><div id="lvNoms" hidden><label class="src" style="display:block;margin-top:8px">Noms des deux équipes, pour le score</label><div class="nm"><input id="lvN1" maxlength="24" placeholder="Équipe A" autocomplete="off"><input id="lvN2" maxlength="24" placeholder="Équipe B" autocomplete="off"></div></div>
<p>Prévenez les deux équipes avant de filmer, et évitez les gros plans sur le public et les enfants. Tous ceux qui ouvrent l’appli peuvent regarder, et votre pseudo est affiché. Ils peuvent aussi écrire des messages : vous pouvez les supprimer (🗑️) ou bloquer une personne (🚫). Rien n’est enregistré dans l’appli. Vous choisissez qui tient le score. Seuls vous et le super admin pouvez arrêter votre live.</p>
<p>📱 Téléphone à l’horizontale, sur un support, avec de la batterie. En 4G/5G, comptez environ 1 Go par heure.</p>${X.youtube() ? `<label class="ytc"><input type="checkbox" id="lvYtC"><span>📺 Diffuser aussi sur la chaîne YouTube du club</span></label><p id="lvYtT" hidden>⚠️ YouTube <b>enregistre</b> la vidéo, avec le score affiché dessus. Il faut avoir 16 ans ou plus, et l’accord des deux équipes (des parents pour les mineurs).</p>` : ''}<button type="button" class="lvb s" id="lvAvant">💬 Annoncer sur WhatsApp</button><button type="button" class="lvb" id="lvGo">🎥 Lancer le live</button></div>`
      : '<div class="lv"><b class="t">🎥 Filmer</b><p>Pour filmer un match, dites-nous d’abord qui vous êtes.</p><button type="button" class="lvb" id="lvQui">👤 Me présenter</button></div>');
  if (vueListe === h || demarre) return;
  const garde = $('lvEv') && $('lvEv').value, n1 = $('lvN1') ? $('lvN1').value : '', n2 = $('lvN2') ? $('lvN2').value : '', yc = !!$('lvYtC') && $('lvYtC').checked;
  vueListe = h; $('lvListe').innerHTML = h;
  if (garde && $('lvEv') && [...$('lvEv').options].some(x => x.value === garde)) $('lvEv').value = garde;
  if ($('lvN1')) { $('lvN1').value = n1; $('lvN2').value = n2; montreNoms(); }
  if ($('lvYtC')) { $('lvYtC').checked = yc; $('lvYtT').hidden = !yc; }
}
function montreNoms() { const s = $('lvEv'); if (s) $('lvNoms').hidden = s.value[0] === 'm'; }
V.addEventListener('change', e => { if (e.target.id === 'lvEv') montreNoms(); if (e.target.id === 'lvYtC') $('lvYtT').hidden = !e.target.checked; });
function nomsDonnes() {
  const p = (id, d) => ($(id) && $(id).value.replace(/\s+/g, ' ').trim().slice(0, 24)) || d;
  return [p('lvN1', 'Équipe A'), p('lvN2', 'Équipe B')];
}
function joue(oui, role) {
  finQuestion(); signe();
  $('lvListe').hidden = oui; $('lvJeu').hidden = !oui; $('lvEtat').textContent = $('lvTitre').textContent = ''; $('lvYt').hidden = true; dessus = false;
  for (const b of ['lvSon', 'lvMic', 'lvPart', 'lvTenir', 'lvCoupe', 'lvDem', 'lvPause', 'lvPauseP', 'lvMicP', 'lvCam', 'lvStop', 'lvStopP', 'lvRet', 'lvScore', 'lvTab', 'lvNb', 'lvV', 'lvC', 'lvEmo', 'lvEcrit', 'lvFerme']) $(b).hidden = true;
  if (role === 'voir') $('lvRet').hidden = $('lvPart').hidden = false;
  mots = []; noms = null; modo = role === 'film'; clos = false; voies = [0, 0]; info(''); $('lvFil').innerHTML = ''; for (const x of V.querySelectorAll('.lvMo,.lvFl')) x.remove();
  score = null; avant = []; envois = []; inverse = false; V.classList.remove('tient'); V.querySelector('h2').hidden = oui;
  if (oui) { $('lvTitre').textContent = X.titre(ev); scrollTo(0, 0); if (couche.matches) plein(true); }
  else { plein(false); vueListe = ''; liste(); }
  X.change();
}
// ---------- Messages et emojis ----------
const EMOJIS = ['👏', '🔥', '❤️', '😂', '🏐', '💪', '😮', '🎉'];
const calme = matchMedia('(prefers-reduced-motion: reduce)');
$('lvEmo').innerHTML = EMOJIS.map((x, i) => `<button type="button" data-em="${i}" aria-label="Envoyer ${x}">${x}</button>`).join('');
const memo = (k, v) => { try { if (v !== undefined) localStorage.setItem(k, v); return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
let moi = memo('aslm-live-i'); if (!/^[0-9a-f]{16}$/.test(moi)) { moi = hasard(8); memo('aslm-live-i', moi); }
let minuteInfo = 0, dernier = '';
function info(t) { $('lvInfo').textContent = t; clearTimeout(minuteInfo); if (t) minuteInfo = setTimeout(() => { $('lvInfo').textContent = ''; }, 5000); }
const envoieOrdre = o => { const w = (F || S || {}).ws; if (!w || w.readyState !== 1) return false; w.send(JSON.stringify(o)); return true; };
function montreMots() {
  const ok = !clos || modo;
  $('lvEmo').hidden = $('lvEcrit').hidden = !ok; $('lvNom').hidden = X.inscrit();
  if (!X.inscrit() && !$('lvNom').value) $('lvNom').value = memo('aslm-live-nom');
  $('lvFerme').hidden = !modo; $('lvFerme').textContent = clos ? '💬 Rouvrir les messages pour tous' : '💬 Fermer les messages pour tous';
  $('lvFil').innerHTML = (clos ? '<p><small>💬 Les messages sont fermés sur ce live.</small></p>' : '') + mots.slice(-6).reverse().map(x => `<p><span><b>${esc(x.n)}</b>${x.inv ? ' <small>(invité)</small>' : ''} : ${esc(x.m)}</span>${modo ? `<button type="button" data-cache="${+x.id}" aria-label="Supprimer ce message">🗑️</button><button type="button" data-bloque="${+x.id}" aria-label="Bloquer cette personne">🚫</button>` : ''}</p>`).join('');
}
// Le message traverse la vidéo, sur la première ligne libre
// Plein écran : hauteur prise en bas par le score, pour que messages et emojis passent toujours au-dessus
function bas() {
  const z = $('lvEcran'); if (!z.classList.contains('plein')) return 0;
  const p = tient() ? Math.max(8, z.clientHeight - $('lvScore').getBoundingClientRect().top + 6) : 8;
  V.style.setProperty('--bas', p + 'px'); return p;
}
addEventListener('resize', () => requestAnimationFrame(bas));
function defile(x) {
  const z = $('lvEcran'), W = z.clientWidth, t = performance.now(), d = document.createElement('div');
  if (!W || document.hidden) return;
  const b = document.createElement('b'); b.textContent = x.n + (x.inv ? ' (invité)' : ''); d.append(b, ' ' + x.m); d.className = 'lvMo'; d.dataset.id = x.id;
  const l = voies[0] <= voies[1] ? 0 : 1, p = bas(), base = p ? p + 54 : 8;
  d.style.bottom = base + l * 36 + 'px';
  if (calme.matches) { d.classList.add('fixe'); z.append(d); voies[l] = t + 5000; setTimeout(() => d.remove(), 5000); return; }
  const debut = Math.max(0, voies[l] - t); if (debut > 9000) return;   // trop de messages : il reste lisible sous la vidéo
  z.append(d);
  const w = d.offsetWidth, v = Math.max(75, W / 6);
  voies[l] = t + debut + (w + 30) / v * 1000;
  d.animate([{ transform: 'translateX(0)' }, { transform: `translateX(-${W + w + 10}px)` }], { duration: (W + w + 10) / v * 1000, delay: debut }).onfinish = () => d.remove();
}
function monte(i) {
  const z = $('lvEcran'); if (document.hidden || z.querySelectorAll('.lvFl').length > 30) return;
  const d = document.createElement('div'); d.className = 'lvFl'; d.textContent = EMOJIS[i]; d.style.right = 12 + Math.random() * Math.min(160, z.clientWidth * 0.35) + 'px';
  const p = bas(), base = p ? p + 48 : 0; d.style.bottom = base + 'px'; z.append(d);
  const h = Math.min((z.clientHeight - base) * 0.8, 320), x = Math.random() * 40 - 20;
  d.animate(calme.matches ? [{ opacity: 1, transform: 'translateY(-60px)' }, { opacity: 0, transform: 'translateY(-60px)' }]
    : [{ transform: 'translate(0,0) scale(.5)', opacity: 0 }, { transform: `translate(${x}px,-${h * 0.25}px) scale(1.15)`, opacity: 1, offset: 0.2 }, { transform: `translate(${-x}px,-${h}px) scale(1)`, opacity: 0 }], { duration: 2400, easing: 'ease-out' }).onfinish = () => d.remove();
}
// Emojis regroupés : un seul envoi par seconde, même si on tape très vite
function emoji(i) {
  monte(i);
  if (!attenteEmo) { attenteEmo = EMOJIS.map(() => 0); setTimeout(() => { const n = attenteEmo; attenteEmo = null; envoieOrdre({ t: 'emoji', i: moi, n }); }, 1000); }
  attenteEmo[i] = Math.min(5, attenteEmo[i] + 1);
}
function ecrit() {
  const m = $('lvMot').value.trim(), n = $('lvNom').value.trim();
  if (!m) return;
  if (!X.inscrit()) { if (!n) { info('Écrivez d’abord votre prénom.'); return $('lvNom').focus(); } memo('aslm-live-nom', n); }
  if (envoieOrdre({ t: 'mot', i: moi, n: X.inscrit() ? X.pseudo() : n, m })) { dernier = m; $('lvMot').value = ''; info(''); } else info('Pas de connexion, réessayez dans un instant.');
}
// Ordres communs à la personne qui filme et à celles qui regardent
function bavarde(m) {
  if (m.t === 'mots') { mots = m.l; clos = m.ferme; montreMots(); }
  if (m.t === 'mot') { mots.push(m); if (mots.length > 30) mots.shift(); montreMots(); defile(m); }
  if (m.t === 'cache') { mots = mots.filter(x => !m.ids.includes(x.id)); for (const d of V.querySelectorAll('.lvMo')) if (m.ids.includes(+d.dataset.id)) d.remove(); montreMots(); }
  if (m.t === 'ferme') { clos = m.v; montreMots(); }
  if (m.t === 'emoji') m.n.forEach((n, i) => { for (let k = 0; k < n; k++) setTimeout(() => monte(i), k * 160 + Math.random() * 300); });
  if (m.t === 'info') { info(m.m); if (!$('lvMot').value) $('lvMot').value = dernier; }   // message refusé : on le rend
}
$('lvMot').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ecrit(); } });
$('lvNom').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('lvMot').focus(); } });
const spectateurs = n => { $('lvNb').hidden = false; $('lvNb').textContent = '👀 ' + (+n || 0); $('lvNb').title = (+n || 0) + ' personne(s) regardent'; $('lvNb').style.cursor = X.sup() ? 'pointer' : ''; $('lvNb').style.textDecoration = X.sup() ? 'underline' : ''; };
const tient = () => $('lvScore').dataset.ouvert === '1';
const ZERO = { a: 0, b: 0, sa: 0, sb: 0 };
// Points de chaque set terminé : [[25, 21], [18, 25]…], du point de vue de la première équipe
const sets = s => (s && Array.isArray(s.l) ? s.l : []).filter(p => Array.isArray(p) && p.length === 2).slice(0, 5);
function dessineScore() {
  const e = eqs(), s = score, t = $('lvTab'), z = $('lvScore'), tenu = !!e && tient();
  V.classList.toggle('tient', tenu);
  t.hidden = !e || !s || tenu || dessus; z.hidden = !tenu;
  const L = sets(s);
  // Une ligne par équipe : nom, points de chaque set terminé (le gagnant en blanc), puis sets · points du set en cours
  if (!t.hidden) { t.style.gridTemplateColumns = `minmax(0,auto)${' 1.4em'.repeat(L.length)} auto`; t.innerHTML = [['sa', 'a'], ['sb', 'b']].map(([x, y], i) => `<div><span class="n">${esc(e[i])}</span>${L.map(p => `<span class="p${p[i] > p[1 - i] ? ' g' : ''}">${p[0] || p[1] ? +p[i] : '–'}</span>`).join('')}<span class="c">${+s[x]} · ${+s[y]}</span></div>`).join(''); }
  if (!tenu) { z.innerHTML = ''; if ($('lvCorr').open) $('lvCorr').close(); return; }
  // Les boutons restent en place, seuls les chiffres changent : un appui rapide n'est jamais perdu
  if (!z.firstChild) z.innerHTML = '<div class="gr"><button type="button"><span></span><strong></strong><small></small></button><button type="button"><span></span><strong></strong><small></small></button></div>'
    + '<div class="bas"><p class="hs" hidden></p><button type="button" class="mo">−1</button><button type="button" data-pt="annule" aria-label="Annuler la dernière action">↩️</button><button type="button" data-pt="set">Fin du set</button><button type="button" data-pt="cote" aria-label="Changer les équipes de côté">⇄</button><button type="button" class="mo">−1</button><div class="duo"><button type="button" class="co" data-pt="corrige" aria-label="Corriger le score et les sets">✏️ Corriger</button><button type="button" class="pa" data-pt="pause" hidden>❚❚ Pause</button><button type="button" class="so" data-pt="son" hidden>🔊 Son</button></div></div>';
  const v = s || ZERO, gros = z.querySelectorAll('.gr button'), moins = z.querySelectorAll('.mo');
  (inverse ? ['b', 'a'] : ['a', 'b']).forEach((k, i) => {
    const n = e[k === 'a' ? 0 : 1], g = +v['s' + k], c = gros[i].children;
    const club = x => /^ASLM/i.test(x);
    gros[i].className = !club(n) ? '' : k === 'b' && club(e[0]) ? 'club2' : 'club';   // derby : jaune et bleu, puis bleu et jaune
    gros[i].dataset.pt = k + '+'; gros[i].setAttribute('aria-label', `Un point pour ${n}, score ${+v[k]}`);
    c[0].textContent = n; c[1].textContent = +v[k]; c[2].textContent = `${g} set${g > 1 ? 's' : ''} · toucher = +1`;
    moins[i].dataset.pt = k + '-'; moins[i].setAttribute('aria-label', `Enlever un point à ${n}`); moins[i].disabled = !v[k];
  });
  const hs = z.querySelector('.hs'), H = sets(v); hs.hidden = !H.length; hs.textContent = H.length ? 'Sets : ' + H.map(p => p[0] || p[1] ? (inverse ? [p[1], p[0]] : p).join('-') : '?').join(' · ') : '';
  const set = z.querySelector('[data-pt=set]'), but = v.sa + v.sb > 3 ? 15 : 25;
  set.disabled = v.sa > 2 || v.sb > 2;
  set.classList.toggle('pret', !set.disabled && Math.max(v.a, v.b) >= but && Math.abs(v.a - v.b) > 1);
  z.querySelector('[data-pt=annule]').disabled = !avant.length;
  // Pause à côté de « Corriger », seulement pour celui qui filme
  z.querySelector('.pa').hidden = z.querySelector('.so').hidden = !F; z.querySelector('.duo').classList.toggle('seul', !F); if (F) { boutonPause(F); boutonSon(F); }
  bas();
}
// Tenir le score quand on regarde : il faut l'accord de la personne qui filme
function boutonScore(tenu, attente) {
  const b = $('lvTenir');
  $('lvScore').dataset.ouvert = tenu ? '1' : ''; dessineScore();
  b.hidden = tenu || !eqs(); b.disabled = attente;
  b.textContent = attente ? '⏳ Demande envoyée, en attente de la réponse…' : '🏐 Demander à tenir le score';
}
// Côté personne qui filme : demandes reçues et personne qui tient le score
let nbDemandes = 0;
function demandes(m) {
  const z = $('lvDem'); z.hidden = !m.l.length && !m.marqueur;
  z.innerHTML = m.l.map(d => `<div>🏐 ${esc(d.n)} demande à tenir le score<div class="b"><button type="button" class="o" data-oui="${esc(d.uid)}">✅ Accepter</button><button type="button" data-non="${esc(d.uid)}">❌ Refuser</button></div></div>`).join('')
    + (m.marqueur ? `<div class="m"><span>🏐 ${esc(m.marqueur)} tient le score</span><button type="button" id="lvReprend">Reprendre</button></div>` : '');
  if (m.l.length > nbDemandes && navigator.vibrate) navigator.vibrate([120, 80, 120]);
  nbDemandes = m.l.length;
}
// Corriger à la main (points oubliés, arrivée en cours de match) ou dire qui a gagné le set
function corrige(mode) {
  const e = eqs(), v = score || ZERO, d = $('lvCorr'); if (!e) return;
  const pas = (nom, c, max) => `<span>${nom}</span><button type="button" data-pas="${c}-" aria-label="${nom} moins un">−</button><input id="lvK${c}" type="number" inputmode="numeric" min="0" max="${max}" value="${+v[c]}" aria-label="${nom}"><button type="button" data-pas="${c}+" aria-label="${nom} plus un">+</button>`;
  d.innerHTML = mode === 'set'
    ? `<h2>Fin du set</h2><p>${esc(e[0])} ${+v.a} – ${+v.b} ${esc(e[1])}<br>Qui a gagné ce set ?</p><div class="q"><button type="button" class="ok" data-gagne="a">${esc(e[0])}</button><button type="button" class="ok" data-gagne="b">${esc(e[1])}</button></div><div class="q" style="grid-template-columns:1fr"><button type="button" data-ferme>Pas encore fini</button></div>`
    : `<h2>Corriger le score</h2><div class="cols">${['a', 'b'].map((k, i) => `<div class="eq"><b>${esc(e[i])}</b>${pas('Points du set', k, 99)}${pas('Sets gagnés', 's' + k, 3)}</div>`).join('')}</div><h3>Points de chaque set</h3><div id="lvSl"></div><div class="q"><button type="button" data-ferme>Annuler</button><button type="button" class="ok" data-valide>Enregistrer</button></div>`;
  if (mode !== 'set') lignesSets(e, sets(v));
  d.classList.toggle('deux', mode !== 'set');
  if (!d.open) d.showModal();
}
// Une ligne par set gagné (sets des deux équipes), pour noter ou corriger ses points ; ce qui est tapé est gardé
function lignesSets(e, l) {
  const z = $('lvSl'); if (!z) return;
  const n = Math.min(5, (Math.floor(+$('lvKsa').value) || 0) + (Math.floor(+$('lvKsb').value) || 0)), val = (k, j) => { const i = $(`lvP${j}_${k}`); return i ? i.value : l && l[k] ? +l[k][j] : ''; };
  const garde = Array.from({ length: n }, (_, k) => [val(k, 0), val(k, 1)]);
  z.innerHTML = n ? `<div class="slr t"><span></span><b>${esc(e[0])}</b><span></span><b>${esc(e[1])}</b></div>` + garde.map((p, k) => `<div class="slr"><span>Set ${k + 1}</span><input id="lvP0_${k}" type="number" inputmode="numeric" min="0" max="99" value="${p[0] === '' ? '' : +p[0]}" placeholder="–" aria-label="Set ${k + 1}, ${esc(e[0])}"><span>–</span><input id="lvP1_${k}" type="number" inputmode="numeric" min="0" max="99" value="${p[1] === '' ? '' : +p[1]}" placeholder="–" aria-label="Set ${k + 1}, ${esc(e[1])}"></div>`).join('')
    : '<p><small>Aucun set terminé pour l’instant.</small></p>';
}
$('lvCorr').addEventListener('input', e => { if (/^lvKs[ab]$/.test(e.target.id)) lignesSets(eqs(), sets(score)); });
$('lvCorr').addEventListener('click', e => {
  const d = $('lvCorr'), b = e.target.closest('button'); if (e.target === d) return d.close(); if (!b) return;
  if (b.dataset.pas) { const c = b.dataset.pas.slice(0, -1), i = $('lvK' + c); i.value = Math.max(0, Math.min(+i.max, (Math.floor(+i.value) || 0) + (b.dataset.pas.endsWith('+') ? 1 : -1))); if (c[0] === 's') lignesSets(eqs(), sets(score)); return; }
  if (b.dataset.gagne) point('set', b.dataset.gagne);
  if ('valide' in b.dataset) { const n = {}; for (const c of ['a', 'b', 'sa', 'sb']) { const i = $('lvK' + c); n[c] = Math.max(0, Math.min(+i.max, Math.floor(+i.value) || 0)); }
    const p = (k, j) => Math.max(0, Math.min(99, Math.floor(+$(`lvP${j}_${k}`).value) || 0)); n.l = []; for (let k = 0; $(`lvP0_${k}`); k++) n.l.push([p(k, 0), p(k, 1)]);
    point('regle', n); }
  d.close();
});
function point(k, x) {
  if (k === 'corrige') return corrige();
  if (k === 'pause') return basculePause();
  if (k === 'son') return basculeSon();
  if (k === 'cote') { inverse = !inverse; return dessineScore(); }
  const z = score || ZERO, n = { a: z.a, b: z.b, sa: z.sa, sb: z.sb, l: sets(z).map(p => [+p[0], +p[1]]) }, vieux = { ...n, l: n.l.map(p => p.slice()) };
  if (k === 'annule') { if (!avant.length) return; Object.assign(n, avant.pop()); }
  else {
    if (k === 'set') {
      // Set gagné normalement : direct. Sinon (points oubliés) : on demande qui l'a gagné.
      if (!x && !$('lvScore').querySelector('[data-pt=set]').classList.contains('pret')) return corrige('set');
      const g = 's' + (x || (n.a > n.b ? 'a' : 'b')); if (n[g] > 2) return; n[g]++; n.l.push([n.a, n.b]); n.a = n.b = 0;
    }
    else if (k === 'regle') { Object.assign(n, x); n.l = n.l.slice(0, n.sa + n.sb); if (['a', 'b', 'sa', 'sb'].every(c => n[c] === vieux[c]) && JSON.stringify(n.l) === JSON.stringify(vieux.l)) return; }
    else { n[k[0]] = Math.max(0, Math.min(99, n[k[0]] + (k[1] === '+' ? 1 : -1))); if (n[k[0]] === vieux[k[0]]) return; }
    avant.push(vieux); if (avant.length > 30) avant.shift();
  }
  if (navigator.vibrate) navigator.vibrate(25);
  score = n; signe(); dessineScore();
  const w = (F || S || {}).ws;
  if (w && w.readyState === 1) { w.send(JSON.stringify({ t: 'score', s: n })); envois.push([n.a, n.b, n.sa, n.sb].join()); envoiLe = Date.now(); }
}
// Le serveur renvoie chaque score à tout le monde : on ignore le retour de ses propres appuis,
// sinon un appui rapide repartirait d'un ancien score
function scoreRecu(s) {
  if (Date.now() - envoiLe > 3000) envois = [];
  if (envois.length) { if (s && envois[0] === [s.a, s.b, s.sa, s.sb].join()) envois.shift(); return; }
  if (F) signe();
  score = s; dessineScore();
}
function plein(o) {
  const z = $('lvEcran'); if (z.classList.contains('plein') === o) return;
  z.classList.toggle('plein', o); V.classList.toggle('plein', o); document.documentElement.style.overflow = o ? 'hidden' : '';
  bas(); requestAnimationFrame(bas);
  $('lvPlein').textContent = o ? '✕' : '⛶'; $('lvPlein').setAttribute('aria-label', o ? 'Quitter le plein écran' : 'Plein écran');
  if (o && V.requestFullscreen) V.requestFullscreen().catch(() => {});
  if (!o && document.fullscreenElement) document.exitFullscreen().catch(() => {});
}
// Téléphone couché : plein écran tout seul
const couche = matchMedia('(orientation:landscape) and (max-height:520px)');
couche.addEventListener('change', () => { if ((F || S) && !/^INPUT$/.test(document.activeElement.tagName)) plein(couche.matches); });
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) plein(false); });

// ---------- Toujours là ? ----------
// Celui qui filme : seulement si le live a l'air oublié (ni point, ni toucher, ni spectateur). Celui qui regarde : s'il n'a rien touché.
const LA = window.LA_LIVE || { film: 20 * 60e3, ferme: 5 * 60e3, voir: 90 * 60e3, coupe: 2 * 60e3 };
let actif = 0, demande = 0;       // dernière activité, heure de la question (0 : pas posée)
const signe = () => { actif = Date.now(); };
for (const x of ['pointerdown', 'keydown']) document.addEventListener(x, signe, { capture: true, passive: true });
function finQuestion() { demande = 0; if ($('lvLa').open) $('lvLa').close(); }
function question(titre, texte, oui, non) {
  demande = Date.now(); if ($('lvCorr').open) $('lvCorr').close();
  $('lvLa').innerHTML = `<h2>${titre}</h2><p>${texte}</p><div class="q"><button type="button" class="ok" data-la="oui">${oui}</button><button type="button" data-la="non">${non}</button></div>`;
  if (!$('lvLa').open) $('lvLa').showModal();
  if (navigator.vibrate) navigator.vibrate([200, 100, 200, 100, 200]);
}
function toujoursLa() {
  const t = Date.now();
  if (F) {
    if (F.nb > 0) actif = t;
    if (demande && actif > demande) return finQuestion();          // un point ou un spectateur : le live n'est pas oublié
    if (demande) { if (t - demande > LA.ferme) arrete('Live fermé : il n’y avait ni spectateur ni réponse. Vous pouvez le relancer.'); }
    else if (t - actif > LA.film) question('🎥 Vous filmez toujours ?', `Personne ne regarde et le score ne bouge pas. Sans réponse, le live se ferme dans ${Math.round(LA.ferme / 60e3)} minutes.`, 'Oui, je continue', '■ Arrêter le live');
  } else if (S && !S.pause) {
    if (demande && actif > demande) return finQuestion();
    if (demande) { if (t - demande > LA.coupe) { S.pause = true; S.ws.close(); question('⏸ Vidéo en pause', 'Elle est arrêtée pour économiser votre forfait.', '▶️ Reprendre', 'Quitter le live'); } }
    else if (t - actif > LA.voir) question('👀 Vous regardez toujours ?', `Sans réponse, la vidéo se met en pause dans ${Math.round(LA.coupe / 60e3)} minutes pour économiser votre forfait.`, 'Oui, je regarde', 'Quitter le live');
  }
}
function reprendVue() { S.pause = false; S.recu = performance.now(); dit('Connexion au live…'); ecoute(); }
$('lvLa').addEventListener('cancel', e => e.preventDefault());
$('lvLa').addEventListener('click', e => {
  const b = e.target.closest('[data-la]'); if (!b) return;
  finQuestion(); signe();
  if (b.dataset.la === 'non') { if (F) arrete('Live arrêté. Merci d’avoir filmé !'); else quitte(''); }
  else if (S && S.pause) reprendVue();
});

// ---------- Filmer ----------
const PAUSE = window.PAUSE_LIVE || 60e3;   // spectateur en arrière-plan
const DEBIT = 2200000;             // environ 1 Go par heure
const mauvais = new Set();         // formats refusés par ce téléphone en cours de route
async function choisitCodec(l, h) {
  for (const codec of ['avc1.64001F', 'avc1.4D401F', 'avc1.42E01F', 'avc1.42001F', 'vp8']) {
    if (mauvais.has(codec)) continue;
    const c = { codec, width: l, height: h, bitrate: DEBIT, framerate: 25, latencyMode: 'realtime' };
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
  const v = $('lvV'), vl = v.videoWidth & ~1, vh = v.videoHeight & ~1;
  // YouTube n'aime pas qu'une image change de forme en plein live : pour lui, toujours une image couchée
  // de la même taille, et la caméra posée dedans (téléphone debout = bandes noires sur les côtés)
  let l = vl, h = vh;
  if (F && F.veutYt) { l = Math.max(640, Math.min(1280, Math.max(vl, vh))) & ~15; h = Math.round(l * 9 / 16) & ~1; }
  const c = await choisitCodec(l, h);
  if (!F) return;
  c.bitrate = F.debit; F.conf = c; F.src = [vl, vh]; F.enc.configure(c); F.repart = true;
}
// Réglages de l'image H.264 (SPS, PPS) : certains téléphones (iPhone…) ne les donnent qu'à la première image.
// Sans eux, une image clé ne peut pas être lue (YouTube reste sur « Préparation du flux »). On les garde
// et on les remet devant chaque image clé qui n'en a pas.
function avecReglages(f, d) {
  const u = [];
  for (let i = 0; i + 3 < d.length; i++) {
    if (d[i] === 0 && d[i + 1] === 0 && (d[i + 2] === 1 || (d[i + 2] === 0 && d[i + 3] === 1))) { const s = d[i + 2] === 1 ? 3 : 4; u.push({ i, type: d[i + s] & 31 }); i += s; }
  }
  const r = u.filter(x => x.type === 7 || x.type === 8);
  if (r.some(x => x.type === 7)) { f.reglages = r.map(x => d.slice(x.i, (u[u.indexOf(x) + 1] || { i: d.length }).i)); return d; }
  if (!f.reglages) return d;
  const n = f.reglages.reduce((s, x) => s + x.length, 0), o = new Uint8Array(n + d.length); let p = 0;
  for (const x of f.reglages) { o.set(x, p); p += x.length; }
  o.set(d, p); return o;
}
const nouvelEncodeur = () => new VideoEncoder({
  output: m => {
    if (!F) return;
    let d = new Uint8Array(m.byteLength); const t = m.timestamp / 1000; m.copyTo(d);
    if (m.type === 'key' && F.conf.avc) d = avecReglages(F, d);
    if (m.type === 'key') { envoie(); ecris(CONFIG, t, new TextEncoder().encode(JSON.stringify({ codec: F.conf.codec, l: F.conf.width, h: F.conf.height }))); }
    ecris(m.type === 'key' ? CLE : IMAGE, t, d);
  },
  error: () => { if (F) { if (F.conf) mauvais.add(F.conf.codec); F.enc = nouvelEncodeur(); regle().catch(e => arrete(e.message)); } }
});
let enReglage = false;
async function image(tour) {
  if (!F || !F.conf || tour !== F.boucle) return;
  const v = $('lvV'), t = performance.now();
  if (!enReglage && v.videoWidth && (!F.src || (v.videoWidth & ~1) !== F.src[0] || (v.videoHeight & ~1) !== F.src[1])) { enReglage = true; try { await regle(); } catch (e) { arrete(e.message); } finally { enReglage = false; } }
  if (!F) return;
  if (F.ws && F.ws.bufferedAmount > 400000) { F.repart = true; F.lent++; }
  else if (!enReglage && F.pret && !document.hidden && F.enc.state === 'configured' && F.enc.encodeQueueSize < 3 && t >= F.der) {
    const cle = F.repart || t - F.derCle > 3000;
    try {
      // On passe par un dessin : il est toujours droit, alors que l'image brute de la caméra peut être couchée
      const d = F.dessin;
      if (d.width !== F.conf.width || d.height !== F.conf.height) { d.width = F.conf.width; d.height = F.conf.height; }
      const c = F.crayon;
      if (F.pause || F.secours || F.tourne) ardoise(c, d.width, d.height);
      else if (F.veutYt) {
        const k = Math.min(d.width / v.videoWidth, d.height / v.videoHeight), l = v.videoWidth * k, h = v.videoHeight * k;
        if (l < d.width - 1 || h < d.height - 1) { c.fillStyle = '#000'; c.fillRect(0, 0, d.width, d.height); }
        c.drawImage(v, (d.width - l) / 2, (d.height - h) / 2, l, h);
      } else c.drawImage(v, 0, 0, d.width, d.height);
      if (F.yt) incruste(c, d.width, d.height);
      const im = new VideoFrame(d, { timestamp: Math.round(t * 1000) });
      F.enc.encode(im, { keyFrame: cle }); im.close();
      F.der = Math.max(F.der + 40, t - 10); F.images++; if (cle) { F.derCle = t; F.repart = false; }
    } catch (e) {}
  }
  suivante();
}
// Pause, ou caméra coupée : le logo du club et « On revient très vite ! » à la place de l'image
const LOGO = Object.assign(new Image(), { src: 'icons/logo.png' });
function ardoise(c, l, h) {
  const m = Math.min(l, h), g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#0b3a8c'); g.addColorStop(1, '#061d47');
  c.save(); c.fillStyle = g; c.fillRect(0, 0, l, h);
  if (LOGO.complete && LOGO.naturalWidth) {
    const t = m * 0.46, r = LOGO.naturalWidth / LOGO.naturalHeight, lw = r >= 1 ? t : t * r, lh = r >= 1 ? t / r : t;
    const x = (l - lw) / 2, y = h * 0.4 - lh / 2, b = m * 0.035;
    c.fillStyle = '#fff'; c.beginPath(); if (c.roundRect) c.roundRect(x - b, y - b, lw + 2 * b, lh + 2 * b, b * 1.4); else c.rect(x - b, y - b, lw + 2 * b, lh + 2 * b); c.fill();
    c.drawImage(LOGO, x, y, lw, lh);
  }
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = '#ffc928'; c.font = `800 ${Math.round(m / 8.5)}px "Barlow Condensed", Barlow, sans-serif`; c.fillText('On revient très vite !', l / 2, h * 0.77, l * 0.92);
  c.fillStyle = '#fff'; c.font = `600 ${Math.round(m / 22)}px Barlow, sans-serif`; c.fillText('ASLM Volley-Ball', l / 2, h * 0.88, l * 0.92);
  c.restore();
}
// YouTube : le score est dessiné sur l'image, en haut à gauche, comme dans l'appli
function incruste(c, l, h) {
  const e = eqs(), s = score; if (!e || !s) return;
  const p = Math.round(Math.min(l, h) / 17), L = sets(s), H = p * 1.5, x0 = p, y0 = p;
  const R = [['sa', 'a'], ['sb', 'b']].map(([g, k], i) => [[e[i], '#fff', 'left'], ...L.map(q => [q[0] || q[1] ? String(+q[i]) : '–', q[i] > q[1 - i] ? '#fff' : '#a9b7d6', 'right']), [String(+s[g]), '#ffc928', 'right'], [String(+s[k]), '#fff', 'right']]);
  c.save(); c.textBaseline = 'middle'; c.font = `700 ${p}px Barlow, sans-serif`;
  for (const r of R) while (c.measureText(r[0][0]).width > l * 0.4) r[0][0] = r[0][0].replace(/.…?$/u, '…');
  const W = R[0].map((_, j) => Math.max(...R.map(r => c.measureText(r[j][0]).width), j ? p * 1.2 : 0)), T = W.reduce((a, b) => a + b + p * 0.7, p * 0.7);
  c.fillStyle = 'rgba(8,28,70,.88)'; c.fillRect(x0, y0, T, H * 2 + p * 0.4); c.fillStyle = '#ffc928'; c.fillRect(x0, y0, p * 0.2, H * 2 + p * 0.4);
  R.forEach((r, i) => { let x = x0 + p * 0.7; r.forEach(([t, k, a], j) => { c.fillStyle = k; c.textAlign = a; c.fillText(t, a === 'left' ? x : x + W[j], y0 + p * 0.2 + H * (i + 0.5)); x += W[j] + p * 0.7; }); });
  c.restore();
}
// YouTube veut du son AAC : le téléphone le fabrique en plus, seulement pour ces lives
// YouTube ne lit le son AAC qu'avec son petit en-tête (ADTS) : certains téléphones l'oublient, on le remet
const TAUX_AAC = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
function adts(d, hz) {
  if (d.length > 7 && d[0] === 0xff && (d[1] & 0xf6) === 0xf0) return d;
  const i = TAUX_AAC.indexOf(hz); if (i < 0) return d;
  const n = d.length + 7, o = new Uint8Array(n);
  o.set([0xff, 0xf1, 0x40 | i << 2, 0x40 | n >> 11, (n >> 3) & 255, (n & 7) << 5 | 0x1f, 0xfc]); o.set(d, 7);
  return o;
}
async function sonYoutube(f, source) {
  const a = f.audio, base = { codec: 'mp4a.40.2', sampleRate: a.sampleRate, numberOfChannels: 1, bitrate: 96000 };
  let conf = null;
  for (const c of [{ ...base, aac: { format: 'adts' } }, base]) { try { if (window.AudioEncoder && (await AudioEncoder.isConfigSupported(c)).supported) { conf = c; break; } } catch (e) {} }
  if (!conf) { f.ytMuet = true; return; }
  if (F !== f) return;
  if (f.aacNoeud) { f.aacNoeud.port.onmessage = null; f.aacNoeud.disconnect(); }
  if (f.aac && f.aac.state !== 'closed') f.aac.close();
  // Certains téléphones renumérotent l'heure du son à partir de zéro : on la recale sur celle de l'image
  let premier = 0, decal = null;
  const enc = f.aac = new AudioEncoder({ output: m => {
    if (decal === null) decal = premier - m.timestamp;
    if (F !== f || f.aac !== enc || !f.pret || !f.yt || document.hidden) return;
    const d = new Uint8Array(m.byteLength); m.copyTo(d); ecris(AAC, (m.timestamp + decal) / 1000, adts(d, a.sampleRate));
  }, error: () => { f.ytMuet = true; etatYt(); } });
  enc.configure(conf);
  const n = f.aacNoeud = new AudioWorkletNode(a, 'y'); let t = 0;
  n.port.onmessage = e => {
    if (F !== f || f.aac !== enc || enc.state !== 'configured') return;
    const du = e.data.length / a.sampleRate * 1e6, ici = performance.now() * 1000 - du;
    if (!t || Math.abs(ici - t) > 200000) t = ici;
    if (!premier) premier = Math.round(t);
    try { const s = new AudioData({ format: 'f32-planar', sampleRate: a.sampleRate, numberOfFrames: e.data.length, numberOfChannels: 1, timestamp: Math.round(t), data: f.pause || f.chut ? new Float32Array(e.data.length) : e.data }); enc.encode(s); s.close(); } catch (x) {}
    t += du;
  };
  const muet = a.createGain(); muet.gain.value = 0; source.connect(n); n.connect(muet); muet.connect(a.destination);
}
function etatYt(m) {
  const f = F; if (!f) return;
  if (m) f.ytEtat = m;
  const e = f.ytEtat, son = f.ytMuet || f.muet ? ' (sans le son)' : '';
  $('lvYt').hidden = !e;
  $('lvYt').textContent = !e ? '' : e.e === 'ok' ? `📺 YouTube : l’image part bien${son}` : e.e === 'debut' ? '📺 YouTube : démarrage…' : `⚠️ YouTube : ${e.m || 'on réessaie…'}`;
}
function suivante() {
  if (!F) return;
  const f = F, v = $('lvV'), tour = f.boucle, avant = v.currentTime;
  // En pause ou caméra coupée, l'image fixe part sans attendre la caméra
  if (f.pause || f.secours || f.tourne) { setTimeout(() => image(tour), 100); return; }
  if (!v.requestVideoFrameCallback) { setTimeout(() => image(tour), 40); return; }
  // Le navigateur prévient à chaque nouvelle image ; il oublie parfois : on regarde aussi nous-mêmes
  let fait = false, h = 0;
  const va = () => { if (fait) return; fait = true; clearTimeout(h); image(tour); };
  const regarde = () => { if (F !== f || tour !== f.boucle) return; if (f.pause || f.secours || f.tourne) return va(); const p = f.flux.getVideoTracks()[0]; if (v.currentTime !== avant && p && !p.muted && p.readyState === 'live') { f.oubli = true; va(); } else h = setTimeout(regarde, 40); };
  h = setTimeout(regarde, f.oubli ? 40 : 200);
  v.requestVideoFrameCallback(() => { if (!fait) f.oubli = false; va(); });
}
async function micro(f, flux) {
  if (!flux.getAudioTracks().length) return false;
  const a = f.audio, tour = f.tour = (f.tour || 0) + 1;
  await Promise.race([a.resume(), attend(1500)]); if (a.state !== 'running') return false;
  if (!f.module) {
    const code = 'registerProcessor("m",class extends AudioWorkletProcessor{constructor(){super();this.r=sampleRate/' + HZ + ';this.s=0;this.n=0;this.p=0;this.b=[]}process(i){const c=i[0][0];if(c)for(const x of c){this.s+=x;this.n++;this.p++;if(this.p>=this.r){this.p-=this.r;this.b.push(this.s/this.n);this.s=0;this.n=0;if(this.b.length>=1600){const f=Float32Array.from(this.b);this.port.postMessage(f,[f.buffer]);this.b=[]}}}return true}});'
      + 'registerProcessor("y",class extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(4096);this.n=0}process(i){const c=i[0][0];if(c){this.b.set(c,this.n);this.n+=c.length;if(this.n>=4096){const f=this.b.slice();this.port.postMessage(f,[f.buffer]);this.n=0}}return true}})';
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    f.module = a.audioWorklet.addModule(url);
  }
  await f.module;
  if (F !== f || f.tour !== tour) return false;
  if (f.noeud) { f.noeud.port.onmessage = null; f.noeud.disconnect(); }
  const n = f.noeud = new AudioWorkletNode(a, 'm');
  // Appli en arrière-plan : on n'envoie plus rien, surtout pas le son
  n.port.onmessage = e => { if (F === f && f.pret && !document.hidden) ecris(SON, performance.now() - 1000 * e.data.length / HZ, serre(f.pause || f.chut ? new Float32Array(e.data.length) : e.data)); };
  const muet = a.createGain(); muet.gain.value = 0;
  const source = a.createMediaStreamSource(flux);
  source.connect(n); n.connect(muet); muet.connect(a.destination);
  if (f.veutYt) sonYoutube(f, source).catch(() => { f.ytMuet = true; });
  return true;
}
// Le son ne doit jamais empêcher l'image de partir
const essaieMicro = (f, flux) => Promise.race([micro(f, flux).catch(() => false), attend(4000)]).then(x => !!x && flux.getAudioTracks().some(p => p.readyState === 'live' && !p.muted));
function basculePause() {
  if (!F) return;
  F.pause = !F.pause; F.repart = true; boutonPause(F);
  dit(F.pause ? '⏸️ En pause : tout le monde voit le logo du club et « On revient très vite ! ». Le son est coupé.' : '');
  if (!F.pause) enDirect(F);
}
function boutonPause(f) { const b = $('lvPause'); b.textContent = f.pause ? '▶️ Reprendre' : '⏸️ Pause'; b.setAttribute('aria-label', f.pause ? 'Reprendre le direct' : 'Pause : « On revient très vite »'); b.className = f.pause ? 'lvb' : 'lvb s'; const p = $('lvPauseP'); p.textContent = f.pause ? '▶ Reprendre' : '❚❚ Pause'; p.classList.toggle('on', !!f.pause); p.setAttribute('aria-label', f.pause ? 'Reprendre le direct' : 'Pause : « On revient très vite »');
  const q = $('lvScore').querySelector('.pa'); if (q) { q.textContent = p.textContent; q.classList.toggle('on', !!f.pause); q.setAttribute('aria-label', p.getAttribute('aria-label')); }
}
function enDirect(f) { dit('🔴 Vous êtes en direct' + (f.muet || f.chut ? ' (sans le son)' : '')); boutonSon(f); }
// Plein écran : le son, toujours à portée de main (couper, remettre)
function basculeSon() {
  if (!F) return;
  if (F.muet) return remetSon();
  F.chut = !F.chut; if (!F.pause) enDirect(F); else boutonSon(F);
}
function boutonSon(f) { const g = $('lvMic'); g.textContent = f.muet ? '🎙️ Remettre le son' : f.chut ? '🔇 Son coupé' : '🔊 Son'; g.className = f.muet || f.chut ? 'lvb' : 'lvb s'; g.setAttribute('aria-label', f.muet || f.chut ? 'Remettre le son' : 'Couper le son');
  const q = $('lvScore').querySelector('.so'); if (q) { q.textContent = f.muet ? '🎙️ Remettre' : f.chut ? '🔇 Coupé' : '🔊 Son'; q.classList.toggle('on', !!(f.muet || f.chut)); q.setAttribute('aria-label', g.getAttribute('aria-label')); }
  const b = $('lvMicP'); b.textContent = f.muet ? '🎙️ Remettre le son' : f.chut ? '🔇 Son coupé' : '🔊 Son'; b.classList.toggle('on', !!f.chut && !f.muet); b.classList.toggle('rouge', !!f.muet); b.setAttribute('aria-label', f.muet ? 'Remettre le son' : f.chut ? 'Remettre le son' : 'Couper le son'); }
async function remetSon() {
  const f = F; if (!f) return;
  $('lvMic').disabled = $('lvMicP').disabled = true;
  let s = null;
  try {
    s = await navigator.mediaDevices.getUserMedia({ audio: AUDIO });
    if (F === f && await essaieMicro(f, s)) { if (f.son) f.son.getTracks().forEach(x => x.stop()); f.son = s; s = null; f.muet = false; enDirect(f); }
  } catch (e) {}
  if (s) s.getTracks().forEach(x => x.stop());
  if (F === f && f.muet) dit('Le micro est encore occupé. Réessayez une fois l’appel terminé.');
  $('lvMic').disabled = $('lvMicP').disabled = false;
}
function branche() {
  const f = F, ws = new WebSocket(adresse(f.salle, 'film'));
  ws.binaryType = 'arraybuffer'; f.ws = ws; f.pret = false;
  ws.onopen = async () => {
    try { ws.send(JSON.stringify({ t: 'film', id: f.salle, cle: f.cle, ev: f.ev, eq: f.eq, q: X.equipe ? X.equipe(f.ev) : 0, yt: f.veutYt ? 1 : 0, jeton: await X.jeton() })); } catch (e) { ws.close(); }
  };
  ws.onmessage = e => {
    if (F !== f || f.ws !== ws) return;
    const m = JSON.parse(e.data);
    if (m.t === 'ok') {
      f.pret = true; f.repart = true; f.essais = 0; if (m.eq) f.eq = m.eq; enDirect(f);
      f.yt = m.yt === 1;
      if (f.veutYt) etatYt(m.yt === 1 ? f.ytEtat || { e: 'debut' } : { e: 'non', m: m.yt === 2 ? 'un autre live du club est déjà sur la chaîne.' : 'réservé aux admins du club.' });
      $('lvPart').hidden = $('lvStop').hidden = $('lvStopP').hidden = $('lvPause').hidden = $('lvPauseP').hidden = $('lvMic').hidden = $('lvMicP').hidden = false; deuxCameras().then(x => { if (F === f && f.pret) $('lvCam').hidden = !x; }); boutonPause(f); boutonSon(f); $('lvScore').dataset.ouvert = '1'; envois = [];
      // Points comptés pendant une coupure : on les renvoie
      if (score) ws.send(JSON.stringify({ t: 'score', s: score })); else score = m.score;
      dessineScore();
    }
    if (m.t === 'nb') { f.nb = m.n; spectateurs(m.n); }
    if (m.t === 'demandes') demandes(m);
    if (m.t === 'yt' && m.e) etatYt(m);
    bavarde(m);
    if (m.t === 'score') { if (m.eq) f.eq = m.eq; scoreRecu(m.s); }
    if (m.t === 'non' || m.t === 'fin') arrete(m.m);
  };
  ws.onclose = async () => {
    if (F !== f || f.ws !== ws) return;
    f.pret = false;
    if (++f.essais > 40) return arrete('Le réseau a coupé trop longtemps. Relancez le live.');
    dit('⚠️ Réseau coupé, on réessaie…');
    await attend(Math.min(5000, 500 * f.essais));
    if (F === f && f.ws === ws) branche();
  };
}
// Pendant un appel, le téléphone garde le micro et la caméra peut rester noire : on n'attend jamais sans limite,
// on referme et on rouvre sans le micro, puis avec des réglages plus simples
const AUDIO = { echoCancellation: false, noiseSuppression: false, autoGainControl: true };
const HD = { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } };
const CAMERAS = [
  { video: { ...HD, frameRate: { ideal: 25, max: 30 } }, audio: AUDIO }, { video: HD }, { video: { facingMode: 'environment' } }, { video: true, audio: AUDIO }
];
async function premiereImage(f, flux) {
  const v = $('lvV'), p = flux.getVideoTracks()[0];
  v.srcObject = flux; v.hidden = false;
  const lance = () => { const x = v.play(); if (x) x.catch(() => {}); };
  lance();
  for (let i = 0; F === f && i < 90; i++) {
    if (v.videoWidth && v.readyState >= 2 && !p.muted) return true;
    if (i > 40 && p.muted) return false;
    if (i % 20 === 19) lance();
    await attend(50);
  }
  return false;
}
const ferme = flux => flux && flux.getTracks().forEach(x => x.stop());
// Caméra coupée en plein live (appel reçu, autre appli) : on la reprend, sans le son s'il le faut
function surveille(f) {
  const p = f.flux.getVideoTracks()[0], moi = () => F === f && f.flux.getVideoTracks()[0] === p;
  p.addEventListener('mute', () => { if (moi()) { dit('📞 Caméra en pause (appel en cours ?)…'); setTimeout(() => { if (moi()) secours(f); }, 3000); } });
  p.addEventListener('unmute', () => { if (moi() && !f.secours) { f.audio.resume().catch(() => {}); $('lvV').play().catch(() => {}); enDirect(f); } });
  p.addEventListener('ended', () => { if (moi()) secours(f); });
}
// Caméra de face ou de dos, comme FaceTime. Les téléphones n'ouvrent qu'une caméra à la fois :
// on ferme l'une avant d'ouvrir l'autre ; pendant ce temps, les spectateurs voient le logo du club
const deuxCameras = async () => { try { return (await navigator.mediaDevices.enumerateDevices()).filter(x => x.kind === 'videoinput').length > 1; } catch (e) { return false; } };
async function tourneCamera() {
  const f = F; if (!f || !f.pret || f.tourne || f.secours) return;
  f.tourne = true; $('lvCam').disabled = true;
  const vers = f.face ? 'environment' : 'user', avant = f.face ? 'user' : 'environment';
  const vieux = f.flux, son = vieux.getAudioTracks();
  f.flux = new MediaStream(son); vieux.getVideoTracks().forEach(x => x.stop());
  const ouvre = async mode => {
    const n = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: mode }, width: { ideal: 1280 }, height: { ideal: 720 } } });
    const p = n.getVideoTracks()[0]; f.flux.addTrack(p);
    if (F === f && await premiereImage(f, f.flux)) return true;
    f.flux.removeTrack(p); p.stop(); return false;
  };
  let ok = false;
  try { ok = await ouvre(vers); } catch (e) {}
  if (F === f && ok) f.face = vers === 'user';
  else if (F === f) { dit('Impossible de changer de caméra.'); try { await ouvre(avant); } catch (e) {} }
  if (F !== f) { ferme(f.flux); return; }
  $('lvV').classList.toggle('miroir', !!f.face);
  f.tourne = false; f.repart = true; $('lvCam').disabled = false;
  if (f.flux.getVideoTracks().length) { surveille(f); if (!f.pause) enDirect(f); } else secours(f);
}
async function secours(f) {
  if (f.secours) return;
  f.secours = true;
  const bonne = () => { const p = f.flux.getVideoTracks()[0]; return p.readyState === 'live' && !p.muted; };
  for (let n = 0; F === f && !bonne(); n++) {
    if (n > 30) return arrete('La caméra est restée coupée. Relancez le live.');
    if (document.hidden) { n--; await attend(1000); continue; }
    dit('📞 Caméra coupée (appel en cours ?), on la relance…');
    let neuf = null;
    try {
      neuf = await navigator.mediaDevices.getUserMedia({ video: HD });
      if (F === f && await premiereImage(f, neuf)) { ferme(f.flux); f.flux = neuf; neuf = null; f.muet = true; f.face = false; $('lvV').classList.remove('miroir'); surveille(f); }
    } catch (e) { if (e.name === 'NotAllowedError') { if (F === f) arrete('La caméra n’est plus autorisée. Relancez le live.'); return; } }
    ferme(neuf);
    if (F === f && !bonne()) { $('lvV').srcObject = f.flux; await attend(4000); }
  }
  f.secours = false;
  if (F === f) { $('lvV').play().catch(() => {}); f.repart = true; if (f.pret) enDirect(f); }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !F || !F.enc || F.tourne) return;
  const p = F.flux.getVideoTracks()[0]; F.audio.resume().catch(() => {});
  if (p.muted || p.readyState !== 'live') secours(F);
});
async function filmer(quoi, eq, veutYt) {
  if (demarre || F || S) return;
  suite = null;
  demarre = true; $('lvGo').disabled = true;
  const audio = new (window.AudioContext || window.webkitAudioContext)();
  let flux = null;
  try {
    if (!window.VideoEncoder || !window.AudioWorkletNode || !navigator.mediaDevices) throw Error('Ce navigateur ne sait pas filmer en direct. Mettez le téléphone à jour, ou ouvrez l’appli dans Chrome ou Safari.');
    dit('Ouverture de la caméra… Si le téléphone le demande, touchez « Autoriser ».');
    let n = 0;
    const prend = async () => {
      for (;;) {
        try { return await navigator.mediaDevices.getUserMedia(CAMERAS[n++]); }
        catch (e) { if (n >= CAMERAS.length || (n > 1 && e.name === 'NotAllowedError')) throw e; await attend(400); }
      }
    };
    flux = await prend();
    ev = quoi;
    F = { flux, audio, ev: quoi, eq, veutYt, yt: false, salle: hasard(12), cle: hasard(16), file: [], octets: 0, images: 0, debit: 1500000, der: 0, derCle: 0, repart: true, pret: false, boucle: 0, fige: 0, nb: 0, essais: 0, lent: 0, bloque: 0 };
    const f = F; f.dessin = document.createElement('canvas'); f.crayon = f.dessin.getContext('2d', { alpha: false });
    joue(true, 'film'); $('lvStop').hidden = $('lvStopP').hidden = false;
    while (!await premiereImage(f, flux)) {
      if (F !== f) throw Error('');
      const p = flux.getVideoTracks()[0], etat = (p.muted ? 'bloquée' : 'muette') + ' · ' + p.readyState;
      ferme(flux); $('lvV').srcObject = null;
      if (n >= CAMERAS.length) throw Error(`La caméra ne donne pas d’image. Si vous êtes en appel, raccrochez. Sinon fermez les autres applis qui utilisent la caméra, puis réessayez. (${etat})`);
      dit('La caméra ne répond pas (appel en cours ?). Nouvel essai sans le son…');
      await attend(500); if (F !== f) throw Error('');
      const neuf = await prend();
      if (F !== f) { ferme(neuf); throw Error(''); }
      f.flux = flux = neuf;
    }
    if (F !== f) throw Error('');
    dit('Connexion…');
    f.enc = nouvelEncodeur(); await regle(); 
    if (F !== f) throw Error('');
    f.muet = !await essaieMicro(f, flux);
    if (F !== f) throw Error('');
    surveille(f);
    branche(); suivante(); eveil();
    f.horloge = setInterval(envoie, 250);
    let o = 0;
    f.mesure = setInterval(() => {
      if (F !== f) return;
      toujoursLa(); if (F !== f) return;
      $('lvEtat').textContent = f.conf.width + ' × ' + f.conf.height + ' · ' + Math.round(f.images / 2) + ' images/s · ' + virgule((f.octets - o) * 8 / 2e6) + ' Mb/s · ' + Math.round(f.octets / 1e6) + ' Mo';
      const d = f.debit;
      f.debit = f.lent ? Math.max(250000, d * 0.7) : Math.min(DEBIT, d * 1.05);
      if (f.pret && !enReglage && f.enc.state === 'configured' && (f.debit < d * 0.8 || f.debit > f.conf.bitrate * 1.2)) { f.conf.bitrate = f.debit; f.enc.configure(f.conf); f.repart = true; }
      f.bloque = f.ws.bufferedAmount > 400000 ? f.bloque + 1 : 0;
      if (f.bloque >= 4) { f.bloque = 0; const w = f.ws; branche(); w.close(); dit('⚠️ Réseau coupé, on réessaie…'); }
      // Plus aucune image depuis 4 secondes alors que tout va bien : on relance la fabrication de l'image
      f.fige = f.pret && !f.images && !f.lent && !enReglage && !f.secours && !document.hidden ? f.fige + 1 : 0;
      if (f.fige >= 2) {
        f.fige = 0; const vieux = f.enc; f.enc = nouvelEncodeur(); f.der = 0; f.boucle++;
        try { if (vieux.state !== 'closed') vieux.close(); } catch (e) {}
        $('lvV').play().catch(() => {}); regle().then(() => { if (F === f) suivante(); }).catch(e => arrete(e.message));
      }
      o = f.octets; f.images = 0; f.lent = 0;
    }, 2000);
  } catch (e) {
    const t = e.name === 'NotAllowedError' ? 'Il faut autoriser la caméra et le micro.' : e.name === 'NotFoundError' ? 'Aucune caméra trouvée.' : e.message;
    if (F) arrete(t); else { ferme(flux); if (audio.state !== 'closed') audio.close(); if (t) dit(t); }
  }
  demarre = false; if ($('lvGo')) $('lvGo').disabled = false; liste();
}
function arrete(t) {
  const f = F; F = null;
  if (!f) return;
  clearInterval(f.horloge); clearInterval(f.mesure);
  if (f.ws && f.ws.readyState === 1) { f.ws.send('{"t":"fin"}'); f.ws.close(); }
  ferme(f.flux); ferme(f.son);
  if (f.enc && f.enc.state !== 'closed') f.enc.close();
  if (f.aac && f.aac.state !== 'closed') f.aac.close();
  if (f.audio.state !== 'closed') f.audio.close();
  fini(t);
}
function fini(t) {
  if (veille) veille.release().catch(() => {});
  veille = null; $('lvV').srcObject = null; $('lvV').classList.remove('miroir'); $('lvScore').dataset.ouvert = '';
  $('lvSon').dataset.on = ''; $('lvSon').textContent = '🔊 Mettre le son';
  joue(false); dit(t); X.actualise();
}

// ---------- Regarder ----------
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
  for (const e of L) { if (e.y === SON) entend(e); else S.file.push(e); }
}
function entend(e) {
  const a = S.audio;
  if (!a || a.state !== 'running') return;
  const f = desserre(e.d), quand = a.currentTime + (e.t + S.ecart - performance.now()) / 1000;
  if (quand < a.currentTime) return;
  const debut = Math.abs(quand - S.suite) < 0.15 && S.suite > a.currentTime ? S.suite : quand;
  const b = a.createBuffer(1, f.length, HZ); b.getChannelData(0).set(f);
  const n = a.createBufferSource(); n.buffer = b; n.connect(a.destination); n.start(debut);
  S.suite = debut + f.length / HZ;
}
const decodeur = s => new VideoDecoder({
  output: im => { if (S !== s) return im.close(); s.images.push(im); },
  error: () => { s.dec = null; s.codec = ''; }
});
function tourne() {
  if (!S) return;
  const t = performance.now();
  // Retour après une mise en veille : on repart à la dernière image complète
  let i = -1;
  for (let j = S.file.length - 1; j > 0; j--) if (S.file[j].y === CONFIG && S.file[j].t + S.ecart <= t + 150) { i = j; break; }
  if (i > 0 && S.file[0].t + S.ecart < t - 1500) S.file.splice(0, i);
  while (S.file.length && S.file[0].t + S.ecart <= t + 150) {
    const e = S.file.shift();
    if (e.y === CONFIG) {
      const j = new TextDecoder().decode(e.d);
      if (j !== S.codec || !S.dec) {
        if (!S.dec) S.dec = decodeur(S);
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
    const c = $('lvC');
    if (c.width !== im.displayWidth || c.height !== im.displayHeight) { c.width = im.displayWidth; c.height = im.displayHeight; }
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    S.vues++; S.derniere = t; im.close(); c.hidden = false;
  }
  // Si le navigateur oublie de redessiner, on continue quand même
  let fait = false;
  const va = () => { if (!fait) { fait = true; tourne(); } };
  requestAnimationFrame(va); setTimeout(() => { if (!document.hidden) va(); }, 250);
}
function ecoute() {
  const s = S, ws = new WebSocket(adresse(s.salle, 'voir'));
  ws.binaryType = 'arraybuffer'; s.ws = ws; envois = [];
  ws.onopen = async () => { if (X.inscrit()) try { const j = await X.jeton(); if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'droits', jeton: j })); } catch (e) {} };
  ws.onmessage = e => {
    if (S !== s || s.ws !== ws) return;
    if (typeof e.data !== 'string') return recoit(e.data);
    const m = JSON.parse(e.data);
    if (m.t === 'live') { s.live = true; s.essais = 0; dit('🔴 En direct'); }
    if (m.t === 'attente') { s.live = false; dit('⏳ Le réseau de la personne qui filme a coupé. Ça reprendra tout seul.'); }
    if (m.t === 'score') { noms = Array.isArray(m.eq) ? m.eq.slice(0, 2).map(String) : null; dessus = !!m.yt; if (dessus) { $('lvYt').hidden = false; $('lvYt').textContent = '📺 Ce live est aussi diffusé sur la chaîne YouTube du club.'; } scoreRecu(m.s); }
    if (m.t === 'nb') spectateurs(m.n);
    bavarde(m);
    if (m.t === 'droits') { boutonScore(!!m.marque, !!m.demande); $('lvCoupe').hidden = !m.sup; modo = !!m.admin; montreMots(); }
    if (m.t === 'marque') { envois = []; boutonScore(m.ok, false); info(m.m); if (m.ok && navigator.vibrate) navigator.vibrate(150); }
    if (m.t === 'fin' && /^[0-9a-f]{24}$/.test(m.vers)) return suit(m.vers);
    if (m.t === 'fin') { suite = { salle: s.salle, ev, nom: s.nom, t: Date.now() }; return quitte(m.m + ' S’il est relancé, l’image reviendra ici toute seule.'); }
    if (m.t === 'non') quitte(m.m);
  };
  ws.onclose = async () => {
    if (S !== s || s.ws !== ws || s.pause) return;
    dit('⚠️ Réseau coupé, on réessaie…');
    await attend(Math.min(5000, 700 * ++s.essais));
    if (S === s && s.ws === ws && !s.pause) ecoute();
  };
}
// Live relancé par la même personne : on passe sur le nouveau sans rien toucher, son compris
function suit(id) {
  const a = S.audio, l = { id, ev, nom: S.nom }; S.audio = null;
  quitte(''); regarder(id, l);
  if (S && a) { S.audio = a; if (a.state === 'running') { $('lvSon').dataset.on = '1'; $('lvSon').textContent = '🔇 Couper le son'; } } else if (a) a.close();
}
function regarder(id, connu) {
  const l = X.lives().find(x => x.id === id) || connu;
  if (F || S || demarre || !l) return;
  suite = null;
  if (!window.VideoDecoder) return dit('Ce navigateur est trop ancien pour regarder le live. Mettez-le à jour.');
  ev = l.ev;
  S = { salle: id, nom: l.nom, file: [], images: [], ecart: null, min: 1e9, suite: 0, octets: 0, vues: 0, essais: 0, codec: '', dec: null, derniere: 0, recu: performance.now() };
  joue(true, 'voir'); $('lvSon').hidden = false; dit('Connexion au live…');
  if (canal) canal.postMessage('voir');
  ecoute(); tourne(); eveil();
  let n = 0;
  S.mesure = setInterval(() => {
    if (!S) return;
    toujoursLa(); if (!S) return;
    if (S.pause) return dit('⏸ En pause');
    if (!$('lvC').hidden) $('lvEtat').textContent = Math.round(S.octets / 1e6) + ' Mo utilisés';
    if (S.live) dit(performance.now() - S.derniere > 4000 && S.derniere ? '⏸ L’image est en pause, ça va reprendre.' : '🔴 En direct');
    if (S.live && !S.pause && performance.now() - S.recu > 8000) { S.recu = performance.now(); const w = S.ws; ecoute(); w.close(); }
    // Trop de réserve : on se rapproche du direct
    if (++n % 10 === 0 || (S.min < 1e9 && S.min > 4000)) { if (S.min < 1e9 && S.min > 1500) { S.ecart -= S.min - MARGE; S.suite = 0; } S.min = 1e9; }
  }, 2000);
}
// Une seule fenêtre à la fois regarde le live sur un même téléphone : la dernière ouverte
let canal = null; try { canal = new BroadcastChannel('aslm-live'); canal.onmessage = () => { if (S) { suite = null; quitte('Le live est ouvert dans une autre fenêtre de ce téléphone.'); } }; } catch (e) {}
// Appli laissée en arrière-plan pendant qu'on regarde : on coupe après 1 minute (la 4G continuerait), on reprend au retour
let absent = null;
document.addEventListener('visibilitychange', () => {
  clearTimeout(absent);
  if (!S) return;
  if (document.hidden) absent = setTimeout(() => { if (S && document.hidden) { S.pause = true; S.ws.close(); } }, PAUSE);
  else if (S.pause) { finQuestion(); signe(); reprendVue(); }
});
function quitte(t) {
  const s = S; S = null;
  if (!s) return;
  clearInterval(s.mesure); if (s.ws) s.ws.close(); s.images.forEach(i => i.close());
  if (s.dec && s.dec.state !== 'closed') s.dec.close();
  if (s.audio) s.audio.close();
  fini(t);
}

// ---------- Boutons ----------
V.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.voir) return regarder(b.dataset.voir);
  if (b.dataset.pt) return point(b.dataset.pt);
  if (b.dataset.em) return emoji(+b.dataset.em);
  if (b.dataset.cache) return envoieOrdre({ t: 'cache', id: +b.dataset.cache });
  if (b.dataset.bloque) { if (confirm('Bloquer cette personne ? Ses messages sont effacés et elle ne peut plus écrire sur ce live.')) envoieOrdre({ t: 'bloque', id: +b.dataset.bloque }); return; }
  if (b.id === 'lvEnv') return ecrit();
  if (b.id === 'lvFerme') return envoieOrdre({ t: 'ferme', v: !clos });
  if (b.id === 'lvGo') return filmer($('lvEv').value, $('lvEv').value[0] === 'm' ? null : nomsDonnes(), !!$('lvYtC') && $('lvYtC').checked);
  if (b.id === 'lvQui') return X.presente();
  if (b.id === 'lvMic' || b.id === 'lvMicP') return basculeSon();
  if (b.id === 'lvCam') return tourneCamera();
  if (b.id === 'lvPlein') return plein(!$('lvEcran').classList.contains('plein'));
  if (b.id === 'lvStop' || b.id === 'lvStopP') { if (confirm('Arrêter le live pour tout le monde ?')) arrete('Live arrêté. Merci d’avoir filmé !'); return; }
  if (b.id === 'lvRet') return quitte('');
  if (b.id === 'lvTenir') { if (envoieOrdre({ t: 'demande' })) boutonScore(false, true); return; }
  if (b.id === 'lvPause' || b.id === 'lvPauseP') return basculePause();
  if (b.id === 'lvCoupe') { if (confirm('Arrêter ce live pour tout le monde ? Il pourra être relancé tout de suite.')) envoieOrdre({ t: 'coupe' }); return; }
  if (b.dataset.oui) return envoieOrdre({ t: 'repond', uid: b.dataset.oui, ok: true });
  if (b.dataset.non) return envoieOrdre({ t: 'repond', uid: b.dataset.non, ok: false });
  if (b.id === 'lvReprend') return envoieOrdre({ t: 'repond', retire: true });
  if (b.id === 'lvPart') { if (F && !confirm('La vidéo se met en pause pendant que vous êtes dans WhatsApp. Revenez vite : après 1 minute, le live peut s’arrêter.')) return; return X.partage(ev); }
  if (b.id === 'lvAvant') return X.partage($('lvEv').value, true);
  if (b.dataset.wl) return X.partage(b.dataset.wl);
  if (b.id === 'lvSon' && S) {
    const s = S; if (!s.audio) s.audio = new (window.AudioContext || window.webkitAudioContext)();
    const on = b.dataset.on !== '1';
    try { await (on ? s.audio.resume() : s.audio.suspend()); } catch (x) {}
    if (S !== s) return;
    s.suite = 0; b.dataset.on = on ? '1' : ''; b.textContent = on ? '🔇 Couper le son' : '🔊 Mettre le son';
  }
});
// Appli fermée ou rechargée en plein live : le live se ferme et les spectateurs sont prévenus
addEventListener('pagehide', () => { if (F && F.ws && F.ws.readyState === 1) F.ws.send('{"t":"fin","quitte":1}'); });
addEventListener('beforeunload', e => { if (F) e.preventDefault(); });
liste();
return { sors: () => { suite = null; if (F) arrete(''); else quitte(''); }, liste, actif: () => !!(F || S || demarre), filme: () => !!(F || demarre), part: () => quitte('') };
};
})();
