// Planning ASLM Volley — https://aslmvolleyball06.github.io
// Données : data.json (FFVB, mis à jour par GitHub Actions), creneaux.json (entraînements),
// Firebase (présences, covoiturage, annonce, créneaux ajoutés par les responsables, rappels).
(async()=>{
const ISO=/^\d{4}-\d\d-\d\d$/;
const MIN_JOUEURS=6;
const VILLES={'ASLM':'Cannes','AS Cannes':'Cannes','Biot':'Biot','OAJLP':'Antibes','US Cagnes':'Cagnes-sur-Mer','ES Villeneuve':'Villeneuve-Loubet','Mandelieu':'Mandelieu-la-Napoule','PGVB':'Grasse','COV':'Valbonne'};
const GYMS=['Capron','Vallergues','Broussailles'];
const $=s=>document.querySelector(s);
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const iso=dt=>`${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}`;
const pd=s=>{const[y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const ls={get:k=>{try{return localStorage.getItem(k)}catch(_){return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch(_){}}};

if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});

let D,C;
try{[D,C]=await Promise.all(['data.json','creneaux.json'].map(f=>fetch(f,{cache:'no-cache'}).then(r=>{if(!r.ok)throw new Error(f);return r.json()})))}
catch(_){document.querySelector('main').innerHTML='<p class="empty">Impossible de charger le planning. Vérifiez votre connexion puis rechargez la page.</p>';return}

// ---------- Matchs FFVB ----------
const MAJ=String(D.verifie||'').slice(0,10);
const COURT={APA:'Élite / Accession A',HPB:'Honneur B'},POULE={},M=[],CL={1:[],2:[]};
for(const[p,P]of Object.entries(D.poules||{})){
  if(p==='APA')CL[1]=P.classement||[];if(p==='HPB')CL[2]=P.classement||[];
  for(const m of P.matchs||[]){
    if(!ISO.test(m.d))continue;
    for(const side of[m.a,m.b]){const k=/^ASLM ([123])$/.exec(side);if(!k)continue;const e=+k[1];POULE[e]=COURT[p]||String(P.nom||'');
      const autre=side===m.a?m.b:m.a,j=+m.j||0;
      if(autre==='xxxxx')M.push({e,j,d:m.d,x:1});
      else M.push({e,j,d:m.d,h:/^\d\d:\d\d$/.test(m.h)?m.h:'',a:String(m.a),b:String(m.b),r:/^\d-\d$/.test(m.r)?m.r:undefined,s:m.s?String(m.s):'',l:m.l?String(m.l):''})}}}
// Matchs de test (creneaux.json > matchs_test), pour essayer l'appli
for(const[i,t]of(C.matchs_test||[]).entries()){if(!t||!ISO.test(t.date))continue;const e=[1,2,3].includes(+t.equipe)?+t.equipe:1;
  M.push({e,j:'T'+(i+1),d:t.date,h:/^\d\d:\d\d$/.test(t.heure)?t.heure:'',a:String(t.domicile||'ASLM '+e),b:String(t.exterieur||'Équipe TEST'),l:t.lieu?String(t.lieu):'',test:1})}
for(const k of[1,2])CL[k]=CL[k].map(r=>[String(r[0]),+r[1]||0,+r[2]||0,+r[3]||0,+r[4]||0,String(r[5]||'')]);
const derby=m=>m.a.startsWith('ASLM')&&m.b.startsWith('ASLM');
const mid=m=>derby(m)?'mD'+m.d:'m'+m.e+'-'+m.j;
const home=m=>m.a===`ASLM ${m.e}`;
const out=m=>{if(!m.r)return null;const[x,y]=m.r.split('-').map(Number);return (home(m)?x>y:y>x)?'W':'L'};

// ---------- Entraînements ----------
let SC={},SCOPEN=new Set();   // scores saisis par le club (Firebase config/scores)
let EXTRA={ajouts:[],suppr:[]};   // modifié par les responsables (Firebase config/creneaux)
let T=[];
const tid=t=>'t'+t.d+'-'+t.g;
function buildT(){
  const L=[];
  for(const c of C.rotation||[]){if(!ISO.test(c.date))continue;L.push({d:c.date,g:String(c.gymnase||''),q:(c.equipes||[]).map(Number).filter(n=>n>=1&&n<=3),n:c.note?String(c.note):'',f:c.libre?1:0,tag:c.tag?String(c.tag).slice(0,40):''})}
  const J=C.jeudis||{};
  if(ISO.test(J.du)&&ISO.test(J.au)){
    const sauf=new Set(J.sauf||[]),homeThu=new Set(M.filter(m=>!m.x&&m.a.startsWith('ASLM')&&pd(m.d).getDay()===4).map(m=>m.d));
    for(let dt=pd(J.du);dt<=pd(J.au);dt.setDate(dt.getDate()+7)){const d=iso(dt);if(dt.getDay()!==4||sauf.has(d))continue;
      const hm=homeThu.has(d)?M.find(m=>!m.x&&m.d===d&&m.a.startsWith('ASLM')):null,jouent=new Set(M.filter(m=>!m.x&&m.d===d).map(m=>m.e)),autres=hm?[1,2,3].filter(e=>!jouent.has(e)):[];
      if(J.capron)L.push({d,g:'Capron',q:autres,lo:String(J.capron),n:hm?`Broussailles pris par le match ${derby(hm)?hm.a+' – '+hm.b:hm.a}${hm.h?' ('+hm.h.replace(':','h')+')':''} : ${autres.length?autres.map(e=>'ASLM '+e).join(' et ')+(autres.length>1?' s’entraînent':' s’entraîne')+' à Capron':'entraînement Loisir seulement'}`:''});
      const libres=[1,2,3].filter(e=>!jouent.has(e));if(J.broussailles&&!hm&&libres.length)L.push({d,g:'Broussailles',q:libres,ch:1,n:String(J.broussailles)+(libres.length<3?` (${[1,2,3].filter(e=>jouent.has(e)).map(e=>'ASLM '+e).join(' et ')} en match à l’extérieur)`:'')})}}
  for(const a of EXTRA.ajouts||[]){if(!a||!ISO.test(a.date))continue;
    L.push({d:a.date,g:String(a.gymnase||'').slice(0,40),q:(a.equipes||[]).map(Number).filter(n=>n>=1&&n<=3),n:a.note?String(a.note).slice(0,140):'',lo:a.loisir?'Avec l’équipe Loisir':'',h:/^\d\d:\d\d$/.test(a.heure)?a.heure:'',aj:1})}
  const del=new Set(EXTRA.suppr||[]);
  T=L.filter(t=>t.aj||!del.has(tid(t)));
}
buildT();

// ---------- Affichage ----------
const now=new Date(),TODAY=iso(now);
const fWd=new Intl.DateTimeFormat('fr-FR',{weekday:'short'}),fLong=new Intl.DateTimeFormat('fr-FR',{weekday:'long',day:'numeric',month:'long'}),fMon=new Intl.DateTimeFormat('fr-FR',{month:'long',year:'numeric'});
const col=e=>`var(--e${e})`;
const TL={1:'ASLM 1',2:'ASLM 2',3:'ASLM 3',4:'Loisir'};
let team=+ls.get('aslm-team')||0;
if(ISO.test(MAJ))$('#maj').textContent='Données FFVB du '+fLong.format(pd(MAJ)).replace(/^\w+ /,'');
const mine=m=>!team||m.e===team;
const dup=m=>!team&&!m.x&&derby(m)&&!home(m);   // un derby n'est affiché qu'une fois dans « Tous »
const events=()=>{
  const ev=[];
  for(const m of M){if(!mine(m)||dup(m))continue;ev.push({d:m.d,k:'m',m})}
  for(const t of T){if(team===4?!(t.lo||!t.q.length):(team&&(t.q.length?!t.q.includes(team):!!t.lo)))continue;ev.push({d:t.d,k:'t',t})}
  return ev.sort((a,b)=>a.d.localeCompare(b.d)||(a.k===b.k?0:a.k==='t'?-1:1));
};
const ville=m=>{for(const[k,v]of Object.entries(VILLES))if(m.a.startsWith(k))return v;return 'Alpes-Maritimes'};
const mapsUrl=(lieu,v)=>'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent((/gymnase|salle|complexe|omnisport|palais/i.test(lieu)?lieu:'Gymnase '+lieu)+', '+v);
const prRow=(id,up,ch)=>up?`<div class="pr" data-ev="${esc(id)}"${ch?' data-ch="1"':''}></div>`:'';
const okScore=r=>{const m=/^([0-3])-([0-3])$/.exec(r||'');return !!m&&(m[1]==='3')!==(m[2]==='3')};
const setRow=(u='',v='')=>`<div class="srow"><b class="sn"></b><input type="number" inputmode="numeric" min="0" max="60" value="${esc(u)}" data-sa aria-label="Points équipe domicile"><span>–</span><input type="number" inputmode="numeric" min="0" max="60" value="${esc(v)}" data-sb aria-label="Points équipe extérieur"><button type="button" class="rm" data-rmset aria-label="Supprimer ce set">✕</button></div>`;
// Lit les sets saisis : [[25,20],[22,25]…] et le score en sets
function lireSets(f){
  const sets=[...f.querySelectorAll('.srow')].map(r=>[r.querySelector('[data-sa]').value,r.querySelector('[data-sb]').value]).filter(([u,v])=>u!==''||v!=='').map(([u,v])=>[+u,+v]);
  let wa=0,wb=0,bad=false;for(const[u,v]of sets){if(!(u>=0&&v>=0&&u<=60&&v<=60)||u===v)bad=true;else if(u>v)wa++;else wb++}
  return{sets,r:wa+'-'+wb,bad};
}
// Saisie en cours, gardée si l'écran est redessiné (autre score, annonce, changement d'équipe…)
const SCB={};
const noteSets=f=>{SCB[f.dataset.scf]=[...f.querySelectorAll('.srow')].map(r=>[r.querySelector('[data-sa]').value,r.querySelector('[data-sb]').value]);majSets(f)};
const APT={};   // apéro « Autre » : texte tapé, pas encore enregistré
// Le champ où la personne est en train d'écrire est remis tel quel : ni texte, ni curseur, ni clavier perdus
function gardeSaisie(dessine){
  const a=document.activeElement,z=a&&a.tagName==='INPUT'&&a.closest('[data-scf],.apo'),v=z&&z.closest('section'),t=z&&z.closest('.tch'),
    ou=z&&(t?`.tch[data-tch="${CSS.escape(t.dataset.tch)}"] .apo`:`[data-scf="${CSS.escape(z.dataset.scf)}"]`);
  dessine();
  for(const f of document.querySelectorAll('[data-scf]'))majSets(f);
  if(z&&v&&!a.isConnected){const n=v.querySelector(ou);if(n){n.replaceWith(z);a.focus({preventScroll:true})}}
}
function majSets(f){
  [...f.querySelectorAll('.srow')].forEach((r,i)=>r.querySelector('.sn').textContent=i+1);
  f.querySelector('[data-addset]').hidden=f.querySelectorAll('.srow').length>=5;
  const{sets,r,bad}=lireSets(f),el=f.querySelector('[data-sres]');
  el.textContent=!sets.length?'Ajoutez les sets un par un.':bad?'⚠️ Un set est incomplet ou à égalité.':okScore(r)?`Résultat : ${r} ✅`:`Score en sets : ${r} (il faut 3 sets gagnants pour finir le match)`;
}
const clubBlock=m=>{
  const id=mid(m),x=SC[id],can=ADMIN&&m.d<=TODAY;if(!(x&&okScore(x.r))&&!can)return'';
  let h='';
  if(x&&okScore(x.r)){const same=m.r?m.r===x.r:null;
    h+=`<div class="club ${same===false?'diff':same?'same':''}">📝 Score saisi par ${x.par?esc(x.par):'le club'} : <b>${esc(x.r)}</b>${x.s?` <small>(${esc(x.s)})</small>`:''}<br><small>${same===null?'⏳ En attente du résultat sur le site FFVB':same?'✅ Identique au site FFVB':`⚠️ Différent du site FFVB, qui indique ${esc(m.r)} : à vérifier !`}</small></div>`}
  if(can){
    if(SCOPEN.has(id)){
      const prev=(x&&x.s||'').split(',').map(t=>/^\s*(\d{1,2})\s*[-:]\s*(\d{1,2})\s*$/.exec(t)).filter(Boolean).map(q=>[q[1],q[2]]);
      const rows=(SCB[id]||(prev.length?prev:[['','']])).map(([u,v])=>setRow(u,v)).join('');
      h+=`<div class="scf" data-scf="${esc(id)}"><div class="sth"><span>Set</span><span>${esc(m.a)}</span><span></span><span>${esc(m.b)}</span><span></span></div>
      <div class="sets2">${rows}</div>
      <button type="button" class="lnk" data-addset>＋ Ajouter un set</button>
      <p class="sres" data-sres></p>
      <div class="chk"><button type="button" class="btn" data-scsave>Enregistrer</button><button type="button" class="lnk" data-sccancel>Annuler</button>${x?'<button type="button" class="lnk ko" data-scdel>Effacer</button>':''}</div></div>`}
    else h+=`<div class="acts"><button type="button" data-sc="${esc(id)}">✏️ ${x?'Modifier':'Saisir'} le score du club</button></div>`;
  }
  return h;
};
const pnBox=id=>`<div class="pn" data-pn="${esc(id)}"></div>`;
const mCard=(m,up)=>{
  const c=col(m.e);
  if(m.x)return `<div class="it" style="--c:${c}"><div class="k"><strong>ASLM ${m.e}</strong><span>Journée ${m.j}</span></div><div class="t">Exempt — pas de match cette journée</div></div>`;
  const o=out(m),dom=home(m),id=mid(m);
  const sc=m.r?`<span class="badge ${o}" style="--rc:var(--${o==='W'?'win':'loss'})">${o==='W'?'Gagné':'Perdu'} ${esc(m.r)}</span>`:'';
  const acts=up&&!m.r?`<div class="acts">${m.l?`<a href="${esc(mapsUrl(m.l,ville(m)))}" target="_blank" rel="noopener">🧭 Y aller</a>`:''}<button type="button" data-ics="${esc(id)}">📅 Ajouter à mon agenda</button><button type="button" class="wa" data-wa="${esc(id)}">💬 Partager sur WhatsApp</button></div>`:'';
  const away=!dom&&!derby(m);
  return `<div class="it" style="--c:${c}"><div class="k"><strong>ASLM ${m.e}</strong><span>${derby(m)?'Derby du club':dom?'Domicile':'Extérieur'}</span><span>${m.test?'<b class="ko">MATCH DE TEST</b>':`J${m.j} · ${esc(POULE[m.e]||'')}`}</span></div>
  <div class="t"><span class="h">${esc(m.h)}</span>${esc(m.a)} – ${esc(m.b)}${sc}</div>${m.l?`<div class="k">📍 ${esc(m.l)}${/romilly/i.test(m.l)?' (Broussailles)':''}</div>`:''}${acts}${clubBlock(m)}
  ${up&&!m.r?`<div class="eff" data-eff="${esc(id)}"${derby(m)?' data-derby="1"':''}></div>`:''}${prRow(id,up&&!m.r)}${up&&!m.r&&away?`<div class="cov" data-cov="${esc(id)}"></div>`:''}${up&&!m.r&&!away?`<div class="tch" data-tch="${esc(id)}"></div>`:''}${up&&!m.r?pnBox(id):''}</div>`;
};
const tCard=(t,up)=>`<div class="it tr" style="--c:${t.tag?'var(--loss)':t.q.length===1?col(t.q[0]):t.lo?'var(--lo)':'var(--mut)'}"><div class="k"><span>Entraînement${t.h?' · '+esc(t.h):''} · gymnase ${esc(t.g)}</span>${ADMIN&&EDIT&&up?`<button type="button" class="del" data-del="${esc(tid(t))}"${t.aj?' data-aj':''}>Supprimer</button>`:''}</div>
  <div class="tags">${t.q.map(e=>`<span class="tag" style="--c:${col(e)}">Équipe ${e}</span>`).join('')}${t.lo?`<span class="tag" style="--c:var(--lo)">${esc(t.lo)}</span>`:''}${t.tag?`<span class="tag" style="--c:var(--loss)">${esc(t.tag)}</span>`:''}</div>${t.n?`<div class="t">${esc(t.n)}</div>`:''}
  ${up&&!t.f?`<div class="acts"><a href="${esc(mapsUrl(t.g,'Cannes'))}" target="_blank" rel="noopener">🧭 Y aller</a></div>`:''}${t.f?'':prRow(tid(t),up,t.ch)}</div>`;
const dayList=(ev,up)=>{
  let html='',lastM='',i=0;
  while(i<ev.length){const d=ev[i].d,dt=pd(d),mo=fMon.format(dt);
    if(mo!==lastM){html+=`<h2 class="month">${mo}</h2>`;lastM=mo}
    const its=[];while(i<ev.length&&ev[i].d===d){its.push(ev[i].k==='m'?mCard(ev[i].m,up):tCard(ev[i].t,up));i++}
    html+=`<div class="day${d===TODAY?' today':''}"><div class="dn"><b>${dt.getDate()}</b><small>${fWd.format(dt).replace('.','')}</small></div><div class="items">${its.join('')}</div></div>`}
  return html;
};
const renderNext=()=>{
  const n=M.filter(m=>mine(m)&&!dup(m)&&!m.x&&!resDe(m)&&m.d>=TODAY).sort((a,b)=>(a.d+a.h).localeCompare(b.d+b.h))[0];
  if(!n){$('#next').innerHTML='';return}
  if(team===4){$('#next').innerHTML='';return}
  $('#next').innerHTML=`<a class="next" href="#matchs"><p class="lab">Prochain match${team?'':' du club'} · ASLM ${n.e}<span>Voir ›</span></p><p class="when">${fLong.format(pd(n.d))} · ${esc(n.h)}</p>
  <div class="vs"><b>${esc(n.a)}</b><em>VS</em><b>${esc(n.b)}</b></div><p class="where">${n.l?'📍 '+esc(n.l)+' · ':''}${home(n)?'À domicile':'À l’extérieur'}</p></a>`;
};
const renderAgenda=()=>gardeSaisie(()=>{
  $('#editBar').hidden=!(ADMIN&&EDIT);
  const ev=events(),up=ev.filter(e=>e.d>=TODAY),past=ev.filter(e=>e.d<TODAY).reverse();
  $('#agendaList').innerHTML=up.length?dayList(up,1):'<p class="empty">Rien de prévu pour l’instant.</p>';
  $('#pastList').innerHTML=dayList(past);
  renderNext();renderMatchs();fillPres();
});
// Bilan des matchs joués : qui gagne, classement entre les équipes du club, détail de l'équipe choisie
const resDe=m=>{if(m.r)return m.r;const x=SC[mid(m)];return x&&okScore(x.r)?x.r:''};
const setsDe=m=>/forfait|pénalité/i.test(m.s)?null:String(m.r?m.s:(SC[mid(m)]||{}).s||'').split(',').map(t=>/(\d{1,2})\s*[-:]\s*(\d{1,2})/.exec(t)).filter(Boolean).map(q=>home(m)?[+q[1],+q[2]]:[+q[2],+q[1]]);
const bilan=e=>{
  const b={e,j:0,g:0,p:0,sg:0,sp:0,pg:0,pp:0,dg:0,dp:0,eg:0,ep:0,f:[],att:0,top:null,serre:0};
  for(const m of M.filter(m=>m.e===e&&!m.x&&!m.test&&resDe(m)).sort((x,y)=>x.d.localeCompare(y.d))){
    const r=resDe(m),q=r.split('-').map(Number),[n,a]=home(m)?q:[q[1],q[0]],w=n>a,L=setsDe(m);
    b.j++;b[w?'g':'p']++;b.sg+=n;b.sp+=a;b[(home(m)?'d':'e')+(w?'g':'p')]++;b.f.push({w,m,r});if(!m.r)b.att++;
    if(L){for(const[u,v]of L){b.pg+=u;b.pp+=v}if(n+a===5)b.serre++;
      const ec=n-a,pt=L.reduce((s,[u,v])=>s+u-v,0);if(w&&(!b.top||ec>b.top.ec||(ec===b.top.ec&&pt>b.top.pt)))b.top={ec,pt,m,r}}}
  return b};
const renderBilan=()=>{
  const el=$('#bilan'),B=[1,2,3].map(bilan).filter(b=>b.j);el.hidden=!B.length||team===4;if(el.hidden)return;
  const pc=b=>Math.round(100*b.g/b.j),s=(n,x,y)=>n+' '+(n>1?y:x);
  B.sort((x,y)=>y.g/y.j-x.g/x.j||(y.sg/(y.sg+y.sp))-(x.sg/(x.sg+x.sp))||x.e-y.e);
  const forme=b=>`<span class="fo">${b.f.slice(-5).map(x=>`<i class="${x.w?'W':'L'}" title="${esc(x.m.a)} – ${esc(x.m.b)} : ${esc(x.r)}">${x.w?'V':'D'}</i>`).join('')}</span>`;
  let h=`<h2>🏆 Classement du club</h2><table><thead><tr><th></th><th>Équipe</th><th>Gagnés</th><th>Perdus</th><th>%</th><th>Forme</th></tr></thead><tbody>${B.map((b,i)=>`<tr class="${!team||team===b.e?'me':''}" style="--c:${col(b.e)}"><td>${['🥇','🥈','🥉'][i]}</td><td>ASLM ${b.e}</td><td class="ok">${b.g}</td><td class="ko">${b.p}</td><td class="pts">${pc(b)}</td><td>${forme(b)}</td></tr>`).join('')}</tbody></table>`;
  const b=team&&B.find(x=>x.e===team);
  if(b){
    const cl=CL[team===1?1:2],i=cl.findIndex(r=>r[0]==='ASLM '+team),d=b.f[b.f.length-1].w;let n=0;for(const x of b.f.slice().reverse()){if(x.w!==d)break;n++}
    const li=[i>=0?['📊 Dans la poule',`${i+1}${i?'e':'er'} sur ${cl.length} · ${s(cl[i][1],'point','points')}`]:0,['🏠 À domicile',`${s(b.dg,'gagné','gagnés')} · ${s(b.dp,'perdu','perdus')}`],['🚗 À l’extérieur',`${s(b.eg,'gagné','gagnés')} · ${s(b.ep,'perdu','perdus')}`],
      ['🏐 Sets',`${s(b.sg,'gagné','gagnés')} · ${s(b.sp,'perdu','perdus')}`],b.pg+b.pp?['🔢 Points',`${b.pg} marqués · ${b.pp} encaissés`]:0,[d?'🔥 En ce moment':'💪 En ce moment',n>1?`${n} ${d?'victoires':'défaites'} de suite`:`dernier match ${d?'gagné':'perdu'}`],
      b.serre?['⏱️ Matchs en 5 sets',String(b.serre)]:0,b.top?['⭐ Plus belle victoire',`${esc(b.top.r)} · ${esc(b.top.m.a)} – ${esc(b.top.m.b)}`]:0].filter(Boolean);
    h+=`<dl style="--c:${col(team)}">${li.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`}
  else{const g=B.reduce((t,x)=>t+x.g,0),p=B.reduce((t,x)=>t+x.p,0),D=new Set(M.filter(m=>!m.x&&derby(m)&&resDe(m)).map(mid)).size;
    h+=`<p class="src">Les trois équipes ensemble : <b>${s(g,'match gagné','matchs gagnés')}</b>, <b>${s(p,'perdu','perdus')}</b>.${D?` Un derby compte pour les deux équipes : une victoire et une défaite.`:''} Choisissez une équipe en haut pour voir le détail.</p>`}
  const att=(team?(b?b.att:0):B.reduce((t,x)=>t+x.att,0));if(att)h+=`<p class="src">⏳ ${s(att,'résultat saisi par le club, en attente','résultats saisis par le club, en attente')} sur le site FFVB.</p>`;
  el.innerHTML=h;
};
const gagnant=(m,r)=>{const[x,y]=r.split('-').map(Number);return x>y?`<b class="vq">🏆 ${esc(m.a)}</b> – ${esc(m.b)}`:`${esc(m.a)} – <b class="vq">🏆 ${esc(m.b)}</b>`};
const renderRes=()=>gardeSaisie(()=>{
  renderBilan();
  const r=M.filter(m=>mine(m)&&!dup(m)&&!m.x&&(m.r||(SC[mid(m)]&&okScore(SC[mid(m)].r)))).sort((a,b)=>b.d.localeCompare(a.d));
  $('#resList').innerHTML=r.length?r.map(m=>{const o=out(m);if(!m.r){const p=out({...m,r:SC[mid(m)].r});return `<div class="day"><div class="dn"><b>${pd(m.d).getDate()}</b><small>${fWd.format(pd(m.d)).replace('.','')} ${pd(m.d).toLocaleDateString('fr-FR',{month:'short'})}</small></div>
  <div class="it ${p}" style="--c:${col(m.e)}"><div class="k"><strong>ASLM ${m.e}</strong><span>J${m.j} · ${esc(POULE[m.e]||'')}</span></div><div class="res"><div class="t">${gagnant(m,SC[mid(m)].r)}<span class="badge">${p==='W'?'Gagné':'Perdu'}</span></div><div class="sc">${esc(SC[mid(m)].r)}</div></div>${clubBlock(m)}${pnBox(mid(m))}</div></div>`}return `<div class="day"><div class="dn"><b>${pd(m.d).getDate()}</b><small>${fWd.format(pd(m.d)).replace('.','')} ${pd(m.d).toLocaleDateString('fr-FR',{month:'short'})}</small></div>
  <div class="it ${o}" style="--c:${col(m.e)}"><div class="k"><strong>ASLM ${m.e}</strong><span>J${m.j} · ${esc(POULE[m.e]||'')}</span></div>
  <div class="res"><div class="t">${gagnant(m,m.r)}<span class="badge">${o==='W'?'Gagné':'Perdu'}</span></div><div class="sc">${esc(m.r)}</div><div class="sets">${esc(m.s)}</div></div>${clubBlock(m)}${pnBox(mid(m))}</div></div>`}).join(''):'<p class="empty">Aucun résultat.</p>';
  fillPronos();
});
const renderTables=()=>{
  const ps=team===1?[1]:team===2||team===3?[2]:[1,2];
  $('#tables').innerHTML=ps.map(p=>`<div class="tbl"><h2>${p===1?'Élite / Accession — poule A':'Honneur — poule B'}</h2><p>${p===1?'ASLM 1':'ASLM 2 et ASLM 3'} · 2026/2027</p>
  <table><thead><tr><th>#</th><th>Équipe</th><th>Pts</th><th>J</th><th>G</th><th>P</th><th>Sets</th></tr></thead><tbody>
  ${CL[p].map((r,i)=>{const me=/^ASLM (\d)$/.exec(r[0]);return `<tr class="${me?'me':''}" style="${me?'--c:'+col(me[1]):''}"><td>${i+1}</td><td>${esc(r[0])}</td><td class="pts">${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td><td>${r[4]}</td><td>${esc(r[5])}</td></tr>`}).join('')}
  </tbody></table></div>`).join('')+ps.flatMap(p=>CL[p]).filter(r=>r[1]<0).map(r=>`<p class="src">${esc(r[0])} : total négatif à cause de forfaits ou de pénalités.</p>`).join('');
};
// Assiduité : présences de la saison (événements passés)
function renderStats(){
  const el=$('#statsList');
  if(!live()){el.innerHTML=`<p class="empty">${state==='off'&&self.FIREBASE_CONFIG?'Chargement des présences…':'Les présences ne sont pas disponibles pour le moment.'}</p>`;return}
  const kind={};
  for(const m of M)if(!m.x&&m.d<TODAY&&mine(m))kind[mid(m)]='m';
  for(const t of T)if(t.d<TODAY&&!t.f&&(team===4?(t.lo||!t.q.length):(!team||(t.q.length?t.q.includes(team):!t.lo))))kind[tid(t)]='t';
  const rows=[];
  for(const x of Object.values(PRES)){
    let pm=0,pt=0,ab=0;
    for(const[ev,v]of Object.entries(x.r||{})){const k=kind[ev];if(!k)continue;
      if(v==='A')ab++;else if(v==='P'||/^P[123]$/.test(v)){if(k==='m')pm++;else pt++}}
    if(pm+pt+ab)rows.push({n:clean(x.n)||'Sans pseudo',pm,pt,ab});
  }
  rows.sort((a,b)=>(b.pm+b.pt)-(a.pm+a.pt)||a.n.localeCompare(b.n,'fr'));
  const nm=Object.values(kind).filter(k=>k==='m').length,nt=Object.values(kind).filter(k=>k==='t').length;
  el.innerHTML=rows.length?`<p class="src">Saison 2026/2027${team?' · '+TL[team]:''} : ${nm} match${nm>1?'s':''} et ${nt} entraînement${nt>1?'s':''} déjà passés.</p>
  <table class="stats"><thead><tr><th>#</th><th>Joueur</th><th>Matchs</th><th>Entr.</th><th>Abs.</th></tr></thead><tbody>
  ${rows.map((r,i)=>`<tr><td>${i+1}</td><td>${esc(r.n)}</td><td class="pts">${r.pm}</td><td class="pts">${r.pt}</td><td>${r.ab}</td></tr>`).join('')}</tbody></table>`
  :'<p class="empty">Pas encore de présences enregistrées sur des dates passées.</p>';
}
// Onglet « Matchs » : uniquement les matchs (« Tous » : les trois équipes ; sinon ceux de l'équipe choisie en haut)
const renderMatchs=()=>{
  const L=M.filter(m=>!m.x&&mine(m)&&!dup(m)).sort((a,b)=>(a.d+a.h).localeCompare(b.d+b.h));
  // À venir : la même carte que dans l'agenda (présences, covoiturage, apéro, pronos…)
  const carte=m=>{if(!m.r&&m.d>=TODAY)return mCard(m,1);const o=derby(m)&&!team?'':out(m);return `<div class="it" style="--c:${col(m.e)}"><div class="k"><strong>${derby(m)&&!team?'Derby du club':'ASLM '+m.e}</strong><span>${derby(m)?(team?'Derby du club · ':''):home(m)?'Domicile · ':'Extérieur · '}${m.test?'<b class="ko">MATCH DE TEST</b>':`J${m.j}`}</span></div>
  <div class="t">${m.r?'':`<span class="h">${esc(m.h)}</span>`}${esc(m.a)} – ${esc(m.b)}${m.r?`<span class="badge" style="--rc:var(--${o==='W'?'win':o==='L'?'loss':'mut'})">${o==='W'?'Gagné ':o==='L'?'Perdu ':''}${esc(m.r)}</span>`:''}</div>${m.l&&!m.r?`<div class="k">📍 ${esc(m.l)}</div>`:''}${clubBlock(m)}</div>`};
  const liste=l=>{let h='',mo='';for(let i=0;i<l.length;){const d=l[i].d,dt=pd(d),t=fMon.format(dt);if(t!==mo){h+=`<h2 class="month">${t}</h2>`;mo=t}
    const its=[];while(i<l.length&&l[i].d===d)its.push(carte(l[i++]));
    h+=`<div class="day${d===TODAY?' today':''}"><div class="dn"><b>${dt.getDate()}</b><small>${fWd.format(dt).replace('.','')}</small></div><div class="items">${its.join('')}</div></div>`}return h};
  const av=L.filter(m=>!m.r&&m.d>=TODAY),ap=L.filter(m=>m.r||m.d<TODAY).reverse();
  $('#matchSrc').textContent=team===4?'':team?`Tous les matchs de l’équipe ${TL[team]}.`:'Tous les matchs du club : ASLM 1, ASLM 2 et ASLM 3.';
  if(team===4){$('#matchList').innerHTML='<p class="empty">L’équipe Loisir n’a pas de match de championnat.<br>Touchez « Tous » pour voir ceux du club.</p>';return}
  $('#matchList').innerHTML=`<h2 class="mt">À venir (${av.length})</h2>${liste(av)||'<p class="empty">Aucun match à venir.</p>'}<h2 class="mt">Déjà joués (${ap.length})</h2>${liste(ap)||'<p class="empty">Aucun match joué.</p>'}`;
};
const VER=+(/app\.js\?v=(\d+)/.exec((document.querySelector('script[src*="app.js"]')||{}).src)||[])[1]||0;
const VIEWS=['agenda','matchs','resultats','classements','presences','licences','live','responsable'];
let LIVE=null,LIVES=[],ENLIGNE=0,YOUTUBE=0;   // onglet Live (live.js), lives en cours, applis ouvertes
const render=()=>{
  for(const b of document.querySelectorAll('.chip'))b.setAttribute('aria-pressed',+b.dataset.t===team);
  renderAgenda();renderRes();renderTables();renderStats();renderAnnonce();renderLic();
};
const route=()=>{
  const v=VIEWS.includes(location.hash.slice(1))?location.hash.slice(1):'agenda';
  if(LIVE&&LIVE.actif()&&v!=='live'){if(LIVE.filme()){toast('Vous êtes en direct : arrêtez d’abord le live.');location.hash='#live';return}LIVE.part()}
  for(const s of VIEWS)$('#v-'+s).hidden=s!==v;
  for(const a of document.querySelectorAll('nav a')){if(a.hash==='#'+v)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')}
  if(v==='responsable')renderAdmin();
  if(v==='licences'){licErr='';renderLic()}
  if(v==='live')ouvreLive();
  majLive();window.scrollTo(0,0);
};

// ---------- Lives ----------
// Vidéo : live.js (chargé à l'ouverture de l'onglet) et serveur Cloudflare (dossier live/). Ici : liste des lives en cours.
const LIVE_URL='https://aslm-live.mikaelgillet81.workers.dev';
// Équipe d'un live : celle du match, sinon celle de la personne qui filme (1, 2 ou 3 ; 0 = aucune)
const equipeLive=ev=>{const m=matchDe(ev),q=m?+m.e:myQ();return[1,2,3].includes(q)?q:0};
const titreLive=ev=>{const m=matchDe(ev);return m?`${m.a} – ${m.b}`:ev==='entrainement'?'Entraînement ASLM':'ASLM en direct'};
function majLive(){
  const b=$('#enLive'),l=LIVES[0];
  $('#livePt').hidden=!l;b.hidden=!l||!$('#v-live').hidden;
  if(l)b.innerHTML=`<b>🔴 En direct · ${esc(LIVES.length>1?LIVES.length+' lives en cours':titreLive(l.ev))}</b><span>Regarder</span>`;
}
// Compteur sous le cadenas, visible par tous (numéro au hasard à chaque ouverture).
// Le serveur ne donne la liste des personnes qu'au super admin : il touche le rond vert.
const MOI=[...crypto.getRandomValues(new Uint8Array(8))].map(x=>x.toString(16).padStart(2,'0')).join('');
// Numéro de l'appareil, gardé : sert seulement à compter les appareils différents du jour (stats)
const APP=/^[0-9a-f]{16}$/.test(ls.get('aslm-app'))?ls.get('aslm-app'):(ls.set('aslm-app',MOI),MOI);
function majEnLigne(){
  const b=$('#enligne'),n=LIVES.reduce((s,l)=>s+(+l.nb||0),0);b.hidden=!ENLIGNE;if(b.hidden)return;
  const g=`🟢 ${+ENLIGNE}<i> en ligne</i>`;b.innerHTML=`${SUPER?`<button type="button" id="quiBtn" aria-label="Voir qui est en ligne">${g}</button>`:`<span title="Applis ouvertes en ce moment">${g}</span>`}${LIVES.length?`<span title="Personnes qui regardent le live">👀 ${n}<i> sur le live</i></span>`:''}`;
}
let MAJT=null;    // dernière demande « Actualiser tous les téléphones » déjà connue
let HORS=false;   // déconnecté par le super admin, jusqu'à la prochaine ouverture
async function chercheLives(){
  if(HORS)return;
  chercheLives.t=Date.now();
  try{const r=await fetch(LIVE_URL+'/etat?i='+MOI+'&a='+APP,{cache:'no-store',...(UID&&!chercheLives.connu?{method:'POST',body:await firebase.auth().currentUser.getIdToken()}:{})});if(!r.ok)throw 0;const x=await r.json(),L=x.lives;if(x.dehors){HORS=true;LIVES=[];ENLIGNE=0;if(LIVE)LIVE.sors();for(const d of document.querySelectorAll('dialog[open]'))d.close();$('#dehors').showModal();majLive();return}chercheLives.connu=!!x.connu;const mj=+x.maj||0;if(MAJT===null)MAJT=mj;else if(mj>MAJT){MAJT=mj;AUTO.pret='f'+mj;AUTO.geste=0;setTimeout(appliqueMaj,500)}ENLIGNE=+x.enligne||0;YOUTUBE=+x.yt||0;LIVES=Array.isArray(L)?L.filter(l=>l&&/^[0-9a-f]{24}$/.test(l.id)&&typeof l.ev==='string'):[]}
  catch(_){LIVES=[];ENLIGNE=0}
  majLive();majEnLigne();if(LIVE)LIVE.liste();
}
chercheLives.t=0;setTimeout(chercheLives,1200);
setInterval(()=>{if(document.hidden)return;const d=!$('#v-live').hidden&&!(LIVE&&LIVE.actif())?15e3:ADMIN?2e4:6e4;if(Date.now()-chercheLives.t>=d)chercheLives()},5e3);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)chercheLives();else if(navigator.sendBeacon)navigator.sendBeacon(LIVE_URL+'/parti?i='+MOI)});
async function quiEstLa(){
  const d=$('#qui'),c=$('#quiListe');if(!SUPER)return;
  if(!d.open)d.showModal();c.innerHTML='<p>Chargement…</p>';
  try{
    const r=await fetch(LIVE_URL+'/qui',{method:'POST',cache:'no-store',body:await firebase.auth().currentUser.getIdToken()}),x=await r.json();
    if(!Array.isArray(x.l))throw 0;
    // Une personne avec deux téléphones n'apparaît qu'une fois
    const P=new Map();let sans=0;
    const inc=[],bt=(l,n)=>`<button type="button" data-hors="${esc(l.join())}" data-n="${esc(n)}">Déconnecter</button>`;
    for(const{i,u}of x.l){const p=PALL[u];if(p&&clean(p.n)){const k=cle(u),e=P.get(k)||{n:clean(p.n),t:[TL[p.q],p.b?'Bureau':''].filter(Boolean).join(' · '),k:0,moi:false,l:[]};e.k++;e.l.push(i);e.moi=e.moi||u===UID;P.set(k,e)}else{sans++;if(i!==MOI)inc.push(i)}}
    const L=[...P.values()].sort((a,b)=>a.n.localeCompare(b.n,'fr'));
    const nomDe=u=>{const p=PALL[u];return p&&clean(p.n)||''};
    const enLive=(Array.isArray(x.lives)?x.lives:[]).map(v=>{const N=[...new Set(v.voir.map(nomDe).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr')),s=v.voir.filter(u=>!nomDe(u)).length;
      if(s)N.push(`${s} sans profil`);
      return`<div class="qlv"><b>🔴 ${esc(titreLive(v.ev))}</b><p>🎥 Filme : <b>${esc(v.nom)}</b></p><p>👀 Regarde${v.voir.length>1?'nt':''} (${v.voir.length}) : ${N.length?`<b>${N.map(esc).join(', ')}</b>`:'personne'}</p></div>`}).join('');
    c.innerHTML=`${enLive}<ul>${L.map(e=>`<li><span>🟢 <b>${esc(e.n)}</b> <small>${esc(e.t)}${e.k>1?` · ${e.k} appareils`:''}${e.moi?' · vous':''}</small></span>${e.moi?'':bt(e.l,e.n)}</li>`).join('')}${sans?`<li><span>👀 ${sans} personne${sans>1?'s':''} sans profil <small>visiteur, ou appli pas encore à jour</small></span>${inc.length?bt(inc,'toutes les personnes sans profil'):''}</li>`:''}</ul>${L.length||sans?'':'<p>Personne pour l’instant.</p>'}`;
  }catch(_){c.innerHTML='<p>Liste indisponible. Vérifiez votre connexion, puis réessayez.</p>'}
}
$('#enligne').addEventListener('click',e=>{if(e.target.closest('#quiBtn'))quiEstLa()});
async function deconnecte(b){
  const n=b.dataset.n;if(!confirm(`Déconnecter ${n} ?\n\nL’appli se ferme sur son téléphone (en une minute environ) et, si cette personne filme, son live s’arrête. Elle pourra revenir en rouvrant l’appli.`))return;
  b.disabled=true;
  try{const r=await fetch(LIVE_URL+'/sors',{method:'POST',cache:'no-store',body:JSON.stringify({j:await firebase.auth().currentUser.getIdToken(),l:b.dataset.hors.split(',')})});if(!(await r.json()).ok)throw 0;toast('Déconnexion envoyée.');quiEstLa();chercheLives()}
  catch(_){b.disabled=false;toast('Déconnexion impossible. Réessayez.')}
}
$('#quiMaj').addEventListener('click',async()=>{
  const b=$('#quiMaj');if(!SUPER||!confirm('Actualiser l’appli sur tous les téléphones ouverts ?\n\nElle se recharge en une minute environ. Ceux qui filment, regardent un live ou remplissent quelque chose ne sont pas coupés : leur appli se recharge après.'))return;
  b.disabled=true;
  try{const r=await(await fetch(LIVE_URL+'/actualise',{method:'POST',cache:'no-store',body:await firebase.auth().currentUser.getIdToken()})).json();if(!r.ok)throw 0;MAJT=r.maj;b.textContent='✅ Demande envoyée'}
  catch(_){b.textContent='Impossible, réessayez'}
  setTimeout(()=>{b.disabled=false;b.textContent='🔄 Actualiser tous les téléphones'},6000);
});
// Statistiques (super admin) : connexions par jour et chiffres des derniers lives
async function stats(){
  const d=$('#qui'),c=$('#quiListe');if(!SUPER)return;if(!d.open)d.showModal();c.innerHTML='<p>Chargement…</p>';
  try{
    const x=await(await fetch(LIVE_URL+'/stats',{method:'POST',cache:'no-store',body:await firebase.auth().currentUser.getIdToken()})).json();if(!Array.isArray(x.jours))throw 0;
    const jr=s=>{const t=pd(s).toLocaleDateString('fr-FR',{weekday:'short',day:'numeric',month:'short'});return t.charAt(0).toUpperCase()+t.slice(1)},hm=ms=>new Date(ms).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}),
      du=ms=>{const m=Math.round(ms/6e4);return m<60?m+' min':Math.floor(m/60)+' h '+String(m%60).padStart(2,'0')};
    // Un live relancé par la même personne compte comme un seul live (la relance compte comme une coupure)
    const vainq=v=>{const m=matchDe(v.ev),k=v.score.sa>v.score.sb?0:1;return m?[m.a,m.b][k]:(v.eq||[])[k]||'Équipe '+'AB'[k]};
    const LV=[];for(const v of x.lives.slice().reverse()){const p=LV[LV.length-1];
      if(p&&p.motif==='Relancé'&&p.ev===v.ev&&p.nom===v.nom&&v.debut-(p.debut+p.duree)<15*6e4)LV[LV.length-1]={...v,debut:p.debut,duree:v.debut+v.duree-p.debut,pic:Math.max(p.pic,v.pic),entrees:p.entrees+v.entrees,inscrits:Math.max(p.inscrits,v.inscrits),mots:p.mots+v.mots,emojis:p.emojis+v.emojis,coupures:p.coupures+v.coupures+1,score:v.score||p.score};
      else LV.push({...v})}
    const L=LV.reverse().map(v=>`<div class="qlv"><b>🎥 ${esc(titreLive(v.ev))}</b><p>${esc(jr(new Date(v.debut).toLocaleDateString('fr-CA',{timeZone:'Europe/Paris'})))}, ${hm(v.debut)} – ${hm(v.debut+v.duree)} · ${du(v.duree)} · filmé par <b>${esc(v.nom)}</b></p>
      <p>👀 <b>${+v.pic}</b> en même temps au plus · ${+v.entrees} ouverture${v.entrees>1?'s':''} du live · ${+v.inscrits} inscrit${v.inscrits>1?'s':''} différent${v.inscrits>1?'s':''}</p><p>💬 ${+v.mots} message${v.mots>1?'s':''} · 👏 ${+v.emojis} emoji${v.emojis>1?'s':''} · 📴 ${+v.coupures} coupure${v.coupures>1?'s':''}${v.score?` · 🏐 sets ${+v.score.sa}-${+v.score.sb}`:''}</p>${v.score&&(v.score.sa===3||v.score.sb===3)?`<p>🏆 Vainqueur : <b>${esc(vainq(v))}</b></p>`:''}<p><small>Fin : ${esc(v.motif)}</small></p></div>`).join('');
    const J=x.jours.slice(0,14).map(j=>`<li><span>📅 <b>${esc(jr(j.d))}</b></span><span>🟢 ${+j.pic} max · 📱 ${+j.appareils} · 👤 ${+j.inscrits}</span></li>`).join('');
    c.innerHTML=`<h3>Lives</h3>${L||'<p>Aucun live depuis la mise en place des stats.</p>'}<h3>Connexions par jour</h3>${J?`<p>🟢 le plus de personnes en même temps · 📱 appareils différents · 👤 inscrits différents</p><ul>${J}</ul>`:'<p>Pas encore de chiffres.</p>'}<p>Chiffres seulement, aucun nom. Gardés 60 jours.</p>`;
  }catch(_){c.innerHTML='<p>Stats indisponibles. Vérifiez votre connexion, puis réessayez.</p>'}
}
$('#dehorsGo').addEventListener('click',()=>location.reload());
$('#dehors').addEventListener('cancel',e=>e.preventDefault());
$('#qui').addEventListener('click',e=>{const h=e.target.closest('[data-hors]');if(h)return deconnecte(h);if(e.target===$('#qui')||e.target.closest('#quiX'))$('#qui').close();else if(e.target.closest('#quiR'))quiEstLa();else if(e.target.closest('#quiSt'))stats()});
let livePret=null;
function ouvreLive(){
  chercheLives();if(LIVE)return;
  livePret=livePret||loadJS('live.js?v='+VER).then(()=>{
    LIVE=window.LiveASLM({serveur:LIVE_URL,esc,lives:()=>LIVES,titre:titreLive,equipes:ev=>{const m=matchDe(ev);return m?[m.a,m.b]:null},equipe:equipeLive,
      choix:()=>{const vu=new Set(),L=[];for(const m of M)if(!m.x&&m.d===TODAY&&!vu.has(mid(m))){vu.add(mid(m));L.push([mid(m),`${m.a} – ${m.b}${m.h?' ('+m.h.replace(':','h')+')':''}`,m.e===myQ()?0:1])}
        return[...L.sort((a,b)=>a[2]-b[2]),['entrainement','Entraînement'],['autre','Autre (tournoi, essai…)']]},
      sup:()=>SUPER,youtube:()=>!!YOUTUBE&&(ADMIN||SUPER),qui:()=>quiEstLa(),inscrit:()=>!!UID&&profilOK(),pseudo:()=>clean(myRec().n||PSEUDO),jeton:()=>firebase.auth().currentUser.getIdToken(),presente:()=>openWelcome(false),
      change:majLive,actualise:()=>setTimeout(chercheLives,600),
      partage:async(ev,avant)=>{
        const m=matchDe(ev),l=LIVES.find(x=>x.ev===ev),par=LIVE.filme()?clean(myRec().n||PSEUDO):l?clean(l.nom):'',L=[];
        if(avant&&!l){L.push(`🔴 *LIVE ${m?(+(m.h||'').slice(0,2)>=18?'CE SOIR':'AUJOURD’HUI'):'BIENTÔT'} : ${titreLive(ev)}*`);if(m&&m.h)L.push(`🕗 Match à ${m.h.replace(':','h')}`);if(m&&m.l)L.push(`📍 ${m.l}`)}
        else{L.push(`🔴 *EN DIRECT : ${titreLive(ev)}*`);if(par)L.push(`🎥 Filmé par ${par}`)}
        L.push('',`👉 Regardez ici : ${location.origin}/#live`,'👀 Sans inscription : touchez « Regarder le live »');
        // Lien YouTube fixe de l'équipe (ASLM 1, 2 ou 3) : il reste bon même si le live est coupé puis relancé
        const q=l&&l.q?l.q:equipeLive(ev);
        if(q&&(avant?YOUTUBE:l&&/^[\w-]{11}$/.test(l.ytb||'')))L.push('',`📺 ${avant?'Sur YouTube':'Aussi sur YouTube'} : ${LIVE_URL}/yt/aslm${q}`);
        const text=L.join('\n');
        // Celui qui filme garde sa page ouverte : on passe par le menu de partage du téléphone
        if(LIVE.filme()&&navigator.share){try{await navigator.share({text})}catch(_){}return}
        window.open('https://wa.me/?text='+encodeURIComponent(text),'_blank','noopener')}});
  }).catch(()=>{livePret=null;$('#v-live').innerHTML='<p class="empty">Impossible d’ouvrir le live. Vérifiez votre connexion puis revenez sur l’onglet.</p>'});
}

// ---------- Ajouter à l'agenda (.ics) ----------
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-ics]');if(!b)return;
  const m=M.find(x=>!x.x&&mid(x)===b.dataset.ics);if(!m)return;
  const[y,mo,d]=m.d.split('-').map(Number),[H,Mi]=(m.h||'20:00').split(':').map(Number);
  const st=new Date(y,mo-1,d,H,Mi),en=new Date(st.getTime()+2*3600e3);
  const z=dt=>dt.toISOString().replace(/[-:]/g,'').replace(/\.\d+/,'');
  const tx=s=>String(s).replace(/[\\;,]/g,c=>'\\'+c).replace(/\n/g,'\\n');
  const ics=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//ASLM Volley//Planning//FR','CALSCALE:GREGORIAN','BEGIN:VEVENT',
    `UID:${mid(m)}@aslmvolleyball06.github.io`,`DTSTAMP:${z(new Date())}`,`DTSTART:${z(st)}`,`DTEND:${z(en)}`,
    `SUMMARY:${tx(`🏐 ${m.a} – ${m.b}`)}`,m.l?`LOCATION:${tx(m.l+', '+ville(m))}`:'',
    `DESCRIPTION:${tx(`ASLM ${m.e} · J${m.j} ${POULE[m.e]||''}\nhttps://aslmvolleyball06.github.io`)}`,
    'BEGIN:VALARM','TRIGGER:-PT2H','ACTION:DISPLAY','DESCRIPTION:Match ASLM','END:VALARM','END:VEVENT','END:VCALENDAR'].filter(Boolean).join('\r\n');
  const url=URL.createObjectURL(new Blob([ics],{type:'text/calendar;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=`ASLM-${m.d}.ics`;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
});

// ---------- Firebase ----------
const FBV='10.12.2';
const loadJS=src=>new Promise((ok,ko)=>{const x=document.createElement('script');x.src=src;x.onload=ok;x.onerror=ko;document.head.appendChild(x)});
let FS=null,UID=null,ADMIN=false,SUPER=false,EDIT=false;
let LIC=null,licErr='',licStop=null,licMod='';
const licSel=new Set();   // noms cochés dans l'onglet Licences
let PRES={},PALL={},state='off',writing=Promise.resolve(),ANN=null,ENVOI=null;
const CHARTE_V='2026-12-b';
let CH=ls.get('aslm-charte')||'',CHD=ls.get('aslm-charte-d')||'',VIS=ls.get('aslm-visiteur')==='1',PSEUDO=ls.get('aslm-pseudo')||'',PQ=+ls.get('aslm-q')||0,PEND=new Set(),syncDone=false,EPOCH=0,seenMine=false;
const clean=v=>String(v||'').replace(/\s+/g,' ').trim().slice(0,24);
const note=t=>{const n=$('#prNote');n.textContent=t;n.hidden=!t};
const live=()=>state==='on'||state==='slow';
const MSG={off:'Les réponses présent / absent ne sont pas encore activées.',slow:'Présences momentanément injoignables, réessayez dans un instant.',err:'Les présences ne sont pas disponibles pour le moment.'};
const BUREAU=['Christian Brocheton','Arnaud','Jeff','Odessa','Xavier','Jennifer'];
const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z]/g,'');
const estBureau=p=>BUREAU.some(b=>norm(b)===norm(p));
let BUR=ls.get('aslm-bureau')==='1',BURMODE=false;
// Un même joueur ouvert sur deux navigateurs (ex. lien ouvert dans WhatsApp) : on n'affiche que sa fiche la plus récente,
// pour tout le monde, super admin compris.
const cle=u=>{const x=PALL[u]||{};return norm(x.n)?norm(x.n)+'|'+x.q:'#'+u};
const fichesDe=u=>Object.keys(PALL).filter(v=>cle(v)===cle(u));
function setPres(){
  const best={};
  for(const[u,x]of Object.entries(PALL)){const k=cle(u),c=best[k];
    if(!c||u===UID||(c!==UID&&x.tm>PALL[c].tm))best[k]=u}
  PRES={};for(const u of Object.values(best))PRES[u]=PALL[u];
  // Conducteur revenu avec une nouvelle fiche (déconnexion, autre téléphone) : ses passagers restent dans sa voiture
  for(const x of Object.values(PRES))for(const[k,v]of Object.entries(x.c||{})){const u=typeof v==='string'&&v.length>1&&v[0]==='V'&&!k.includes('#')?v.slice(1):'';
    if(u&&!PRES[u]&&PALL[u]&&best[cle(u)])x.c={...x.c,[k]:'V'+best[cle(u)]}}
}
const jumeau=(p,q)=>Object.keys(PALL).find(u=>u!==UID&&norm(PALL[u].n)===norm(p)&&(q===null||PALL[u].q===q)&&Object.keys(PALL[u].r||{}).length+Object.keys(PALL[u].c||{}).length+(PALL[u].ch?1:0)>0);
// Fiche la plus récente portant ce prénom dans cette équipe (autre navigateur du même joueur, ou homonyme).
const homonyme=(p,q)=>Object.keys(PALL).filter(u=>u!==UID&&norm(p)&&norm(PALL[u].n)===norm(p)&&PALL[u].q===q).sort((a,b)=>PALL[b].tm-PALL[a].tm)[0];
function reprendre(u){const x=PALL[u],m=PRES[UID]||{};PRES[UID]={...m,n:clean(x.n),q:x.q,r:{...(x.r||{}),...(m.r||{})},c:{...(x.c||{}),...(m.c||{})},ch:x.ch||'',chd:x.chd||''};
  if(x.ch===CHARTE_V){CH=x.ch;CHD=x.chd||'';ls.set('aslm-charte',CH);ls.set('aslm-charte-d',CHD)}}
