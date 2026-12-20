/* MyMuseum: account e salvataggio online (Supabase). Tutto è facoltativo: senza rete l'app funziona come prima. */
(function(){
'use strict';
const SB_URL='https://lbengyhgfgtykjycwbck.supabase.co',SB_KEY='sb_publishable_wGjyNCoSlq0UVkK3qEPrMg_RXiXQHpM',BUCKET='museum-images';
const PFX=window.__fakeSb?'data:':SB_URL+'/storage/v1/object/public/'+BUCKET+'/',okUrl=u=>typeof u==='string'&&u.startsWith(PFX),TA=['Int8Array','Uint8Array','Uint8ClampedArray','Int16Array','Uint16Array','Int32Array','Uint32Array','Float32Array','Float64Array'];
let sb=null,user=null,cidMap={},gbMap={},rateMap={},curCloudId=null,curSlug=null,pendSlug=null,pendVis='',muted=false,mode='in',busy=false;
const q=s=>document.querySelector(s),mk=(t,p,x)=>{const e=document.createElement(t);if(p)Object.assign(e,p);if(x)e.append(...[].concat(x));return e};
const siteRoot=()=>location.href.replace(/[#?].*$/,'').replace(/[^/]*$/,'');
const ERR={'Invalid login credentials':'Email o password non corretti.','User already registered':'Esiste già un account con questa email.','Email not confirmed':'Conferma prima la tua email: controlla la posta.','Password should be at least 6 characters':'La password deve avere almeno 6 caratteri.','Unable to validate email address: invalid format':'L’indirizzo email non è valido.'};
const errTxt=e=>{const m=(e&&e.message)||String(e||'');for(const k in ERR)if(m.indexOf(k)===0)return ERR[k];if(/rate limit/i.test(m))return 'Troppi tentativi: riprova tra qualche minuto.';if(/fetch|network/i.test(m))return 'Connessione assente: riprova.';return m};

/* ---------- client ---------- */
function loadSb(){if(loadSb.p)return loadSb.p;return loadSb.p=new Promise(ok=>{if(window.__fakeSb){sb=window.__fakeSb;return ok(sb)}const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js';s.onload=()=>{try{sb=window.supabase.createClient(SB_URL,SB_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}})}catch(e){sb=null}ok(sb)};s.onerror=()=>ok(null);document.head.append(s)})}

/* ---------- codifica dei record (le foto vanno nello spazio online) ---------- */
const ext=t=>({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','image/svg+xml':'svg','audio/mpeg':'mp3','audio/mp4':'m4a','audio/ogg':'ogg','audio/wav':'wav','video/mp4':'mp4','video/webm':'webm','video/quicktime':'mov'}[t]||'bin');
async function shrink(b){if(!/^image\/(jpeg|png|webp)$/.test(b.type)||b.size<900*1024)return b;try{const im=await createImageBitmap(b),k=Math.min(1,1800/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(im,0,0,c.width,c.height);if(im.close)im.close();const o=await new Promise(ok=>c.toBlob(ok,'image/jpeg',.86));return o&&o.size<b.size?o:b}catch(e){return b}}
async function hashOf(b){const d=await crypto.subtle.digest('SHA-1',await b.arrayBuffer());return[...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,'0')).join('')}
async function upBlob(b,prog){if(b.size>45*1024*1024)throw new Error('Un file è troppo grande per il salvataggio online (massimo 45 MB).');b=await shrink(b);const h=await hashOf(b),ck='up:'+h,hit=await get(ck);if(hit){prog();return{__b:hit,t:b.type}}
const path=user.id+'/'+h+'.'+ext(b.type),r=await sb.storage.from(BUCKET).upload(path,b,{contentType:b.type||'application/octet-stream',upsert:true});if(r.error)throw r.error;const url=sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;save(ck,url);prog();return{__b:url,t:b.type}}
async function enc(v,prog){if(v instanceof Blob)return upBlob(v,prog);if(Array.isArray(v)){const o=[];for(const x of v)o.push(await enc(x,prog));return o}
if(ArrayBuffer.isView(v))return{__ta:v.constructor.name,d:Array.from(v)};
if(v&&typeof v==='object'){const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)throw new Error('Dato non salvabile online.');const o={};for(const k of Object.keys(v))if(v[k]!==undefined)o[k]=await enc(v[k],prog);return o}return v}
function countBlobs(v){if(v instanceof Blob)return 1;if(Array.isArray(v))return v.reduce((a,x)=>a+countBlobs(x),0);if(v&&typeof v==='object'&&!ArrayBuffer.isView(v))return Object.keys(v).reduce((a,k)=>a+countBlobs(v[k]),0);return 0}
async function dec(v,cache,prog){if(Array.isArray(v)){const o=[];for(const x of v)o.push(await dec(x,cache,prog));return o}
if(v&&typeof v==='object'){if(v.__b){if(!okUrl(v.__b))throw new Error('Indirizzo foto non valido.');if(!cache[v.__b])cache[v.__b]=fetch(v.__b).then(r=>{if(!r.ok)throw new Error('Foto non disponibile.');return r.blob()}).then(b=>{prog();return v.t&&b.type!==v.t?new Blob([b],{type:v.t}):b});return cache[v.__b]}
if(v.__ta&&TA.includes(v.__ta))return new window[v.__ta](v.d);const o={};for(const k of Object.keys(v))o[k]=await dec(v[k],cache,prog);return o}return v}
const countMk=v=>{let n=0;(function w(x){if(Array.isArray(x))x.forEach(w);else if(x&&typeof x==='object'){if(x.__b)n++;else Object.values(x).forEach(w)}})(v);return n};
const bookOf=rec=>(Object.values((rec&&rec.deco&&rec.deco.props)||{}).find(p=>p&&p.t==='book')||{}).id||'';

/* ---------- sincronizzazione ---------- */
const sched={};
function schedulePush(name,rec){clearTimeout(sched[name]);sched[name]=setTimeout(()=>push(name,rec),900)}
async function push(name,rec,silent){if(!user||!sb)return false;if(busy){setTimeout(()=>push(name,rec,silent),1500);return false}busy=true;
try{const tot=countBlobs(rec)+1;let n=0;const prog=()=>{n++;toast('Salvo online… '+Math.min(n,tot)+'/'+tot)};toast('Salvo online…');
const meta=await mkMeta(rec),data=await enc(rec,prog);let thumb=null;if(meta.thumb){const t=await upBlob(meta.thumb,()=>{});thumb=t.__b}
const vis=pendVis||(await get('vis:'+name))||'',row={title:name,subtitle:meta.sub||'',category:rec.cat||'',age:rec.age||'tutti',author:(acct&&acct.name)||rec.author||'',data,thumb,updated_at:new Date().toISOString()};if(vis)row.visibility=vis;
let id=cidMap[name],done=false;if(id){const r=await sb.from('museums').update(row).eq('id',id).select('id');if(r.error)throw r.error;done=!!(r.data&&r.data.length)}
if(!done){const r=await sb.from('museums').insert(row).select('id').single();if(r.error)throw r.error;id=r.data.id}
cidMap[name]=id;if(meta.gb)gbMap[meta.gb]=id;save('cid:'+name,id);save('cts:'+name,row.updated_at);if(vis){save('vis:'+name,vis);pendVis=''}
if(!silent)toast('Museo salvato anche online ✓');const my=q('#cmy');if(my&&my.open)myList();return true}
catch(e){toast('Salvataggio online non riuscito: '+errTxt(e)+' Il museo è salvo sul dispositivo.');return false}finally{busy=false}}
async function pullOwn(){if(!user||!sb)return;try{const r=await sb.from('museums').select('id,title,visibility,updated_at').eq('owner',user.id);if(r.error)throw r.error;let fresh=0;
for(const m of r.data||[]){cidMap[m.title]=m.id;const ts=await get('cts:'+m.title),loc=await get('m:'+m.title);if(loc&&ts&&ts>=m.updated_at){const b=bookOf(loc);if(b)gbMap[b]=m.id;continue}fresh++}
if(fresh)toast('Scarico i tuoi musei dal tuo account…');
for(const m of r.data||[]){const ts=await get('cts:'+m.title),loc=await get('m:'+m.title);if(loc&&ts&&ts>=m.updated_at)continue;
const d=await sb.from('museums').select('data').eq('id',m.id).single();if(d.error||!d.data)continue;const rec=await dec(d.data.data,{},()=>{});rec.name=m.title;muted=true;try{save('m:'+m.title,rec);delKey('meta:'+m.title);save('cid:'+m.title,m.id);save('cts:'+m.title,m.updated_at);save('vis:'+m.title,m.visibility)}finally{muted=false}const b=bookOf(rec);if(b)gbMap[b]=m.id}
if(fresh)toast('Musei del tuo account scaricati ✓')}catch(e){}}
async function loadCids(){for(const n of await lib()){const id=await get('cid:'+n);if(id)cidMap[n]=id}}

/* ---------- accesso ---------- */
async function setUser(u){const was=user&&user.id;user=u||null;
if(user){const nm=(user.user_metadata&&user.user_metadata.name)||(user.email||'').split('@')[0]||'Utente';acct={name:nm.slice(0,30),cloud:true,email:user.email};save('acct',acct);acUI();updPub();
if(was!==user.id){await loadCids();try{await sb.from('profiles').upsert({id:user.id,name:nm.slice(0,40)})}catch(e){}pullOwn()}}
else{cidMap={};if(acct&&acct.cloud){acct=null;delKey('acct');acUI()}updPub()}
fillAcct()}
function updPub(){const k=q('#svpc'),h=q('#svph');if(!k||!h)return;k.disabled=!user;h.textContent=user?'Il museo compare nella homepage del sito ed è visitabile da chiunque.':'Per renderlo pubblico accedi prima al tuo account («Crea un account»).';if(!user)k.checked=false}
function acctDialog(){if(q('#cxd'))return;const d=mk('dialog',{id:'cxd'});d.innerHTML='<strong id="cxt"></strong><p id="cxp"></p><div id="cxf"><input id="cxe" type="email" autocomplete="email" placeholder="Email" aria-label="Email"><input id="cxn" maxlength="30" autocomplete="nickname" placeholder="Il tuo nome (compare come autore)" aria-label="Il tuo nome"><input id="cxw" type="password" autocomplete="current-password" placeholder="Password (almeno 6 caratteri)" aria-label="Password"></div><p id="cxs" role="alert"></p><div class="row"><button id="cxg"></button><button id="cxm" hidden>I miei musei</button><button id="cxo" hidden>Password dimenticata</button><button id="cxa"></button><button id="cxx">Esci dall’account</button><button id="cxl">Solo un nome su questo dispositivo</button><button id="cxc">Chiudi</button></div>';document.body.append(d);if(!q('#cxcss'))document.head.append(mk('style',{id:'cxcss',textContent:'#cxd input{display:block;width:100%;box-sizing:border-box;font:inherit;font-size:16px;background:transparent;color:inherit;border:1px solid var(--gold);border-radius:6px;padding:9px;margin:8px 0}#cxs{min-height:1.2em;color:#c0392b}#svp{display:flex;gap:10px;align-items:flex-start;margin:10px 0;cursor:pointer;text-align:left}#svp input{width:20px;height:20px;margin:2px 0 0;flex:none;accent-color:var(--gold)}#svp small{display:block;opacity:.75;font-size:.82em;margin-top:2px}#svv{width:100%;font:inherit;margin-top:8px;box-sizing:border-box;background:transparent;color:inherit;border:1px solid var(--gold);border-radius:6px;padding:9px}#cml{margin:8px 0;max-height:50vh;overflow:auto}#cml .hrow{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}'}));
q('#cxa').onclick=()=>{mode=mode==='in'?'up':'in';fillAcct()};q('#cxc').onclick=()=>d.close();q('#cxl').onclick=()=>{d.close();q('#acn').value=(acct&&acct.name)||'';q('#ace').textContent='';q('#acx').hidden=!acct;q('#ac').showModal()};
q('#cxm').onclick=()=>{d.close();openMy()};q('#cxx').onclick=async()=>{try{await sb.auth.signOut()}catch(e){}await setUser(null);d.close();toast('Sei uscito dall’account.')};
q('#cxo').onclick=async()=>{const em=q('#cxe').value.trim(),s=q('#cxs');if(!em){s.textContent='Scrivi la tua email e riprova.';return}const r=await sb.auth.resetPasswordForEmail(em,{redirectTo:siteRoot()});s.textContent=r.error?errTxt(r.error):'Ti ho inviato un’email per scegliere una nuova password.'};
q('#cxg').onclick=async()=>{const s=q('#cxs'),em=q('#cxe').value.trim(),pw=q('#cxw').value,nm=q('#cxn').value.trim();s.textContent='';
if(mode==='new'){if(pw.length<6){s.textContent='La password deve avere almeno 6 caratteri.';return}const r=await sb.auth.updateUser({password:pw});if(r.error){s.textContent=errTxt(r.error);return}mode='in';toast('Password aggiornata ✓');fillAcct();return}
if(!em||!pw){s.textContent='Scrivi email e password.';return}if(mode==='up'&&!nm){s.textContent='Scrivi il tuo nome.';return}
q('#cxg').disabled=true;try{if(mode==='up'){const r=await sb.auth.signUp({email:em,password:pw,options:{data:{name:nm},emailRedirectTo:siteRoot()}});if(r.error){s.textContent=errTxt(r.error);return}
if(r.data&&r.data.session){mode='in';await setUser(r.data.session.user);d.close();toast('Account creato ✓')}else{s.textContent='Ti ho inviato un’email: apri il link per confermare, poi accedi qui.';mode='in'}}
else{const r=await sb.auth.signInWithPassword({email:em,password:pw});if(r.error){s.textContent=errTxt(r.error);return}mode='in';await setUser(r.data.user);d.close();toast('Bentornato ✓')}}catch(e){s.textContent=errTxt(e)}finally{q('#cxg').disabled=false}}}
function fillAcct(){const d=q('#cxd');if(!d)return;const li=!!user;q('#cxf').hidden=li;q('#cxm').hidden=!li;q('#cxx').hidden=!li;q('#cxl').hidden=li;q('#cxo').hidden=li||mode!=='in';q('#cxg').hidden=li&&mode!=='new';q('#cxa').hidden=li||mode==='new';
q('#cxn').hidden=mode!=='up'||li;q('#cxe').hidden=mode==='new';if(mode==='new'){q('#cxf').hidden=false}
q('#cxw').autocomplete=mode==='in'?'current-password':'new-password';
if(li){q('#cxt').textContent='Il tuo account';q('#cxp').textContent='Sei dentro come '+acct.name+' ('+(user.email||'')+'). I musei che salvi restano anche online, così li ritrovi su ogni dispositivo.'}
else if(mode==='new'){q('#cxt').textContent='Nuova password';q('#cxp').textContent='Scegli la nuova password.';q('#cxg').textContent='Salva password'}
else if(mode==='up'){q('#cxt').textContent='Crea un account';q('#cxp').textContent='Con un account salvi i musei online, li modifichi da qualsiasi dispositivo e scegli quali rendere pubblici.';q('#cxg').textContent='Crea account';q('#cxa').textContent='Ho già un account'}
else{q('#cxt').textContent='Accedi';q('#cxp').textContent='Entra per ritrovare i tuoi musei su questo dispositivo.';q('#cxg').textContent='Accedi';q('#cxa').textContent='Crea un account'}}
async function openAcct(){if(!sb)await loadSb();if(!sb){toast('Gli account richiedono la connessione a internet.');return}acctDialog();fillAcct();q('#cxs').textContent='';q('#cxd').showModal()}

/* ---------- I miei musei ---------- */
function myDialog(){if(q('#cmy'))return;const d=mk('dialog',{id:'cmy'});d.innerHTML='<strong>I miei musei</strong><p id="cmp">Qui gestisci i musei del tuo account.</p><div id="cml"></div><div class="row"><button id="cmx">Chiudi</button></div>';document.body.append(d);q('#cmx').onclick=()=>d.close()}
async function openMy(){myDialog();q('#cmy').showModal();await myList()}
async function myList(){const box=q('#cml');if(!box)return;box.innerHTML='';if(!user)return;const r=await sb.from('museums').select('id,title,visibility,updated_at').eq('owner',user.id).order('updated_at',{ascending:false});if(r.error){box.append(mk('p',{textContent:errTxt(r.error)}));return}
const inCloud=new Set((r.data||[]).map(m=>m.title));
for(const m of r.data||[]){const row=mk('div',{className:'hrow'});const t=mk('button',{textContent:m.title+' · '+(m.visibility==='public'?'pubblico':'privato')});t.setAttribute('aria-label','Modifica '+m.title);
t.onclick=async()=>{const rec=await get('m:'+m.title);if(!rec){toast('Il museo si sta ancora scaricando: riprova tra poco.');return}q('#cmy').close();applyRec(rec);enter(true)};
const v=mk('button',{textContent:m.visibility==='public'?'Rendi privato':'Rendi pubblico'});v.onclick=async()=>{const nv=m.visibility==='public'?'private':'public';const u=await sb.from('museums').update({visibility:nv}).eq('id',m.id);if(u.error){toast(errTxt(u.error));return}save('vis:'+m.title,nv);toast(nv==='public'?'Il museo ora è pubblico.':'Il museo ora è privato.');myList()};
let arm;const x=mk('button',{textContent:'Elimina'});x.onclick=async()=>{if(!arm){arm=1;x.textContent='Sicuro?';setTimeout(()=>{arm=0;x.textContent='Elimina'},3000);return}const u=await sb.from('museums').delete().eq('id',m.id);if(u.error){toast(errTxt(u.error));return}delete cidMap[m.title];delKey('cid:'+m.title);delKey('cts:'+m.title);toast('Museo eliminato dal tuo account (resta una copia su questo dispositivo).');myList()};
row.append(t,v,x);box.append(row)}
const loc=(await lib()).filter(n=>!inCloud.has(n));if(loc.length){box.append(mk('p',{textContent:'Solo su questo dispositivo:'}));for(const n of loc){const row=mk('div',{className:'hrow'});const b=mk('button',{textContent:'Carica online: '+n});b.onclick=async()=>{b.disabled=true;const rec=await get('m:'+n);if(rec)await push(n,rec);myList()};row.append(b);box.append(row)}}
if(!(r.data||[]).length&&!loc.length)box.append(mk('p',{textContent:'Non hai ancora musei. Creane uno e salvalo: comparirà qui.'}))}

/* ---------- musei pubblici nel carosello ---------- */
const NAME2SLUG={'Renoir · la gioia di dipingere':'renoir','Tiziano · il colore di Venezia':'tiziano','Tiziano Vecellio':'tizvec','Amedeo Modigliani':'modigliani','11 settembre 2001':'s11','Patagonia':'patagonia','Beato Angelico · la luce che prega':'angelico'};
async function fetchRates(){if(!sb)return;try{let ok=false;try{const r=await fetch(SB_URL+'/rest/v1/rpc/museum_stats',{method:'POST',headers:{apikey:SB_KEY,'Content-Type':'application/json'},body:'{}'});if(r.ok){const rows=await r.json();const m={};for(const e of rows||[])if(e.votes>0)m[e.key]={avg:+e.avg,n:+e.votes};rateMap=m;ok=true}}catch(e){}
if(ok)return;const r=await sb.from('guestbook').select('museum_id,slug,stars').not('stars','is',null).limit(10000);if(r.error)return;const a={};for(const e of r.data||[]){const k=e.slug||e.museum_id;(a[k]=a[k]||[]).push(e.stars)}rateMap={};for(const k in a)rateMap[k]={avg:a[k].reduce((x,y)=>x+y,0)/a[k].length,n:a[k].length}}catch(e){}}
/* visitatori: un conteggio per browser e per museo */
function vid(){let v='';try{v=localStorage.getItem('mm_vid')||'';if(!v){v=(crypto.randomUUID?crypto.randomUUID():String(Math.random()).slice(2)+Date.now());localStorage.setItem('mm_vid',v)}}catch(e){v='anon'+Date.now()}return v}
async function track(key){if(!key)return;try{if(localStorage.getItem('mm_seen_'+key))return}catch(e){}
try{const r=await fetch(SB_URL+'/rest/v1/visits?on_conflict=key,visitor',{method:'POST',headers:{apikey:SB_KEY,'Content-Type':'application/json',Prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify({key,visitor:vid()})});if(r.ok){try{localStorage.setItem('mm_seen_'+key,'1')}catch(e){}}}catch(e){}}
async function openCloud(id,title){if(!sb)await loadSb();if(!sb){toast('Serve la connessione a internet.');return}loadShow('Scarico il museo…');try{const d=await sb.from('museums').select('data,title,age').eq('id',id).single();if(d.error||!d.data)throw d.error||new Error('Museo non trovato.');if(d.data.age&&d.data.age!=='tutti'){loadHide();if(!(await ageGate(d.data.age)))return;loadShow('Scarico il museo…')}let n=0,tot=countMk(d.data.data)||1;const rec=await dec(d.data.data,{},()=>{n++;if(window.loadProg)loadProg(Math.min(.95,n/tot),'Scarico le opere… '+n+'/'+tot)});rec.name=d.data.title;rec.cloudId=id;track(id);applyRec(rec);enter(false)}catch(e){toast('Non riesco a scaricare il museo: '+errTxt(e))}finally{loadHide()}}
async function addCloudItems(){if(!sb)return;try{const r=await sb.from('museums').select('id,title,subtitle,category,age,author,thumb,owner').eq('visibility','public').order('updated_at',{ascending:false}).limit(100);if(r.error)return;
const mine=new Set(Object.values(cidMap)),have=new Set(visItems.map(i=>i.t+'|'+(i.a||'')));let add=0;
for(const m of r.data||[]){if(mine.has(m.id)||(user&&m.owner===user.id))continue;const it={t:m.title,s:m.subtitle||'',c:m.category||'PERSONALE',age:m.age||'tutti',a:m.author||'',gb:'cloud:'+m.id,img:okUrl(m.thumb)?m.thumb:null,r:rateMap[m.id]||{avg:0,n:0}};const f=()=>openCloud(m.id,m.title);it.fn=it.age!=='tutti'?()=>ageGate(it.age).then(ok=>{if(ok)return f()}):f;visItems.push(it);add++}
if(add)renderVis()}catch(e){}}

/* ---------- guestbook condiviso ---------- */
async function cloudGb(t){const r=await sb.from('guestbook').select('name,message,stars,created_at').eq(t.col,t.val).order('created_at',{ascending:true}).limit(300);if(r.error)throw r.error;return(r.data||[]).map(e=>({n:e.name,m:e.message||'',t:Date.parse(e.created_at)||Date.now(),...(e.stars?{r:e.stars}:{})}))}

/* ---------- aggancio all'app ---------- */
function hook(){
const _save=window.save;window.save=function(k,v){const r=_save.apply(this,arguments);if(!muted&&user&&typeof k==='string'&&k.startsWith('m:')&&v&&v.map)schedulePush(k.slice(2),v);return r};
window.onDelKey=k=>{if(muted||!user||typeof k!=='string'||!k.startsWith('m:'))return;const n=k.slice(2),id=cidMap[n];if(!id)return;sb.from('museums').delete().eq('id',id).then(()=>{delete cidMap[n];delKey('cid:'+n);delKey('cts:'+n)})};
const _ap=window.applyRec;window.applyRec=function(r){pendSlug=null;curSlug=null;curCloudId=r&&(r.cloudId||cidMap[r.name])||null;return _ap.apply(this,arguments)};
const _en=window.enter;window.enter=function(edit){if(pendSlug){curSlug=pendSlug;curCloudId=null;pendSlug=null}else if(!curCloudId||edit)curSlug=null;return _en.apply(this,arguments)};
for(const[fn,key]of[['openRenoir','renoir'],['openTiziano','tiziano'],['openTV','tizvec'],['openMD','modigliani'],['openS11','s11'],['openPatagonia','patagonia'],['openAngelico','angelico']]){const o=window[fn];if(typeof o!=='function')continue;window[fn]=function(edit){if(!edit){curCloudId=null;pendSlug=key;setTimeout(()=>{if(pendSlug===key)pendSlug=null},90000);track(key)}return o.apply(this,arguments)}}
const _vis=window.visitUI;window.visitUI=async function(){await fetchRates();await _vis.apply(this,arguments);await addCloudItems()};
const _rt=window.ratingOf;window.ratingOf=async function(id){const c=id&&(NAME2SLUG[id]||gbMap[id]);if(c&&rateMap[c])return rateMap[c];return _rt.apply(this,arguments)};
const gbT=()=>curCloudId?{col:'museum_id',val:curCloudId}:curSlug?{col:'slug',val:curSlug}:null;
const _gr=window.gbRender;window.gbRender=async function(){const T=gbT();if(T&&sb){try{const a=await cloudGb(T);muted=true;try{_save('gb:'+gbId(),a)}finally{muted=false}}catch(e){}}return _gr.apply(this,arguments)};
const _ok=q('#gbok').onclick;q('#gbok').onclick=async function(){const T=gbT();if(!(T&&sb))return _ok.apply(this,arguments);const n=q('#gbn').value.trim().slice(0,40),m=q('#gbm').value.trim().slice(0,400),e=q('#gbe');if(!m&&!gbV){e.textContent='Scrivi un messaggio o scegli un voto.';return}
const r=await sb.from('guestbook').insert({[T.col]:T.val,name:n||'Anonimo',message:m,stars:gbV||null});if(r.error){if(T.col==='slug')return _ok.apply(this,arguments);e.textContent='Non riesco a firmare: '+errTxt(r.error);return}if(n)_save('gbname',n);q('#gbm').value='';gbV=0;gbStars();e.textContent='';await gbRender()};
const _cl=q('#gbc').onclick;q('#gbc').onclick=async function(){const T=gbT();if(!(T&&sb))return _cl.apply(this,arguments);const b=q('#gbc');if(!window.__gbA){window.__gbA=1;b.textContent='Sicuro?';setTimeout(()=>{window.__gbA=0;b.textContent='Svuota il libro'},3000);return}window.__gbA=0;b.textContent='Svuota il libro';await sb.from('guestbook').delete().eq(T.col,T.val);gbRender()};
q('#hac').onclick=openAcct;
/* visibilità nel dialogo "Salva il museo" */
const sva=q('#sva');if(sva&&!q('#svp')){const l=mk('label',{id:'svp'});l.innerHTML='<input type="checkbox" id="svpc"><span><b>Rendi pubblico</b><small id="svph"></small></span>';sva.after(l);q('#svpc').onchange=()=>{pendVis=q('#svpc').checked?'public':'private'};
const bs=q('#bsave');if(bs)bs.addEventListener('click',async()=>{pendVis='';const nm=(q('#svn')&&q('#svn').value||'').trim();const v=nm?await get('vis:'+nm):'';q('#svpc').checked=v==='public';updPub()})}
const sv=q('#sv p');if(sv)sv.textContent='Il museo viene salvato su questo dispositivo, con tutte le opere. Se hai effettuato l’accesso, resta anche nel tuo account.'}
async function start(){let t=0;while(!db){if(++t>100)return;await new Promise(r=>setTimeout(r,100))}
hook();await loadSb();if(!sb)return;
sb.auth.onAuthStateChange((ev,s)=>{if(ev==='PASSWORD_RECOVERY'){mode='new';acctDialog();fillAcct();q('#cxs').textContent='';q('#cxd').showModal();return}if(ev==='SIGNED_OUT'&&user)setUser(null)});
try{const r=await sb.auth.getSession();if(r.data&&r.data.session)await setUser(r.data.session.user)}catch(e){}}
let readyP=Promise.resolve();window.MMcloud={push,pullOwn,openAcct,openCloud,openMine:()=>user?openMy():openAcct(),get ready(){return readyP},state:()=>({user:user&&user.id,cidMap,gbMap,curSlug,pendSlug,curCloudId})};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{readyP=start()});else readyP=start();
})();