const myRec=()=>PRES[UID]||{n:PSEUDO,q:PQ,b:BUR,r:{},c:{}};
const who=u=>{const x=PRES[u]||{};const t=[TL[x.q],x.b?'Bureau':''].filter(Boolean).join(' · ');return esc(clean(x.n)||'Sans pseudo')+(t?` <small>(${t})</small>`:'')};
const nm=ids=>ids.slice().sort((a,b)=>clean(PRES[a].n).localeCompare(clean(PRES[b].n),'fr')).map(who).join(', ');

function fillMe(){
  const p=clean(myRec().n||PSEUDO),q=myRec().q||PQ,bu=BUR||myRec().b;
  const okp=!!(p&&(q||bu))&&charteOK();
  $('#me').hidden=!(okp||VIS);$('#meShow').hidden=!okp;$('#meVis').hidden=okp||!VIS;
  $('#meName').textContent=p+(TL[q]?' · '+TL[q]:bu?' · Bureau':'');$('#meEdit').title=p+(TL[q]?' · '+TL[q]:'')+(bu?' · Bureau':'')+' — toucher pour modifier';
  if(!okp&&!VIS&&$('#welcome').hidden){if(p&&(q||bu))openCharte('continuer');else openWelcome(false)}
  if(LIVE)LIVE.liste();
  majEnLigne();
}
// La charte est acceptée en continuant (plus de case à cocher : « l'adhésion au club vaut acceptation de la charte »).
// openCharte('continuer') : profil déjà rempli mais charte pas encore acceptée (ou nouvelle version) ;
// openCharte('lire') : simple lecture, depuis l'écran d'accueil ou le lien en bas de page.
let CHMODE='',CHFORM=false;
function openCharte(mode){
  CHMODE=mode;CHFORM=mode==='lire'&&!$('#welcome').hidden&&!$('#meForm').hidden;
  $('#meForm').hidden=true;$('#chStep').hidden=false;$('#welcome').classList.add('step2');
  $('#welcome').hidden=false;document.documentElement.style.overflow='hidden';
  const p=clean(myRec().n||PSEUDO);
  $('.wc>p').textContent=mode==='lire'?'La charte du club, à lire quand vous voulez.':`${p?`Bonjour ${p} ! `:''}${CH&&CH!==CHARTE_V?'La charte du club a été mise à jour. ':''}En touchant « Continuer », vous acceptez la charte du club ci-dessous.`;
  $('#chGo').textContent=mode==='lire'?(CHFORM?'← Retour':'Fermer'):'Continuer';
  $('#chBack').hidden=mode==='lire';$('.ch').scrollTop=0;
}
const accepteCharte=()=>{if(charteOK())return;CH=CHARTE_V;CHD=new Date().toISOString();ls.set('aslm-charte',CH);ls.set('aslm-charte-d',CHD)};
document.addEventListener('click',e=>{if(e.target.closest('.chLire'))openCharte('lire')});
const vueTxt=()=>location.hash==='#live'?'👀 Regarder le live':'Juste consulter le planning';
function openWelcome(edit){
  $('#meView').textContent=vueTxt();
  if(BURMODE)modeBureau(false);if(edit&&BUR)modeBureau(true);
  $('#meForm').hidden=false;$('#chStep').hidden=true;$('#welcome').classList.remove('step2');$('.wc>p').textContent='Bienvenue ! Dites-nous qui vous êtes pour répondre aux matchs, entraînements et covoiturages.';
  $('#meIn').value=clean(myRec().n||PSEUDO);
  const q=String(myRec().q||PQ||'');for(const r of document.querySelectorAll('input[name=eq]'))r.checked=r.value===q;
  $('#mePwBox').hidden=!estSuper(clean($('#meIn').value))||SUPER;$('#mePw').value='';
  $('#meCancel').hidden=!(edit||VIS);$('#meSort').hidden=!edit||!UID||!clean(myRec().n||PSEUDO);$('#meView').hidden=!!edit||VIS;$('#meHint').hidden=true;$('#dejaBox').hidden=true;$('#welcome').hidden=false;
  document.documentElement.style.overflow='hidden';
  if(!edit)setTimeout(()=>$('#meIn').focus(),50);
}
const closeWelcome=()=>{$('#welcome').hidden=true;document.documentElement.style.overflow=''};
const EVT=()=>{const o={};for(const m of M)if(!m.x){const id=mid(m);o[id]=derby(m)?[2,3]:[...new Set([...(o[id]||[]),m.e])]}for(const t of T)o[tid(t)]=t.q.length?(t.lo?[...t.q,4]:t.q):(t.lo?[4]:[]);return o};
const myQ=()=>+(myRec().q||PQ)||0;
const charteOK=()=>CH===CHARTE_V||myRec().ch===CHARTE_V;
const profilOK=()=>!!(clean(myRec().n||PSEUDO)&&(myQ()||BUR)&&charteOK());
const peut=(ev,E)=>{const q=myQ(),t=E[ev];return !!q&&(!t||!t.length||t.includes(q))};
const lbl=t=>t&&t.length?t.map(e=>TL[e]).join(', '):'';
function fillPres(){
  document.body.classList.toggle('dbon',live());
  fillMe();fillPush();
  if(!live()){if(!$('#v-responsable').hidden)renderAdmin();else renderLic();return}
  const my=myRec(),E=EVT(),ok=profilOK();
  const bloque=ev=>!ok?`<p class="lock">${VIS?'👀 Mode consultation : touchez « Me présenter » en haut à droite pour répondre.':'👤 Indiquez votre pseudo et votre équipe pour répondre.'}</p>`:`<p class="lock">🔒 Réservé à ${esc(lbl(E[ev]))}</p>`;
  for(const el of document.querySelectorAll('.pr')){
    const ev=el.dataset.ev,P=[],A=[],can=ok&&peut(ev,E);
    if(el.dataset.ch){
      const G={1:[],2:[],3:[]};
      for(const[u,x]of Object.entries(PRES)){const v=x.r[ev];if(/^P[123]$/.test(v))G[v[1]].push(u);else if(v==='A')A.push(u)}
      const q=myQ();
      el.innerHTML=`${can?`<div class="prb">${q<=3?`<button data-v="P${q}" style="--c:${col(q)}" aria-pressed="${my.r[ev]==='P'+q}">✓ Présent avec ASLM ${q}</button>`:''}<button data-v="A" aria-pressed="${my.r[ev]==='A'}">✗ Absent</button></div>`:bloque(ev)}
      <div class="prw">${[1,2,3].map(e=>G[e].length?`<span style="color:${col(e)};font-weight:700">ASLM ${e} : ${G[e].length}</span> (${nm(G[e])})`:'').filter(Boolean).join('<br>')||(A.length?'Aucun présent pour l’instant':'Personne n’a encore répondu')}${A.length?`<br><span class="ko">${A.length} absent${A.length>1?'s':''}</span> : ${nm(A)}`:''}</div>`;
      continue;
    }
    for(const[u,x]of Object.entries(PRES)){const v=x.r[ev];if(v==='P')P.push(u);else if(v==='A')A.push(u)}
    el.innerHTML=`${can?`<div class="prb"><button data-v="P" aria-pressed="${my.r[ev]==='P'}">✓ Présent</button><button data-v="A" aria-pressed="${my.r[ev]==='A'}">✗ Absent</button></div>`:bloque(ev)}
    <div class="prw">${P.length?`<span class="ok">${P.length} présent${P.length>1?'s':''}</span> : ${nm(P)}`:(A.length?'Aucun présent pour l’instant':'Personne n’a encore répondu')}${A.length?`<br><span class="ko">${A.length} absent${A.length>1?'s':''}</span> : ${nm(A)}`:''}</div>`;
  }
  // Alerte effectif (matchs)
  for(const el of document.querySelectorAll('.eff')){
    if(el.dataset.derby){el.hidden=true;continue}
    const ev=el.dataset.eff,n=Object.values(PRES).filter(x=>x.r[ev]==='P').length;
    el.hidden=false;el.className='eff '+(n>=MIN_JOUEURS?'good':'bad');
    el.textContent=n>=MIN_JOUEURS?`✅ Équipe complète : ${n} joueurs`:`⚠️ Effectif incomplet : ${n}/${MIN_JOUEURS}`;
  }
  // Covoiturage (matchs à l'extérieur)
  for(const el of document.querySelectorAll('.cov')){
    const ev=el.dataset.cov,Dr=[],Ch=[],Rd={},canC=ok&&peut(ev,E);
    for(const[u,x]of Object.entries(PRES)){const v=(x.c||{})[ev];if(/^D[1-4]$/.test(v))Dr.push(u);else if(v==='C')Ch.push(u);else if(typeof v==='string'&&v[0]==='V')(Rd[v.slice(1)]=Rd[v.slice(1)]||[]).push(u)}
    const cap=u=>+PRES[u].c[ev][1],libre=u=>cap(u)-(Rd[u]||[]).length;
    const mv=(my.c||{})[ev]||'',drv=/^D[1-4]$/.test(mv),ride=mv[0]==='V'?mv.slice(1):'',rideOk=ride&&Dr.includes(ride);
    let top;
    if(!canC);
    else if(PEND.has(ev))top=`<p class="cq">Combien de places libres dans votre voiture ?</p><div class="prb np">${[1,2,3,4].map(n=>`<button data-np="${n}">${n}</button>`).join('')}</div><button class="lnk" data-cv="X">Annuler</button>`;
    else if(drv)top=`<p class="cq">✅ Vous conduisez · <b>${libre(UID)}/${cap(UID)} place${cap(UID)>1?'s':''} libre${libre(UID)>1?'s':''}</b>${(Rd[UID]||[]).length?' · Passagers : '+nm(Rd[UID]):''}</p><div class="prb"><button data-cv="P">Modifier les places</button><button data-cv="X">Je ne conduis plus</button></div>`;
    else if(rideOk)top=`<p class="cq">✅ Vous montez avec <b>${who(ride)}</b></p><div class="prb"><button data-cv="X">Annuler</button></div>`;
    else top=`${ride?'<p class="cq ko">Votre conducteur ne conduit plus : choisissez une autre voiture.</p>':''}<div class="prb"><button data-cv="P">Je conduis</button><button data-cv="C" aria-pressed="${mv==='C'}">Je cherche une place</button></div>`;
    const cars=Dr.filter(u=>u!==UID).map(u=>{const l=libre(u),me=ride===u;
      return `<li>🚗 ${who(u)} · ${l>0?`<b>${l}/${cap(u)} libre${l>1?'s':''}</b>`:'<b class="ko">complet</b>'}${(Rd[u]||[]).length?' · '+nm(Rd[u]):''}${canC&&!drv&&!me?` <button class="ride" data-ride="${esc(u)}"${l>0?'':' disabled'}>Monter avec</button>`:''}</li>`}).join('');
    const RV=C.covoiturage||{};
    if(!canC)top=bloque(ev);
    el.innerHTML=`<p class="cl">🚗 Covoiturage</p>${RV.lieu?`<p class="rdv">📍 Rendez-vous : <b>${esc(RV.lieu)}</b> <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(RV.carte||RV.lieu)}" target="_blank" rel="noopener">Voir</a></p>`:''}${top}${cars?`<ul class="cars">${cars}</ul>`:(drv||!canC?'':'<p class="prw">Pas encore d’autre conducteur.</p>')}${Ch.length?`<p class="prw"><b>Cherchent une place</b> : ${nm(Ch)}</p>`:''}`;
  }
  fillTaches(ok);
  fillPronos();
  if(!$('#v-presences').hidden)renderStats();
  if(!$('#v-responsable').hidden)renderAdmin();
  renderLic();
}
const APERO=[['B','🍺','Bière'],['V','🍷','Vin'],['K','🍾','Prosecco'],['S','🥤','Soft'],['P','🥖','Pain'],['A','🥨','Biscuits apéro'],['C','🥪','Croque-monsieur'],['G','🍰','Gâteau'],['M','🦆','Mousson de canard'],['O','✨','Autre']];
const TK=ev=>ev+'#k';
const apParse=v=>{v=typeof v==='string'?v:'';const k=v.indexOf('|'),codes=(k<0?v:v.slice(0,k)).split('').filter(c=>APERO.some(a=>a[0]===c));return{codes:[...new Set(codes)],autre:k<0?'':clean(v.slice(k+1)).slice(0,30)}};
const apStr=o=>o.codes.join('')+(o.codes.includes('O')&&o.autre?'|'+o.autre:'');
const apQui=ev=>{const k=TK(ev),o={};for(const a of APERO)o[a[0]]=[];for(const[u,x]of Object.entries(PRES)){const p=apParse((x.c||{})[k]);for(const c of p.codes)o[c].push(u)}return o};
const OUVERT=new Set();
const fillTaches=ok=>gardeSaisie(()=>taches(ok));
function taches(ok){
  const my=myRec();
  const E=EVT();
  for(const el of document.querySelectorAll('.tch')){
    const ev=el.dataset.tch,can=ok&&peut(ev,E),mine=apParse((my.c||{})[TK(ev)]),Q=apQui(ev);
    const btns=can?`<div class="apc">${APERO.map(([c,e,t])=>`<button type="button" data-ap="${c}" aria-pressed="${mine.codes.includes(c)}">${e} ${t}${Q[c].length?` <b>${Q[c].length}</b>`:''}</button>`).join('')}</div>${mine.codes.includes('O')?`<div class="apo"><input data-apt maxlength="30" placeholder="Précisez (ex. chips maison)" value="${esc(APT[ev]??mine.autre)}"><button type="button" data-aps>OK</button></div>`:''}`:ok?`<p class="lock">🔒 Réservé à ${esc(lbl(E[ev]))}</p>`:'<p class="lock">👤 Présentez-vous en haut à droite pour participer.</p>';
    const rec=APERO.filter(([c])=>Q[c].length).map(([c,e,t])=>`<li>${e} <b>${t}</b> : ${c==='O'?Q[c].map(u=>{const a=apParse(PRES[u].c[TK(ev)]).autre;return who(u)+(a?` <small>(${esc(a)})</small>`:'')}).join(', '):nm(Q[c])}</li>`).join('');
    el.innerHTML=`<p class="cl">🥂 On prépare l’apéro${can?' <small>· vous apportez ?</small>':''}</p>${btns}${rec?`<ul class="tks">${rec}</ul>`:''}`;
  }
}
const apSave=(ev,o)=>{if(!o.codes.includes('O'))delete APT[ev];const cur=myRec(),c={...(cur.c||{})},k=TK(ev),v=apStr(o);if(v)c[k]=v;else delete c[k];PRES[UID]={...cur,n:cur.n||PSEUDO,c};push()};
document.addEventListener('click',e=>{
  const b=e.target.closest('.tch [data-ap],.tch [data-aps]');if(!b||state!=='on')return;if(needPseudo())return;if(!profilOK())return;
  const el=b.closest('.tch'),ev=el.dataset.tch;if(!peut(ev,EVT()))return;const o=apParse((myRec().c||{})[TK(ev)]);
  if(b.dataset.ap){const c=b.dataset.ap;o.codes=o.codes.includes(c)?o.codes.filter(x=>x!==c):[...o.codes,c].sort((x,y)=>APERO.findIndex(a=>a[0]===x)-APERO.findIndex(a=>a[0]===y));if(c==='O'&&!o.codes.includes('O'))o.autre=''}
  else{const i=el.querySelector('[data-apt]');o.autre=clean(i.value).slice(0,30);delete APT[ev];i.blur()}
  apSave(ev,o);
});
document.addEventListener('keydown',e=>{const i=e.target.closest&&e.target.closest('.tch [data-apt]');if(i&&e.key==='Enter'){e.preventDefault();i.parentElement.querySelector('[data-aps]').click()}});
// ---------- Pronos (pour le fun) : score en sets, 3 points le score exact, 1 point le bon vainqueur ----------
// Rangés dans la fiche du joueur : c[idMatch+'#b'] = "3-1" (équipe qui reçoit en premier, comme la FFVB).
const PK=ev=>ev+'#b';
const pronoDe=(x,ev)=>{const v=(x.c||{})[PK(ev)];return typeof v==='string'&&/^(3-[0-2]|[0-2]-3)$/.test(v)?v:''};
const debut=m=>new Date(m.d+'T'+(m.h||'20:00')).getTime();
const annule=m=>/^(Forfait|Pénalité)/.test(m.s||'');
const ptsProno=(v,r)=>v===r?3:(v[0]==='3')===(r[0]==='3')?1:0;
const pronoTxt=(m,v)=>v[0]==='3'?`${esc(m.a)} gagne ${v}`:`${esc(m.b)} gagne 3-${v[0]}`;
const matchDe=ev=>M.find(x=>!x.x&&mid(x)===ev);
const POUV=new Set();
function fillPronos(){
  const cl=$('#pronoCl');if(!live()){cl.hidden=true;return}
  const ok=profilOK(),my=myRec(),now=Date.now();
  for(const el of document.querySelectorAll('.pn')){
    const ev=el.dataset.pn,m=matchDe(ev);if(!m){el.hidden=true;continue}
    const qui=Object.keys(PRES).filter(u=>pronoDe(PRES[u],ev)),mien=pronoDe(my,ev),ferme=!!m.r||now>=debut(m);
    el.hidden=ferme&&!qui.length;if(el.hidden)continue;
    let h='<p class="cl">🎯 Pronos</p>';
    if(m.r){
      if(annule(m))h+='<p class="prw">Forfait ou pénalité : les pronos de ce match ne comptent pas.</p>';
      else{const g={3:[],1:[],0:[]};for(const u of qui)g[ptsProno(pronoDe(PRES[u],ev),m.r)].push(u);
        h+=[[3,'🏆 <b>Score exact</b> (3 pts)'],[1,'👍 <b>Bon vainqueur</b> (1 pt)'],[0,'🙈 <b>Raté</b>']].filter(([p])=>g[p].length).map(([p,t])=>`<p class="prw">${t} : ${nm(g[p])}</p>`).join('')}
    }else if(ferme){
      const g={};for(const u of qui)(g[pronoDe(PRES[u],ev)]=g[pronoDe(PRES[u],ev)]||[]).push(u);
      h+=Object.keys(g).sort().reverse().map(v=>`<p class="prw"><b>${pronoTxt(m,v)}</b> : ${nm(g[v])}</p>`).join('')+'<p class="prw">⏳ En attente du résultat FFVB.</p>';
    }else{
      if(!ok)h+='<p class="lock">👤 Présentez-vous en haut à droite pour faire un prono.</p>';
      else if(POUV.has(ev)){
        const lg=(eq,vs)=>`<p class="cq"><b>${esc(eq)}</b> gagne :</p><div class="prb pnb">${vs.map((v,i)=>`<button type="button" data-pv="${v}" aria-pressed="${mien===v}" aria-label="${esc(eq)} gagne 3-${i}">3-${i}</button>`).join('')}</div>`;
        h+=lg(m.a,['3-0','3-1','3-2'])+lg(m.b,['0-3','1-3','2-3'])+`<p class="prw">3-2 : ça se joue au 5e set, en 15 points.</p><button type="button" class="lnk" data-pf>Fermer</button>${mien?'<button type="button" class="lnk ko" data-px>Retirer mon prono</button>':''}`;
      }
      else if(mien)h+=`<p class="cq">Votre prono : <b>${pronoTxt(m,mien)}</b> <button type="button" class="lnk" data-po>Modifier</button></p>`;
      else h+='<div class="prb"><button type="button" data-po>Faire mon prono</button></div>';
      if(qui.length)h+=`<p class="prw"><b>${qui.length} prono${qui.length>1?'s':''}</b> : ${nm(qui)}<br>🤫 Les scores choisis s’affichent au début du match.</p>`;
    }
    el.innerHTML=h;
  }
  // Classement : tous les matchs du club déjà joués, quelle que soit l'équipe choisie en haut
  const joues=[...new Map(M.filter(m=>!m.x&&m.r&&!annule(m)).map(m=>[mid(m),m])).values()],T=[];
  for(const[u,x]of Object.entries(PRES)){let p=0,ex=0,n=0;
    for(const m of joues){const v=pronoDe(x,mid(m));if(!v)continue;const k=ptsProno(v,m.r);n++;p+=k;if(k===3)ex++}
    if(n)T.push({u,p,ex,n})}
  T.sort((a,b)=>b.p-a.p||b.ex-a.ex||a.n-b.n||clean(PRES[a.u].n).localeCompare(clean(PRES[b.u].n),'fr'));
  cl.hidden=false;
  $('#pronoList').innerHTML=T.length?`<table class="stats"><thead><tr><th>#</th><th>Joueur</th><th>Pts</th><th>Exacts</th><th>Pronos</th></tr></thead><tbody>${T.map((r,i)=>`<tr><td>${['🥇','🥈','🥉'][i]||i+1}</td><td>${who(r.u)}</td><td class="pts">${r.p}</td><td>${r.ex}</td><td>${r.n}</td></tr>`).join('')}</tbody></table>`:'<p class="prw">Pas encore de points : faites vos pronos dans l’agenda, sous chaque match à venir.</p>';
}
document.addEventListener('click',e=>{
  const b=e.target.closest('.pn button');if(!b||state!=='on')return;if(needPseudo()||!profilOK())return;
  const ev=b.closest('.pn').dataset.pn,m=matchDe(ev);if(!m)return;
  if(m.r||Date.now()>=debut(m)){POUV.delete(ev);fillPronos();toast('Trop tard : le match a commencé.');return}
  if('po'in b.dataset){POUV.add(ev);fillPronos();return}
  POUV.delete(ev);
  if('pf'in b.dataset){fillPronos();return}
  const cur=myRec(),c={...(cur.c||{})};
  if('px'in b.dataset)delete c[PK(ev)];else c[PK(ev)]=b.dataset.pv;
  PRES[UID]={...cur,n:cur.n||PSEUDO,c};push();
});
// Partage WhatsApp
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-wa]');if(!b)return;
  const id=b.dataset.wa,ms=M.filter(x=>!x.x&&mid(x)===id),m=ms[0];if(!m)return;
  const dt=pd(m.d),jour=dt.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'});
  const L=[`🏐 *${derby(m)?'Derby du club':'ASLM '+m.e} : ${m.a} – ${m.b}*`,`📅 ${jour.charAt(0).toUpperCase()+jour.slice(1)}${m.h?' à '+m.h.replace(':','h'):''}`];
  if(m.l)L.push(`📍 ${m.l}`);
  if(live()){
    const nom=u=>clean(PRES[u].n);
    const P=Object.keys(PRES).filter(u=>/^P[123]?$/.test(PRES[u].r[id]||'')).map(nom).sort((a,b)=>a.localeCompare(b,'fr'));
    const A=Object.keys(PRES).filter(u=>PRES[u].r[id]==='A').map(nom);
    L.push('',`✅ Présents (${P.length}${derby(m)?'':'/'+MIN_JOUEURS}) : ${P.join(', ')||'personne pour l’instant'}`);
    if(A.length)L.push(`❌ Absents : ${A.join(', ')}`);
    if(!home(m)&&!derby(m)){
      const Dr=Object.keys(PRES).filter(u=>/^D[1-4]$/.test((PRES[u].c||{})[id]||''));
      const lib=Dr.reduce((s,u)=>s+ +PRES[u].c[id][1]-Object.values(PRES).filter(x=>(x.c||{})[id]==='V'+u).length,0);
      const RV=(C.covoiturage||{}).lieu;
      L.push(`🚗 Covoiturage : ${Dr.length?`${Dr.length} voiture${Dr.length>1?'s':''}, ${lib} place${lib>1?'s':''} libre${lib>1?'s':''}`:'pas encore de conducteur'}${RV?' · RDV '+RV:''}`);
    }else{
      const Q=apQui(id),pris=APERO.filter(([c])=>Q[c].length).map(([c,e,t])=>`${e} ${t} (${Q[c].length})`),manque=APERO.filter(([c])=>c!=='O'&&!Q[c].length).map(a=>a[2]);
      L.push(`🥂 Apéro : ${pris.length?pris.join(', '):'rien de prévu pour l’instant'}`);
      if(manque.length)L.push(`🙋 Il manque : ${manque.join(', ')}`);
    }
  }
  L.push('',`👉 Répondez dans l’appli : ${location.origin}/`);
  window.open('https://wa.me/?text='+encodeURIComponent(L.join('\n')),'_blank','noopener');
});
const push=()=>{
  const cur=myRec(),body={n:clean(cur.n||PSEUDO),q:+(cur.q||PQ)||0,ch:CH||cur.ch||'',chd:CHD||cur.chd||'',r:{...cur.r},c:{...(cur.c||{})},e:team};
  PRES[UID]=body;fillPres();
  writing=writing.then(()=>FS.collection('pres').doc(UID).set({...body,t:firebase.firestore.FieldValue.serverTimestamp()})).catch(err=>{
    note(err&&err.code==='permission-denied'?'Réponse refusée par la base : pseudo trop long ou trop de réponses.':'Réponse non enregistrée, vérifiez votre connexion puis réessayez.');
    fillPres()});
};
const needPseudo=()=>{if(clean(myRec().n||PSEUDO)&&(myRec().q||PQ||BUR))return false;if(!VIS)openWelcome(false);return true};
document.addEventListener('click',e=>{
  if(state!=='on')return;
  const b=e.target.closest('.pr button');
  if(b){if(needPseudo())return;
    const ev=b.closest('.pr').dataset.ev,v=b.dataset.v,cur=myRec(),r={...cur.r};
    if(!peut(ev,EVT())||(/^P[123]$/.test(v)&&+v[1]!==myQ()))return;
    if(r[ev]===v)delete r[ev];else r[ev]=v;
    PRES[UID]={...cur,n:cur.n||PSEUDO,r};push();return}
  const cb=e.target.closest('.cov [data-cv],.cov [data-np],.cov [data-ride]');
  if(cb){if(needPseudo())return;
    const ev=cb.closest('.cov').dataset.cov,cur=myRec(),c={...(cur.c||{})};
    if(!peut(ev,EVT()))return;
    if(cb.dataset.cv==='P'){PEND.add(ev);fillPres();return}
    if(cb.dataset.np){PEND.delete(ev);c[ev]='D'+(+cb.dataset.np)}
    else if(cb.dataset.cv==='X'){if(PEND.has(ev)){PEND.delete(ev);fillPres();return}delete c[ev]}
    else if(cb.dataset.cv==='C'){if(c[ev]==='C')delete c[ev];else c[ev]='C'}
    else if(cb.dataset.ride){const d=cb.dataset.ride,dv=((PRES[d]||{}).c||{})[ev]||'';
      if(!/^D[1-4]$/.test(dv)){note('Ce conducteur ne propose plus de place.');return}
      const pris=Object.entries(PRES).filter(([u,x])=>u!==UID&&(x.c||{})[ev]==='V'+d).length;
      if(pris>=+dv[1]){note('Désolé, cette voiture est complète.');fillPres();return}
      c[ev]='V'+d}
    PRES[UID]={...cur,n:cur.n||PSEUDO,c};push()}
});
const SU_ID='kreaty';
const estSuper=p=>p.toLowerCase()===SU_ID;
$('#meIn').addEventListener('input',()=>{$('#mePwBox').hidden=!estSuper(clean($('#meIn').value))});
const pret=async()=>{for(let i=0;i<40&&!(FS&&UID);i++)await new Promise(r=>setTimeout(r,250));return !!(FS&&UID)};
// Liste des joueurs chargée ? Sans elle, un pseudo déjà inscrit n'est pas reconnu (charte redemandée, fiche en double).
let PCHG=false;
const listePrete=async()=>{if(PCHG)return true;await pret();for(let i=0;i<32&&!PCHG;i++)await new Promise(r=>setTimeout(r,250));return PCHG};
(()=>{const ua=navigator.userAgent||'';if(!/WhatsApp|FBAN|FBAV|FB_IAB|Instagram|Messenger/i.test(ua))return;
  const b=$('#inApp');b.hidden=false;
  if(/Android/i.test(ua)){const a=$('#inAppGo');a.hidden=false;a.href='intent://'+location.host+location.pathname+'#Intent;scheme=https;package=com.android.chrome;end'}})();
function modeBureau(on){
  BURMODE=on;$('#burBox').hidden=!on;$('#joueurBox').hidden=on;$('#eq0').hidden=!on;$('#meBur').hidden=on;
  $('#meBur').textContent='🔐 Je fais partie du bureau';$('#meHint').hidden=true;$('#dejaBox').hidden=true;
  if(on){$('#meView').textContent='← Je suis joueur, pas du bureau';$('#burNom').value=BUREAU.find(b=>norm(b)===norm(PSEUDO))||''}
  else{$('#meView').textContent=vueTxt();const z=document.querySelector('input[name=eq][value="0"]');if(z.checked)z.checked=false}
}
$('#meBur').addEventListener('click',()=>modeBureau(true));
$('#meForm').addEventListener('submit',async e=>{
  e.preventDefault();$('#dejaBox').hidden=true;const h=$('#meHint'),r=document.querySelector('input[name=eq]:checked'),q=r?+r.value:-1;
  if(BURMODE){
    const p=$('#burNom').value,pw=$('#burPw').value;
    if(!p){h.textContent='Choisissez votre nom.';h.hidden=false;return}
    if(!pw){h.textContent='Entrez le mot de passe du bureau.';h.hidden=false;$('#burPw').focus();return}
    if(q<0){h.textContent='Choisissez votre équipe, ou « Je ne joue pas ».';h.hidden=false;return}
    h.textContent='Vérification…';h.hidden=false;
    if(!await pret()){h.textContent='Connexion impossible pour le moment, réessayez.';return}
    try{await FS.collection('admins').doc(UID).set({k:pw});ADMIN=true;ls.set('aslm-admin','1')}
    catch(_){h.textContent='Mot de passe du bureau incorrect.';$('#burPw').value='';$('#burPw').focus();return}
    $('#burPw').value='';h.hidden=true;BUR=true;ls.set('aslm-bureau','1');
    await listePrete();{const j=jumeau(p,null);if(j&&!(PRES[UID]&&Object.keys(PRES[UID].r||{}).length))reprendre(j)}
    PSEUDO=p;PQ=q;ls.set('aslm-pseudo',p);ls.set('aslm-q',q);VIS=false;ls.set('aslm-visiteur','');if(EPOCH)ls.set('aslm-epoch',EPOCH);
    team=q;ls.set('aslm-team',team);modeBureau(false);
    accepteCharte();finProfil();return;
  }
  let p=clean($('#meIn').value);
  if(!p){h.textContent='Indiquez votre prénom ou pseudo.';h.hidden=false;$('#meIn').focus();return}
  if(q<1){h.textContent='Choisissez votre équipe.';h.hidden=false;return}
  if(estBureau(p)&&!BUR&&!SUPER){h.textContent=`Le prénom « ${p} » est réservé au bureau : touchez « Je fais partie du bureau ».`;h.hidden=false;return}
  if(estSuper(p)&&!SUPER){
    const pw=$('#mePw').value;if(!pw){h.textContent='Entrez le mot de passe super admin.';h.hidden=false;$('#mePw').focus();return}
    h.textContent='Vérification…';h.hidden=false;
    if(!await pret()){h.textContent='Connexion impossible pour le moment, réessayez.';return}
    try{await FS.collection('supers').doc(UID).set({u:SU_ID,k:pw});SUPER=true;setPres();ADMIN=true;ls.set('aslm-super','1');ls.set('aslm-admin','1');$('#mePw').value='';$('#mePwBox').hidden=true}
    catch(_){h.textContent='Mot de passe incorrect : ce pseudo est réservé au super admin.';$('#mePw').value='';$('#mePw').focus();return}
    h.hidden=true;
  }
  if(!SUPER&&!PCHG){h.textContent='Un instant…';h.hidden=false;await listePrete();h.hidden=true}
  // Même prénom dans la même équipe : soit le même joueur sur un autre navigateur (il reprend sa fiche), soit un homonyme (il ajoute une lettre).
  if(!SUPER&&homonyme(p,q)){
    $('#dejaTxt').textContent=`Le prénom « ${p} » est déjà inscrit dans ${TL[q]}. C’est vous ?`;
    $('#dejaBox').hidden=false;$('#dejaBox').scrollIntoView({block:'center'});return}
  // Super admin qui revient : son mot de passe prouve que c'est lui, il retrouve ses réponses sans question
  if(SUPER){await listePrete();const j=homonyme(p,q);if(j&&!Object.keys(myRec().r||{}).length)reprendre(j)}
  valider(p,q);
});
for(const el of[$('#meIn'),...document.querySelectorAll('input[name=eq]')])el.addEventListener('input',()=>{$('#dejaBox').hidden=true});
$('#dejaOui').addEventListener('click',()=>{
  const r=document.querySelector('input[name=eq]:checked'),q=r?+r.value:-1,u=homonyme(clean($('#meIn').value),q);
  $('#dejaBox').hidden=true;if(!u)return;
  reprendre(u);valider(clean(PALL[u].n),q);
});
$('#dejaNon').addEventListener('click',()=>{
  const h=$('#meHint'),p=clean($('#meIn').value);$('#dejaBox').hidden=true;
  h.textContent=`Ajoutez une lettre à votre prénom (ex. ${p} D.) ou choisissez un autre pseudo, puis touchez « C’est parti ».`;h.hidden=false;$('#meIn').focus();
});
function valider(p,q){
  BUR=false;ls.set('aslm-bureau','');
  PSEUDO=p;PQ=q;ls.set('aslm-pseudo',p);ls.set('aslm-q',q);VIS=false;ls.set('aslm-visiteur','');if(EPOCH)ls.set('aslm-epoch',EPOCH);
  team=q;ls.set('aslm-team',team);
  accepteCharte();finProfil();
}
function finProfil(){
  closeWelcome();render();if(SUPER){renderAdmin();note('')}
  if(UID){PRES[UID]={...myRec(),n:PSEUDO,q:PQ,ch:CH||myRec().ch||'',chd:CHD||myRec().chd||''};push()}
}
$('#chGo').addEventListener('click',()=>{
  if(CHMODE!=='lire'){accepteCharte();finProfil();return}
  if(CHFORM){$('#chStep').hidden=true;$('#meForm').hidden=false;$('#welcome').classList.remove('step2');$('.wc>p').textContent='Bienvenue ! Dites-nous qui vous êtes pour répondre aux matchs, entraînements et covoiturages.';return}
  closeWelcome();fillMe();
});
$('#chBack').addEventListener('click',()=>openWelcome(false));
$('#meCancel').addEventListener('click',closeWelcome);
// Se déconnecter : ce téléphone oublie le profil. La fiche et les réponses restent ; en revenant avec le même prénom
// et la même équipe, l'appli demande « C'est vous ? » et les retrouve.
$('#meSort').addEventListener('click',async()=>{
  if(LIVE&&LIVE.filme()){closeWelcome();toast('Arrêtez d’abord votre live.');return}
  const n=clean(myRec().n||PSEUDO);
  if(!confirm(`Se déconnecter de « ${n} » sur ce téléphone ?\n\nVos réponses sont gardées. Pour les retrouver, remettez le même prénom et la même équipe.${ADMIN||SUPER||BUR?'\n\nVotre accès admin est aussi fermé sur ce téléphone : il faudra retaper le mot de passe.':''}`))return;
  const b=$('#meSort'),h=$('#meHint');b.disabled=true;b.textContent='Déconnexion…';h.hidden=true;
  try{
    // On attend la dernière réponse, puis on retire les accès et les notifications de ce téléphone (il faut du réseau)
    await Promise.race([(async()=>{
      await writing;
      for(const c of['supers','admins','tokens'])await FS.collection(c).doc(UID).delete();
    })(),new Promise((_,r)=>setTimeout(()=>r(Error('réseau')),8000))]);
    syncDone=true;await firebase.auth().signOut();
    for(const k of['aslm-pseudo','aslm-q','aslm-visiteur','aslm-charte','aslm-charte-d','aslm-bureau','aslm-admin','aslm-super','aslm-push','aslm-live-nom'])ls.set(k,'');
    location.reload();
  }catch(_){b.disabled=false;b.textContent='🚪 Se déconnecter';h.textContent='Déconnexion impossible pour le moment. Vérifiez votre connexion, puis réessayez.';h.hidden=false}
});
$('#meView').addEventListener('click',()=>{if(BURMODE){modeBureau(false);return}VIS=true;ls.set('aslm-visiteur','1');closeWelcome();fillPres()});
$('#meJoin').addEventListener('click',()=>openWelcome(false));
$('#meEdit').addEventListener('click',()=>openWelcome(true));

// ---------- Annonce du club ----------
function renderAnnonce(){
  const el=$('#annonce'),a=ANN;
  const ok=a&&typeof a.txt==='string'&&a.txt.trim()&&(!ISO.test(a.fin)||a.fin>=TODAY);
  el.hidden=!ok;if(!ok)return;
  const txt=a.txt.trim().slice(0,400),par=typeof a.par==='string'&&a.par?clean(a.par):'',v=JSON.stringify([txt,par]);
  if(el.dataset.v===v)return; // inchangée : on ne relance pas le défilement depuis le début
  el.dataset.v=v;ouvreAnnonce(false);
  // Le texte est écrit deux fois : la copie prend la suite quand le premier sort de l'écran
  const t=`${esc(txt)}${par?`<small>— ${esc(par)}</small>`:''}`;
  el.style.setProperty('--an-s',Math.max(10,(txt.length+par.length)*.17).toFixed(1)+'s');
  el.innerHTML=`<span class="an-i" aria-hidden="true">📢</span><span class="an-t"><span class="an-d"><span>${t}</span><span aria-hidden="true">${t}</span></span></span><span class="an-v" aria-hidden="true">▾</span>`;
}
// Un appui arrête le défilement et montre tout le texte
function ouvreAnnonce(o){const el=$('#annonce');el.classList.toggle('ouv',o);el.setAttribute('aria-expanded',o)}
$('#annonce').addEventListener('click',()=>ouvreAnnonce(!$('#annonce').classList.contains('ouv')));
$('#annonce').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('#annonce').click()}});

// Petit message en bas de l'écran avec « Annuler »
function toast(txt,undel){
  let el=$('#toast');if(!el){el=document.createElement('div');el.id='toast';el.setAttribute('role','status');document.body.appendChild(el)}
  el.innerHTML=`<span>${esc(txt)}</span>${undel?`<button type="button" data-undel="${esc(undel)}">Annuler</button>`:''}`;
  el.className='on';clearTimeout(toast.t);toast.t=setTimeout(()=>{el.className=''},8000);
}
// ---------- Espace responsable ----------
function renderAdmin(){
  $('#adForm').hidden=ADMIN;$('#adPanel').hidden=!ADMIN;$('#suForm').hidden=SUPER;$('#suPanel').hidden=!SUPER;if(SUPER)renderSuper();
  const CX='Connexion à la base en cours…';
  renderLic();
  if(!live()){$('#adMsg').textContent=CX;return}
  if($('#adMsg').textContent===CX)$('#adMsg').textContent='';
  if(!ADMIN)return;
  if(!$('#anForm').contains(document.activeElement)&&$('#anForm').dataset.v!==JSON.stringify(ANN||{})){$('#anForm').dataset.v=JSON.stringify(ANN||{});$('#anTxt').value=ANN&&ANN.txt||'';$('#anFin').value=ANN&&ISO.test(ANN.fin)?ANN.fin:''}
  suiviPush();
  const aj=(EXTRA.ajouts||[]).filter(a=>a&&a.date>=TODAY);
  $('#ajList').innerHTML=aj.length?aj.map(a=>`<li>${esc(fLong.format(pd(a.date)))}${a.heure?' · '+esc(a.heure):''} · ${esc(a.gymnase)} ${(a.equipes||[]).map(e=>'· Équipe '+(+e)).join(' ')}${a.loisir?' · Loisir':''}</li>`).join(''):'<li>Aucun pour l’instant.</li>';
  const sp=(EXTRA.suppr||[]).filter(s=>s.slice(1,11)>=TODAY);
  $('#spList').innerHTML=sp.length?sp.map(s=>`<li>${esc(fLong.format(pd(s.slice(1,11))))} · ${esc(s.slice(12))} <button type="button" class="lnk" data-undel="${esc(s)}">Rétablir</button></li>`).join(''):'<li>Aucun.</li>';
}
// Où en est la notification de l'annonce : demandée par un admin (annonce.push), lancée par Cloudflare (cloudflare/worker.js),
// envoyée par GitHub (scripts/annonce.py -> config/push). Rien ne part entre 23 h et 7 h.
const enRoute=()=>{
  const t=ANN.t&&ANN.t.toDate?ANN.t.toDate():new Date(),dep=new Date(t),h=t.getHours();
  if(h>=23)dep.setDate(dep.getDate()+1);if(h>=23||h<7)dep.setHours(7,0,0,0);
  const min=(Date.now()-dep)/6e4;
  return min<0?'🌙 Notification demandée : elle partira à 7 h du matin. Pour l’annuler avant, effacez l’annonce.':min<15?'⏳ Notification demandée : elle part dans les 2 à 3 minutes. Pour l’annuler avant, effacez l’annonce.':'⚠️ La notification n’est pas partie. Prévenez le responsable de l’appli. L’annonce reste affichée dans l’appli.';
};
function suiviPush(){
  const el=$('#anSuivi'),id=ANN&&ANN.push;el.hidden=!id;clearTimeout(suiviPush.t);if(!id)return;
  const e=ENVOI&&ENVOI.id===id?ENVOI:null,n=e?+e.ok||0:0;
  el.textContent=!e||e.etat==='cours'?enRoute():e.etat==='ok'?`✅ Notification envoyée à ${n} téléphone${n>1?'s':''}.`:e.etat==='vide'?'Personne n’a encore activé les notifications.':'⚠️ La notification n’a pas pu être envoyée. L’annonce reste affichée dans l’appli.';
  if(!e||e.etat==='cours')suiviPush.t=setTimeout(suiviPush,6e4);
}
const saveCfg=(doc,data)=>FS.collection('config').doc(doc).set({...data,t:firebase.firestore.FieldValue.serverTimestamp()});
const modifCreneaux=f=>{const r=FS.collection('config').doc('creneaux');return FS.runTransaction(async t=>{const d=await t.get(r),x=d.exists?d.data():{};
  t.set(r,{...f({ajouts:(Array.isArray(x.ajouts)?x.ajouts:[]).filter(Boolean),suppr:(Array.isArray(x.suppr)?x.suppr:[]).filter(s=>typeof s==='string')}),t:firebase.firestore.FieldValue.serverTimestamp()})})};
const adErr=e=>{$('#adMsg').textContent=e&&e.code==='permission-denied'?'Refusé : vérifiez que l’espace admin est bien déverrouillé.':'Non enregistré, vérifiez votre connexion.'};
$('#adForm').addEventListener('submit',async e=>{
  e.preventDefault();if(!live())return;
  const k=$('#adCode').value.trim();if(!k)return;
  $('#adMsg').textContent='Vérification…';
  try{await FS.collection('admins').doc(UID).set({k});ADMIN=true;ls.set('aslm-admin','1');$('#adMsg').textContent='';$('#adCode').value='';renderAdmin();renderAgenda()}
  catch(_){$('#adMsg').textContent='Mot de passe incorrect.'}
});
$('#anForm').addEventListener('submit',async e=>{
  e.preventDefault();const txt=$('#anTxt').value.trim().slice(0,400),fin=$('#anFin').value,psh=$('#anPush').checked;
  if(psh&&!txt){$('#adMsg').textContent='Écrivez d’abord le message à envoyer.';$('#anTxt').focus();return}
  if(psh&&!confirm(`Envoyer cette notification à tous les abonnés ?\n\n« ${txt} »\n\nUne fois partie, elle ne peut plus être annulée.`))return;
  const a={txt,fin:ISO.test(fin)?fin:'',par:clean(myRec().n||PSEUDO)};
  if(psh)a.push=Date.now().toString(36)+Math.random().toString(36).slice(2,8);
  // Simple correction de la date pendant que la notification est en route : on garde la demande
  else if(ANN&&ANN.push&&ANN.txt===txt)a.push=ANN.push;
  try{await saveCfg('annonce',a);$('#anPush').checked=false;$('#adMsg').textContent=psh?'Annonce publiée, notification demandée.':txt?'Annonce publiée.':'Annonce effacée.'}catch(er){adErr(er)}
});
$('#anDel').addEventListener('click',async()=>{try{await saveCfg('annonce',{txt:'',fin:''});$('#anTxt').value='';$('#adMsg').textContent='Annonce effacée.'}catch(er){adErr(er)}});
$('#ajGym').addEventListener('change',()=>{$('#ajAutre').hidden=$('#ajGym').value!=='autre'});
$('#ajForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const date=$('#ajDate').value,g=$('#ajGym').value==='autre'?$('#ajAutre').value.trim().slice(0,40):$('#ajGym').value;
  if(!ISO.test(date)||!g){$('#adMsg').textContent='Indiquez au moins la date et le gymnase.';return}
  const a={date,gymnase:g,equipes:[1,2,3].filter(n=>$('#ajE'+n).checked),loisir:$('#ajLo').checked,heure:$('#ajH').value||'',note:$('#ajNote').value.trim().slice(0,140)};
  const b=$('#ajForm [type=submit]');b.disabled=true;
  try{await modifCreneaux(x=>({ajouts:[...x.ajouts.filter(y=>y.date>=TODAY),a].slice(-150),suppr:x.suppr}));$('#adMsg').textContent='Entraînement ajouté.';$('#ajForm').reset();$('#ajAutre').hidden=true}catch(er){adErr(er)}
  b.disabled=false;
});
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-del],[data-undel]');if(!b||!ADMIN)return;
  const id=b.dataset.del,aj='aj'in b.dataset;
  if(id){const t=T.find(x=>tid(x)===id&&!!x.aj===aj);if(!confirm(`Supprimer l’entraînement du ${t?fLong.format(pd(t.d)):''} à ${t?t.g:''} ?\n\nIl disparaîtra de l’agenda de tout le monde (vous pourrez le rétablir dans l’espace admin).`))return}
  try{await modifCreneaux(({ajouts,suppr})=>{suppr=suppr.filter(s=>s.slice(1,11)>=TODAY);
    if(!id)suppr=suppr.filter(s=>s!==b.dataset.undel);else if(aj)ajouts=ajouts.filter(a=>'t'+a.date+'-'+a.gymnase!==id);else suppr=[...new Set([...suppr,id])].slice(-200);
    return{ajouts,suppr}});$('#adMsg').textContent=id?'Entraînement supprimé.':'Entraînement rétabli.';if(!id){const t=$('#toast');if(t)t.className=''}
    if(id)toast('Entraînement supprimé.',aj?'':id)}catch(er){adErr(er)}
});
// ---------- Licences : lues par tous dans l'appli, modifiées par le bureau et le super admin. Les numéros sont dans la base, jamais dans ce dépôt public. ----------
const LIQ=['','ASLM 1','ASLM 2','ASLM 3'],nomLic=v=>String(v||'').replace(/\s+/g,' ').trim().slice(0,60),numLic=v=>String(v||'').replace(/\D/g,'').slice(0,8),numMai=v=>String(v??'').replace(/\D/g,'').slice(0,3).replace(/^0+(?=\d)/,'');
const cleLic=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const lisLic=d=>{const l=d.exists&&d.data().l;return(Array.isArray(l)?l:[]).filter(x=>x&&nomLic(x.n)).map(x=>({n:nomLic(x.n),l:numLic(x.l),q:LIQ[+x.q]?+x.q:0,m:numMai(x.m)})).sort((a,b)=>a.n.localeCompare(b.n,'fr'))};
function suisLic(){
  if(!UID||!FS||licStop)return;
  licStop=FS.collection('licences').doc('liste').onSnapshot(d=>{LIC=lisLic(d);licErr='';renderLic()},
    e=>{licStop=null;LIC=null;licErr=e&&e.code==='permission-denied'?'Les licences ne sont pas encore ouvertes à tous dans la base.':'Liste indisponible, vérifiez votre connexion.';renderLic()});
}
const licVues=()=>{const m=cleLic($('#liQ').value).split(' ').filter(Boolean);return (LIC||[]).filter(x=>(!team||x.q===team)&&(t=>m.every(k=>t.includes(k)||(k.length>2&&x.l.includes(k))))(cleLic(x.n+' '+LIQ[x.q])))};
// Rangé par équipe (boutons du haut)
function renderLic(){
  if($('#v-licences').hidden)return;
  $('#liBox').hidden=!LIC;$('#liPlus').hidden=!ADMIN;$('#liCx').hidden=ADMIN;$('#liImp').hidden=!SUPER;if(!ADMIN&&!$('#liForm').hidden)finLic();
  if(!UID){$('#liMsg').textContent=state==='err'||(state==='off'&&!self.FIREBASE_CONFIG)?'Connexion à la base impossible, réessayez.':'Connexion à la base en cours…';return}
  if(!LIC){if(!licErr)suisLic();$('#liMsg').textContent=licErr||'Chargement…';return}
  if(/^(Chargement|Connexion|Liste ind|Les lic)/.test($('#liMsg').textContent))$('#liMsg').textContent='';
  const v=licVues(),sans=v.filter(x=>!x.l).length;
  $('#liNb').textContent=team===4?'Les licences des Loisirs ne sont pas suivies ici.':!LIC.length?'Aucune licence enregistrée pour l’instant.':`Touchez un numéro pour le copier, ou cochez des noms.${sans?` ${sans} à compléter.`:''}`;
  barreLic();
  $('#liList').innerHTML=[1,2,3,0].map(q=>{const l=v.filter(x=>x.q===q);return !l.length?'':`<div class="ligr"><h2>${LIQ[q]||'Sans équipe'} <small>· ${l.length}</small></h2><button type="button" class="btn" data-ligr="${q}">Tout copier</button></div><ul class="sul lil">${l.map(x=>`<li><label class="nm"><input type="checkbox" data-lisel="${esc(x.n)}"${x.l?licSel.has(x.n)?' checked':'':' disabled'}><i class="mo"${x.m?` aria-label="Maillot ${x.m}"`:' aria-hidden="true"'}>${x.m||''}</i><span>${esc(x.n)}</span></label>${x.l?`<button type="button" class="num" data-licop="${x.l}" aria-label="Copier le numéro de ${esc(x.n)}">${x.l}</button>`:'<button type="button" class="num" disabled>à compléter</button>'}${ADMIN?`<button type="button" class="ed" data-limod="${esc(x.n)}" aria-label="Modifier ${esc(x.n)}">✏️</button>`:''}</li>`).join('')}</ul>`}).join('');
}
// Sélection gardée quand on change d'équipe ou qu'on cherche un autre nom
const licChoisis=()=>[1,2,3,0].flatMap(q=>(LIC||[]).filter(x=>x.q===q&&x.l&&licSel.has(x.n)));
function barreLic(){const n=licChoisis().length;$('#liBar').hidden=!n;$('#liBarTxt').textContent=`${n} choisi${n>1?'s':''}`;$('#liBarGo').textContent='📋 Copier'}
// Texte copié : nom, maillot s'il est connu, licence
const texteLic=l=>l.map(x=>x.n+(x.m?' · maillot '+x.m:'')+' · licence '+x.l).join('\n');
async function copie(t){
  try{await navigator.clipboard.writeText(t);return true}catch(_){}
  const z=document.createElement('textarea');z.value=t;z.style.cssText='position:fixed;opacity:0';document.body.append(z);z.select();let ok=false;try{ok=document.execCommand('copy')}catch(_){}z.remove();return ok;
}
const licEr=e=>{$('#liMsg').textContent=e&&e.deja?`Déjà dans la liste : ${e.deja.n}${e.deja.l?' ('+e.deja.l+')':''}.`:e&&e.code==='permission-denied'?'Refusé par la base : seul le bureau peut modifier les licences.':'Non enregistré, vérifiez votre connexion.'};
// Plusieurs personnes du bureau peuvent modifier en même temps : on repart toujours de la liste à jour sur le serveur
const saveLic=f=>{const r=FS.collection('licences').doc('liste');return FS.runTransaction(async t=>{const l=f(lisLic(await t.get(r)));t.set(r,{l:l.slice(0,600),t:firebase.firestore.FieldValue.serverTimestamp()})})};
function finLic(){licMod='';$('#liForm').reset();$('#liTit').textContent='Ajouter une licence';$('#liDel').hidden=$('#liForm').hidden=true}
$('#liQ').addEventListener('input',renderLic);
$('#liX').addEventListener('click',finLic);
$('#liPlus').addEventListener('click',()=>{if(!ADMIN)return;finLic();$('#liE').value=team<4?team:0;$('#liForm').hidden=false;$('#liN').focus()});
$('#liList').addEventListener('change',e=>{const c=e.target.closest('[data-lisel]');if(!c)return;licSel[c.checked?'add':'delete'](c.dataset.lisel);barreLic()});
$('#liBarX').addEventListener('click',()=>{licSel.clear();renderLic()});
$('#liBarGo').addEventListener('click',async()=>{const l=licChoisis(),ok=await copie(texteLic(l));$('#liBarGo').textContent=ok?'✅ Copié':'Copie impossible';setTimeout(barreLic,1500)});
$('#liDel').addEventListener('click',async()=>{
  if(!ADMIN||!LIC||!licMod||!confirm(`Supprimer la licence de ${licMod} ?`))return;
  const nom=licMod;
  try{await saveLic(l=>l.filter(y=>y.n!==nom));finLic();$('#liMsg').textContent='Licence supprimée.';toast('Licence supprimée.')}catch(er){licEr(er)}
});
$('#liList').addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b||!LIC)return;
  const fait=ok=>{b.textContent=ok?'✅ Copié':'Copie impossible';setTimeout(renderLic,1500)};
  if(b.dataset.licop){fait(await copie(b.dataset.licop));return}
  if(b.dataset.ligr){const l=licVues().filter(x=>x.q===+b.dataset.ligr),o=l.filter(x=>x.l),ok=await copie(texteLic(o));fait(ok);
    if(ok)$('#liMsg').textContent=`${o.length} licence${o.length>1?'s':''} copiée${o.length>1?'s':''} : il suffit de coller.${l.length>o.length?` ${l.length-o.length} sans numéro non copiée${l.length-o.length>1?'s':''}.`:''}`;return}
  if(!ADMIN)return;
  if(b.dataset.limod){const x=LIC.find(y=>y.n===b.dataset.limod);if(!x)return;licMod=x.n;$('#liN').value=x.n;$('#liL').value=x.l;$('#liM').value=x.m;$('#liE').value=x.q;$('#liTit').textContent='Modifier la licence';$('#liDel').hidden=$('#liForm').hidden=false;$('#liForm').scrollIntoView({block:'center'});$('#liL').focus({preventScroll:true});return}
});
$('#liForm').addEventListener('submit',async e=>{
  e.preventDefault();if(!ADMIN||!LIC)return;
  const x={n:nomLic($('#liN').value),l:numLic($('#liL').value),q:+$('#liE').value||0,m:numMai($('#liM').value)};if(!x.n)return;
  if(x.l&&x.l.length<5){$('#liMsg').textContent='Numéro de licence trop court.';return}
  const k=cleLic(x.n),nom=licMod,b=$('#liForm [type=submit]');b.disabled=true;
  try{await saveLic(l=>{const deja=l.find(y=>y.n!==nom&&(cleLic(y.n)===k||(x.l&&y.l===x.l)));if(deja)throw{deja};return[...l.filter(y=>y.n!==nom),x]});finLic();$('#liMsg').textContent='Licence enregistrée.';toast('Licence enregistrée.')}catch(er){licEr(er)}
  b.disabled=false;
});
$('#liImp').addEventListener('click',()=>$('#liFic').click());
$('#liFic').addEventListener('change',async e=>{
  const f=e.target.files[0];e.target.value='';if(!f||!SUPER||!LIC)return;
  const b=await f.arrayBuffer();let t=new TextDecoder().decode(b);if(t.includes('\ufffd'))t=new TextDecoder('windows-1252').decode(b);
  const R=t.split(/\r?\n/).filter(x=>x.trim()).map(x=>x.split(/[;\t]/).map(y=>y.replace(/^"|"$/g,'').trim())),H=(R.shift()||[]).map(cleLic),i=H.indexOf('nom'),p=H.indexOf('prenom'),q=H.indexOf('equipe'),n=H.findIndex(h=>h.includes('licence')),mi=H.findIndex(h=>h.includes('maillot'));
  if(i<0||(n<0&&mi<0)){$('#liMsg').textContent='Fichier non reconnu : il faut les colonnes Nom, Prénom et Licence (ou Maillot).';return}
  let neuf=0,maj=0,absents=[];
  const fusion=liste=>{const l=liste.map(x=>({...x}));neuf=maj=0;absents=[];
  for(const r of R){
    const x={n:nomLic((r[i]||'')+' '+(p<0?'':r[p]||'')),l:n<0?'':numLic(r[n]),q:q<0?0:Math.max(0,LIQ.findIndex(v=>v&&cleLic(v)===cleLic(r[q]))),m:mi<0?'':numMai(r[mi])};if(!x.n)continue;
    const a=l.find(y=>cleLic(y.n)===cleLic(x.n)||(x.l&&y.l===x.l));
    // Un numéro déjà saisi n'est jamais effacé par une case vide du fichier
    if(a){const z={n:x.n,l:x.l||a.l,q:x.q||a.q,m:x.m||a.m||''};if(z.n!==a.n||z.l!==a.l||z.q!==a.q||z.m!==(a.m||''))maj++;Object.assign(a,z)}
    // Un nom inconnu sans numéro de licence n'est pas ajouté : on le signale (sans doute écrit autrement)
    else if(!x.l)absents.push(x.n);else{l.push(x);neuf++}
  }
  return l};fusion(LIC);
  const pas=absents.length?` Pas trouvé${absents.length>1?'s':''} dans la liste : ${absents.join(', ')}.`:'';
  if(!neuf&&!maj){$('#liMsg').textContent='Rien de nouveau dans ce fichier.'+pas;return}
  if(!confirm(`Importer les licences ?\n\n${neuf} à ajouter, ${maj} à mettre à jour.${absents.length?`\n${absents.length} nom${absents.length>1?'s':''} non trouvé${absents.length>1?'s':''}, laissé${absents.length>1?'s':''} de côté.`:''}`))return;
  try{await saveLic(fusion);$('#liMsg').textContent=`Licences importées : ${neuf} ajoutée${neuf>1?'s':''}, ${maj} mise${maj>1?'s':''} à jour.`+pas}catch(er){licEr(er)}
});
// ---------- Super admin ----------
const VAL={P:'Présent',A:'Absent',P1:'Présent avec ASLM 1',P2:'Présent avec ASLM 2',P3:'Présent avec ASLM 3'};
const tkTxt=v=>{const p=apParse(v);return p.codes.length?'🥂 '+esc(p.codes.map(c=>APERO.find(a=>a[0]===c)[2]).join(', ')+(p.autre?' ('+p.autre+')':'')):''};
const covTxt=(v,ev)=>!v?'':/^D[1-4]$/.test(v)?`🚗 conduit (${v[1]} pl.)`:v==='C'?'🚗 cherche une place':v[0]==='V'?`🚗 passager de ${esc(clean((PRES[v.slice(1)]||{}).n)||'?')}`:'';
function evLabels(){
  const o={};
  for(const m of M)if(!m.x)o[mid(m)]={d:m.d,t:`${fWd.format(pd(m.d))} ${pd(m.d).getDate()}/${pd(m.d).getMonth()+1} · ${derby(m)?'Derby ':''}${m.a} – ${m.b}`};
  for(const t of T)if(!t.f)o[tid(t)]={d:t.d,t:`${fWd.format(pd(t.d))} ${pd(t.d).getDate()}/${pd(t.d).getMonth()+1} · Entraînement ${t.g}`};
  return o;
}
function renderSuper(){
  if(!SUPER)return;
  const ids=Object.keys(PRES).sort((a,b)=>clean(PRES[a].n).localeCompare(clean(PRES[b].n),'fr'));
  const ins=ids.filter(u=>clean(PRES[u].n)),nb=f=>ins.filter(u=>f(PRES[u])).length,val=nb(x=>x.ch===CHARTE_V);
  $('#suNb').innerHTML=`<b>${ins.length}</b> inscrit${ins.length>1?'s':''}<small>${[1,2,3,4].map(q=>`${esc(TL[q])} : ${nb(x=>+x.q===q)}`).join(' · ')}${nb(x=>!+x.q)?` · Sans équipe (bureau) : ${nb(x=>!+x.q)}`:''}<br>Charte validée : ${val}/${ins.length}</small>`;
  $('#suPlayers').innerHTML=ids.length?ids.map(u=>{const x=PRES[u];const n=Object.keys(x.r||{}).length+Object.keys(x.c||{}).length;
    const dbl=fichesDe(u).length-1;
    return `<li><span>${who(u)} <small>· ${n} réponse${n>1?'s':''}${dbl?` · ${dbl} ancienne${dbl>1?'s':''} fiche${dbl>1?'s':''} en double`:''} · ${x.ch===CHARTE_V?'✅ charte validée'+(x.chd&&!isNaN(new Date(x.chd))?' le '+new Date(x.chd).toLocaleString('fr-FR',{day:'numeric',month:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit'}).replace(' ',' à ').replace(':','h'):' (date non connue)'):'⚠️ charte non validée'}</small></span>${dbl?`<button type="button" class="dbl" data-sudbl="${esc(u)}">🧹 Supprimer les doublons</button>`:''}<button type="button" data-sudel="${esc(u)}">Supprimer</button></li>`}).join(''):'<li>Aucun joueur.</li>';
  const L=evLabels(),used=new Set();
  for(const x of Object.values(PRES)){for(const k of Object.keys(x.r||{}))used.add(k);for(const k of Object.keys(x.c||{}))used.add(k.replace(/#[kb]$/,''))}
  const evs=[...used].filter(k=>L[k]).sort((a,b)=>L[a].d.localeCompare(L[b].d));
  const sel=$('#suEv'),cur=sel.value;
  sel.innerHTML=evs.length?evs.map(k=>`<option value="${esc(k)}">${esc(L[k].t)}</option>`).join(''):'<option value="">Aucun sondage avec des réponses</option>';
  if(evs.includes(cur))sel.value=cur;
  const ev=sel.value;
  const rs=ev?ids.filter(u=>(PRES[u].r||{})[ev]||(PRES[u].c||{})[ev]||(PRES[u].c||{})[ev+'#k']||pronoDe(PRES[u],ev)):[];
  $('#suAns').innerHTML=rs.length?rs.map(u=>{const x=PRES[u];return `<li><span>${who(u)} <small>· ${esc(VAL[(x.r||{})[ev]]||'')} ${covTxt((x.c||{})[ev],ev)} ${tkTxt((x.c||{})[ev+'#k'])} ${pronoDe(x,ev)?'🎯 prono':''}</small></span><button type="button" data-suans="${esc(u)}">Retirer</button></li>`}).join(''):'';
  $('#suClear').hidden=!rs.length;
}
const savePres=(u,x)=>FS.collection('pres').doc(u).set({n:clean(x.n),q:+x.q||0,ch:x.ch||'',chd:x.chd||'',r:x.r||{},c:x.c||{},e:+x.e||0,t:firebase.firestore.FieldValue.serverTimestamp()});
const retirer=(u,ev)=>{const x=PRES[u];if(!x)return Promise.resolve();const r={...(x.r||{})},c={...(x.c||{})};delete r[ev];delete c[ev];delete c[ev+'#k'];delete c[ev+'#b'];return savePres(u,{...x,r,c})};
$('#suEv').addEventListener('change',renderSuper);
$('#suForm').addEventListener('submit',async e=>{
  e.preventDefault();if(!live())return;
  const u=$('#suId').value.trim(),k=$('#suPw').value;
  $('#adMsg').textContent='Vérification…';
  try{await FS.collection('supers').doc(UID).set({u,k});SUPER=true;setPres();ADMIN=true;ls.set('aslm-super','1');ls.set('aslm-admin','1');$('#suPw').value='';$('#adMsg').textContent='Super admin connecté.';renderAdmin();renderAgenda()}
  catch(_){$('#adMsg').textContent='Identifiant ou mot de passe incorrect.'}
});
$('#suOut').addEventListener('click',()=>{SUPER=false;setPres();ls.set('aslm-super','');FS&&FS.collection('supers').doc(UID).delete().catch(()=>{});if(ls.get('aslm-admin')==='1'){FS.collection('admins').doc(UID).get().then(a=>{ADMIN=a.exists;if(!ADMIN)ls.set('aslm-admin','');renderAdmin();renderAgenda()}).catch(()=>{})}renderAdmin()});
document.addEventListener('click',async e=>{
  if(!SUPER)return;
  const d=e.target.closest('[data-sudel]'),a=e.target.closest('[data-suans]'),b=e.target.closest('[data-sudbl]');
  try{
    // Doublons : on garde la fiche affichée (la plus récente) et on efface les anciennes.
    if(b){const u=b.dataset.sudbl,n=clean((PRES[u]||{}).n)||'ce joueur',vieux=fichesDe(u).filter(v=>v!==u&&v!==UID);
      if(!vieux.length)return;
      if(!confirm(`Supprimer ${vieux.length} ancienne${vieux.length>1?'s':''} fiche${vieux.length>1?'s':''} de ${n} ?\n\nLa fiche la plus récente est gardée.`))return;
      for(const v of vieux)await FS.collection('pres').doc(v).delete();$('#adMsg').textContent=`Doublons de ${n} supprimés.`}
    if(d){const u=d.dataset.sudel,n=clean((PRES[u]||{}).n)||'ce joueur';
      const fs=fichesDe(u),dbl=fs.length-1;
      if(!confirm(`Supprimer ${n} ?\n\nSon pseudo, son équipe, toutes ses réponses et ses covoiturages seront effacés définitivement.${dbl?`\n(Ses ${dbl} ancienne${dbl>1?'s':''} fiche${dbl>1?'s':''} en double aussi.)`:''}`))return;
      if(fs.includes(UID))syncDone=true;
      for(const v of fs)await FS.collection('pres').doc(v).delete();$('#adMsg').textContent=`${n} a été supprimé.`}
    if(a){const u=a.dataset.suans,ev=$('#suEv').value,n=clean((PRES[u]||{}).n)||'ce joueur';
      if(!confirm(`Retirer la réponse de ${n} pour ce sondage ?`))return;
      await retirer(u,ev);$('#adMsg').textContent=`Réponse de ${n} retirée.`}
  }catch(er){adErr(er)}
});
$('#suClear').addEventListener('click',async()=>{
  if(!SUPER)return;const ev=$('#suEv').value;if(!ev)return;
  const us=Object.keys(PRES).filter(u=>(PRES[u].r||{})[ev]||(PRES[u].c||{})[ev]||(PRES[u].c||{})[ev+'#k']||pronoDe(PRES[u],ev));
  if(!confirm(`Vider ce sondage ?\n\n${us.length} réponse${us.length>1?'s':''} (présences, covoiturage, apéro et pronos) seront effacées définitivement.`))return;
  try{for(const u of us)await retirer(u,ev);$('#adMsg').textContent='Sondage vidé.'}catch(er){adErr(er)}
});
$('#razBtn').addEventListener('click',async()=>{
  if(!SUPER||!FS)return;
  if(!confirm('Effacer TOUS les comptes ?\n\nPseudos, équipes, réponses et covoiturages de tous les joueurs seront supprimés définitivement. Chacun devra retaper son pseudo et son équipe.'))return;
  if(!confirm('Dernière confirmation : tout effacer ? Cette action ne peut pas être annulée.'))return;
  $('#adMsg').textContent='Effacement en cours…';
  try{
    syncDone=true;
    const r=await FS.collection('config').doc('reset').get();
    await saveCfg('reset',{v:(r.exists?(+r.data().v||0):0)+1});
    const sn=await FS.collection('pres').get();
    for(const d of sn.docs)await d.ref.delete();
    $('#adMsg').textContent=`${sn.size} compte${sn.size>1?'s':''} effacé${sn.size>1?'s':''}. Tout le monde repart de zéro.`;
  }catch(er){adErr(er)}
});
$('#adOut').addEventListener('click',()=>{if(SUPER){SUPER=false;setPres();ls.set('aslm-super','');FS&&FS.collection('supers').doc(UID).delete().catch(()=>{})}ADMIN=false;EDIT=false;if(BUR){BUR=false;ls.set('aslm-bureau','')}ls.set('aslm-admin','');FS&&FS.collection('admins').doc(UID).delete().catch(()=>{});renderAdmin();renderAgenda()});

// ---------- Notifications : résultats FFVB (scripts/notifier.py) et annonces des admins (scripts/annonce.py) ----------
const pushOK='Notification'in window&&'serviceWorker'in navigator&&'PushManager'in window;
const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const ios=/iphone|ipad|ipod/i.test(navigator.userAgent);
let PUSH=ls.get('aslm-push')==='1';
function fillPush(){
  const el=$('#push');const vapid=self.FIREBASE_VAPID;
  if(state!=='on'||!vapid){el.hidden=true;return}
  el.hidden=false;
  // Discret : petite ligne en haut tant que ce n'est pas activé, tout en bas de l'agenda ensuite
  const actif=PUSH&&pushOK&&Notification.permission==='granted';
  el.classList.toggle('fin',actif);if(actif)$('#pastList').after(el);else $('#next').before(el);
  if(ios&&!standalone){$('#pushTxt').textContent='🔔 Pour recevoir les notifications, ouvrez l’appli depuis l’écran d’accueil.';$('#pushBtn').hidden=true;return}
  if(!pushOK){$('#pushTxt').textContent='🔔 Ce navigateur ne permet pas les notifications.';$('#pushBtn').hidden=true;return}
  if(PUSH&&Notification.permission==='granted'){$('#pushTxt').textContent='🔔 Notifications activées';$('#pushBtn').hidden=false;$('#pushBtn').textContent='Désactiver';return}
  if(Notification.permission==='denied'){$('#pushTxt').textContent='🔕 Notifications bloquées dans les réglages du téléphone';$('#pushBtn').hidden=true;return}
  $('#pushTxt').textContent='🔔 Résultats et infos du club ?';$('#pushBtn').hidden=false;$('#pushBtn').textContent='Activer';
}
async function registerPush(ask){
  if(!pushOK||!self.FIREBASE_VAPID||!UID)return false;
  if(ask){const p=await Notification.requestPermission();if(p!=='granted'){fillPush();return false}}
  else if(Notification.permission!=='granted')return false;
  if(!firebase.messaging)await loadJS(`https://www.gstatic.com/firebasejs/${FBV}/firebase-messaging-compat.js`);
  const reg=await navigator.serviceWorker.register('sw.js');await navigator.serviceWorker.ready;
  const tok=await firebase.messaging().getToken({vapidKey:self.FIREBASE_VAPID,serviceWorkerRegistration:reg});
  if(!tok)return false;
  await FS.collection('tokens').doc(UID).set({tok,e:team,t:firebase.firestore.FieldValue.serverTimestamp()});
  return true;
}
$('#pushBtn').addEventListener('click',async()=>{
  const b=$('#pushBtn');b.disabled=true;note('');
  try{
    if(PUSH&&Notification.permission==='granted'){await FS.collection('tokens').doc(UID).delete();PUSH=false;ls.set('aslm-push','')}
    else if(await registerPush(true)){PUSH=true;ls.set('aslm-push','1')}
  }catch(_){note('Impossible d’activer les notifications sur cet appareil pour le moment.')}
  b.disabled=false;fillPush();
});

// ---------- Démarrage Firebase ----------
(async()=>{
  const cfg=self.FIREBASE_CONFIG;if(!cfg||!cfg.apiKey){state='off';note(MSG.off);fillPres();return}
  try{
    for(const f of['app','auth','firestore'])await loadJS(`https://www.gstatic.com/firebasejs/${FBV}/firebase-${f}-compat.js`);
    firebase.initializeApp(cfg);
    FS=firebase.firestore();
    try{await FS.enablePersistence({synchronizeTabs:true})}catch(_){}
    const cred=await firebase.auth().signInAnonymously();UID=cred.user.uid;chercheLives();
    // Réinitialisation des comptes par un admin : on oublie le profil enregistré sur ce téléphone
    const raz=v=>{EPOCH=v;if((+ls.get('aslm-epoch')||0)>=v)return;PSEUDO='';PQ=0;VIS=false;for(const k of['aslm-pseudo','aslm-q','aslm-visiteur','aslm-charte','aslm-charte-d','aslm-bureau'])ls.set(k,'');CH='';CHD='';BUR=false;ls.set('aslm-epoch',v);syncDone=true};
    try{const d=await FS.collection('config').doc('reset').get();raz(d.exists?(+d.data().v||0):0)}catch(_){}
    syncDone=false;
    FS.collection('config').doc('reset').onSnapshot(d=>{const v=d.exists?(+d.data().v||0):0;if(v>(+ls.get('aslm-epoch')||0)){raz(v);fillPres()}},()=>{});
    state='on';note('');fillPres();
    const tm=setTimeout(()=>{if(state==='on'){state='slow';note(MSG.slow);fillPres()}},10000);
    FS.collection('pres').onSnapshot(sn=>{clearTimeout(tm);if(state==='slow'){state='on';note('')}
      const o={};sn.forEach(d=>{const b=d.data();if(b&&b.r&&typeof b.r==='object')o[d.id]={n:typeof b.n==='string'?b.n:'',ch:typeof b.ch==='string'?b.ch:'',chd:typeof b.chd==='string'?b.chd:'',q:[1,2,3,4].includes(b.q)?b.q:0,b:typeof b.n==='string'&&estBureau(b.n),r:b.r,c:b.c&&typeof b.c==='object'?b.c:{},tm:b.t&&b.t.toMillis?b.t.toMillis():0}});
      PALL=o;PCHG=true;setPres();
      const mine0=PRES[UID];
      if(mine0)seenMine=true;else if(seenMine)syncDone=true; // fiche effacée par un admin : on ne la recrée pas
      if(mine0&&mine0.ch===CHARTE_V&&CH!==CHARTE_V){CH=CHARTE_V;ls.set('aslm-charte',CH);if(mine0.chd){CHD=mine0.chd;ls.set('aslm-charte-d',CHD)}}
      if(mine0&&mine0.n&&(mine0.q||mine0.b)&&!(PSEUDO&&(PQ||BUR))&&!syncDone){PSEUDO=clean(mine0.n);PQ=mine0.q;BUR=!!mine0.b&&ls.get('aslm-admin')==='1';ls.set('aslm-pseudo',PSEUDO);ls.set('aslm-q',PQ);ls.set('aslm-bureau',BUR?'1':'');if(charteOK())closeWelcome()}
      else if(PSEUDO&&(PQ||BUR)&&state==='on'&&!sn.metadata.fromCache&&(!mine0||mine0.n!==PSEUDO||mine0.q!==PQ||(CH&&mine0.ch!==CH))&&!syncDone){syncDone=true;const hj=mine0?null:homonyme(PSEUDO,PQ);PRES[UID]={...(mine0||(hj?{r:{...PALL[hj].r},c:{...PALL[hj].c}}:{r:{},c:{}})),n:PSEUDO,q:PQ,ch:CH,chd:CHD};push()}
      fillPres()},()=>{clearTimeout(tm);state='err';note(MSG.err);fillPres()});
    FS.collection('config').doc('scores').onSnapshot(d=>{const x=d.exists?d.data():{},o={};for(const[k,v]of Object.entries(x))if(v&&typeof v==='object'&&typeof v.r==='string')o[k]={r:v.r,s:typeof v.s==='string'?v.s:'',par:typeof v.par==='string'?clean(v.par):''};SC=o;renderAgenda();renderRes()},()=>{});
    FS.collection('config').doc('annonce').onSnapshot(d=>{ANN=d.exists?d.data():null;renderAnnonce();if(ADMIN&&!$('#v-responsable').hidden&&document.activeElement!==$('#anTxt'))renderAdmin()},()=>{});
    FS.collection('config').doc('push').onSnapshot(d=>{ENVOI=d.exists?d.data():null;suiviPush()},()=>{});
    FS.collection('config').doc('creneaux').onSnapshot(d=>{const x=d.exists?d.data():{};EXTRA={ajouts:Array.isArray(x.ajouts)?x.ajouts:[],suppr:Array.isArray(x.suppr)?x.suppr.filter(s=>typeof s==='string'):[]};buildT();renderAgenda();if(ADMIN)renderAdmin()},()=>{});
    if(ls.get('aslm-super')==='1'){try{const a=await FS.collection('supers').doc(UID).get();SUPER=a.exists}catch(_){SUPER=false}setPres();if(!SUPER)ls.set('aslm-super','');else{ADMIN=true;renderAgenda();renderAdmin()}}
    if(!SUPER&&ls.get('aslm-admin')==='1'){try{const a=await FS.collection('admins').doc(UID).get();ADMIN=a.exists}catch(_){ADMIN=false}if(!ADMIN)ls.set('aslm-admin','');renderAgenda();renderAdmin()}
    if(PUSH)registerPush(false).catch(()=>{});
  }catch(_){state='err';note(MSG.err);fillPres()}
})();

// ---------- Installation sur l'écran d'accueil ----------
{
  const vu=ls.get('aslm-inst')==='non';let ev=null;
  const show=t=>{if(standalone||vu)return;$('#instTxt').textContent=t;$('#inst').hidden=false};
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();ev=e;$('#instBtn').hidden=false;show('Installez l’appli sur votre téléphone, avec le logo ASLM.')});
  if(ios)show('Pour l’avoir sur votre iPhone : touchez Partager, puis « Sur l’écran d’accueil ».');
  $('#instBtn').addEventListener('click',async()=>{if(!ev)return;ev.prompt();try{await ev.userChoice}catch(_){}ev=null;$('#inst').hidden=true});
  $('#instX').addEventListener('click',()=>{$('#inst').hidden=true;ls.set('aslm-inst','non')});
}
$('#chips').addEventListener('click',e=>{const b=e.target.closest('.chip');if(!b)return;team=+b.dataset.t;ls.set('aslm-team',team);render();if(location.hash==='#responsable')location.hash='#agenda';
  if(PUSH&&UID&&FS)FS.collection('tokens').doc(UID).update({e:team}).catch(()=>{})});
$('#refresh').addEventListener('click',async()=>{$('#refresh').classList.add('spin');try{const r=await navigator.serviceWorker?.getRegistration();await r?.update()}catch(_){}location.reload()});
document.querySelector('.admin-l').addEventListener('click',e=>{if(location.hash==='#responsable'){e.preventDefault();location.hash='#agenda'}});
$('#pastBtn').addEventListener('click',()=>{const p=$('#pastList'),o=p.hidden;p.hidden=!o;$('#pastBtn').setAttribute('aria-expanded',o);$('#pastBtn').textContent=o?'Masquer les jours passés':'Afficher les jours passés'});
document.addEventListener('input',e=>{const f=e.target.closest('[data-scf]');if(f)noteSets(f);
  const t=e.target.closest('.tch [data-apt]');if(t)APT[t.closest('.tch').dataset.tch]=t.value});
document.addEventListener('click',async e=>{
  const o=e.target.closest('[data-sc]');
  if(o){SCOPEN.add(o.dataset.sc);renderAgenda();renderRes();return}
  const f=e.target.closest('[data-scf]');if(!f||!ADMIN)return;const id=f.dataset.scf;
  if(e.target.closest('[data-addset]')){const box=f.querySelector('.sets2');box.insertAdjacentHTML('beforeend',setRow());noteSets(f);box.lastElementChild.querySelector('input').focus();return}
  if(e.target.closest('[data-rmset]')){e.target.closest('.srow').remove();if(!f.querySelector('.srow'))f.querySelector('.sets2').insertAdjacentHTML('beforeend',setRow());noteSets(f);return}
  if(e.target.closest('[data-sccancel]')){SCOPEN.delete(id);delete SCB[id];renderAgenda();renderRes();return}
  const F=firebase.firestore.FieldValue;
  try{
    if(e.target.closest('[data-scdel]')){if(!confirm('Effacer le score saisi par le club pour ce match ?'))return;
      await FS.collection('config').doc('scores').set({[id]:F.delete()},{merge:true});SCOPEN.delete(id);delete SCB[id];renderAgenda();renderRes();return}
    if(e.target.closest('[data-scsave]')){
      const L=lireSets(f),r=L.r,sets=L.sets.map(([u,v])=>u+'-'+v).join(', ');
      if(L.bad){alert('Un set est incomplet ou à égalité : vérifiez les scores.');return}
      if(!okScore(r)){alert(`Le match n’est pas terminé (${r} en sets) : il faut 3 sets gagnants pour une équipe.`);return}
      await FS.collection('config').doc('scores').set({[id]:{r,s:sets,par:clean(myRec().n||PSEUDO),t:F.serverTimestamp()}},{merge:true});
      SCOPEN.delete(id);delete SCB[id];renderAgenda();renderRes();toast('Score du club enregistré.')}
  }catch(er){note(er&&er.code==='permission-denied'?'Seuls les admins peuvent saisir un score.':'Score non enregistré, vérifiez votre connexion.')}
});
$('#editGo').addEventListener('click',()=>{EDIT=true;location.hash='#agenda';renderAgenda()});
$('#editEnd').addEventListener('click',()=>{EDIT=false;renderAgenda()});
// On n'ouvre jamais l'appli directement sur l'espace admin
if(location.hash==='#responsable')history.replaceState(null,'','#agenda');
window.addEventListener('hashchange',route);
render();route();

// ---------- Actualisation automatique ----------
// Présences, annonces et scores arrivent déjà en direct (Firebase). Ici : résultats FFVB, créneaux, nouvelle version, changement de jour.
// Vérification au retour dans l'appli et toutes les 10 minutes ; on ne recharge jamais pendant que la personne s'en sert.
const AUTO={vu:Date.now(),geste:0,retour:0,pret:''};
const ss={get:k=>{try{return sessionStorage.getItem(k)}catch(_){return null}},set:(k,v)=>{try{sessionStorage.setItem(k,v);return true}catch(_){return false}}};
const occupe=()=>(LIVE&&LIVE.actif())||!$('#welcome').hidden||!$('#v-responsable').hidden||EDIT||SCOPEN.size||PEND.size||!$('#liForm').hidden||licSel.size||($('#toast')||{}).className==='on'||/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement||{}).tagName);
async function chercheMaj(){
  AUTO.vu=Date.now();
  try{
    const[h,d,c]=await Promise.all(['index.html','data.json','creneaux.json'].map(f=>fetch(f,{cache:'no-cache'}).then(r=>{if(!r.ok)throw 0;return r.text()})));
    const v=+(/app\.js\?v=(\d+)/.exec(h)||[])[1]||0,d2=JSON.parse(d),c2=JSON.parse(c);
    const neuf=v>VER||iso(new Date())!==TODAY||JSON.stringify(c2)!==JSON.stringify(C)||(String(d2.verifie||'')>=String(D.verifie||'')&&JSON.stringify(d2)!==JSON.stringify(D));
    let n=0;for(const x of v+iso(new Date())+d+c)n=(n*31+x.charCodeAt(0))|0;
    AUTO.pret=neuf?String(n):'';
  }catch(_){} // pas de réseau : on réessaiera
}
async function appliqueMaj(){
  const fait=(ss.get('aslm-auto')||'').split(',');
  if(!AUTO.pret||fait.includes(AUTO.pret)||document.hidden||occupe())return; // une seule fois par nouveauté : jamais de boucle
  if(AUTO.geste>AUTO.retour&&Date.now()-AUTO.geste<3e4)return;
  // Une réponse est en train de partir : on attend qu'elle soit enregistrée
  if(!await Promise.race([writing.then(()=>true),new Promise(r=>setTimeout(r,3e3,false))])||occupe())return;
  if(!ss.set('aslm-auto',[...fait.slice(-9),AUTO.pret].join(',')))return;
  ss.set('aslm-y',String(scrollY));location.reload();
}
for(const t of['pointerdown','keydown','touchmove','wheel'])addEventListener(t,()=>{AUTO.geste=Date.now()},{passive:true});
document.addEventListener('visibilitychange',async()=>{if(document.hidden)return;AUTO.retour=Date.now();if(Date.now()-AUTO.vu>6e4)await chercheMaj();appliqueMaj()});
setInterval(async()=>{if(document.hidden)return;if(Date.now()-AUTO.vu>=6e5)await chercheMaj();appliqueMaj()},3e4);
// Numéro de version en bas de page, lu sur l'appli elle-même : il suit tout seul chaque mise à jour
{const m=/[?&]v=(\d+)/.exec((document.querySelector('script[src*="app.js?v="]')||{}).src||'');document.querySelectorAll('.ver').forEach(e=>e.textContent=m?' · version '+m[1]:'')}
// Après une actualisation automatique, on revient au même endroit de la page
const y0=+ss.get('aslm-y')||0;if(y0){ss.set('aslm-y','');for(const ms of[0,1500])setTimeout(()=>{if(!AUTO.geste)scrollTo(0,y0)},ms)}
})();
