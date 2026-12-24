/* MyMuseum: account e salvataggio online (Supabase). Tutto è facoltativo: senza rete l'app funziona come prima. */
(function(){
'use strict';
const SB_URL='https://lbengyhgfgtykjycwbck.supabase.co',SB_KEY='sb_publishable_wGjyNCoSlq0UVkK3qEPrMg_RXiXQHpM',BUCKET='museum-images';
const PFX=window.__fakeSb?'data:':SB_URL+'/storage/v1/object/public/'+BUCKET+'/',okUrl=u=>typeof u==='string'&&u.startsWith(PFX),TA=['Int8Array','Uint8Array','Uint8ClampedArray','Int16Array','Uint16Array','Int32Array','Uint32Array','Float32Array','Float64Array'];
let sb=null,user=null,cidMap={},gbMap={},rateMap={},slugMap={},lastErr='',curCloudId=null,curSlug=null,pendSlug=null,pendPw='',muted=false,mode='in',busy=false;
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
const path='pub/'+h+'.'+ext(b.type),r=await sb.storage.from(BUCKET).upload(path,b,{contentType:b.type||'application/octet-stream',upsert:false});if(r.error&&!/exist|duplicate|409/i.test((r.error.message||'')+(r.error.statusCode||'')+(r.error.error||'')))throw r.error;const url=sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;save(ck,url);prog();return{__b:url,t:b.type}}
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
const rnd=()=>{try{return[...crypto.getRandomValues(new Uint8Array(18))].map(x=>x.toString(16).padStart(2,'0')).join('')}catch(e){return String(Math.random()).slice(2)+String(Date.now())}};
async function push(name,rec,silent){if(!sb)return false;if(busy){setTimeout(()=>push(name,rec,silent),1500);return false}busy=true;
try{const tot=countBlobs(rec)+1;let n=0;const prog=()=>{n++;toast('Salvo sul server… '+Math.min(n,tot)+'/'+tot)};toast('Salvo sul server…');
const meta=await mkMeta(rec),data=await enc(rec,prog);let thumb=null;if(meta.thumb){const t=await upBlob(meta.thumb,()=>{});thumb=t.__b}
let id=cidMap[name]||null,sec=await get('sec:'+name)||'',np=pendPw||null;if(!sec){sec=np||rnd()}
const args=()=>({p_id:id,p_secret:sec,p_new_secret:np,p_title:name,p_subtitle:meta.sub||'',p_category:rec.cat||'',p_age:rec.age||'tutti',p_author:(acct&&acct.name)||rec.author||'',p_data:data,p_thumb:thumb,p_lang:(window.MMI18N&&MMI18N.valid(rec.lang))?rec.lang:'it'});
let r=await sb.rpc('museum_save',args());
if(r.error&&/p_lang|schema cache|could not find the function/i.test(r.error.message||'')){const a0=args();delete a0.p_lang;r=await sb.rpc('museum_save',a0)}
if(r.error&&id&&/non puoi modificare|password errata/i.test(r.error.message||'')&&!np){throw new Error('Questo museo ha una password che non è su questo dispositivo: usa «I miei musei» per modificarlo con la password.')}
if(r.error)throw r.error;id=r.data;
cidMap[name]=id;if(meta.gb)gbMap[meta.gb]=id;save('cid:'+name,id);save('cts:'+name,new Date().toISOString());save('sec:'+name,np||sec);if(np){save('prot:'+name,'1');pendPw=''}
try{const x=await sb.from('museums').select('slug').eq('id',id).single();if(x.data&&x.data.slug)slugMap[id]=x.data.slug}catch(e){}
if(typeof curName!=='undefined'&&curName===name){curCloudId=id;if(slugMap[id]&&window.self!==window.top)try{parent.postMessage({mm:'nav',slug:slugMap[id]},'*')}catch(e){}}
if(!silent)toast('Museo salvato sul server ✓ Ora è visibile a tutti.');const my=q('#cmy');if(my&&my.open)myList();return true}
catch(e){lastErr=errTxt(e);toast('Salvataggio sul server non riuscito: '+lastErr+' Il museo è salvo sul dispositivo.');return false}finally{busy=false}}
async function pullOwn(){if(!user||!sb)return;try{const r=await sb.from('museums').select('id,title,visibility,updated_at').eq('owner',user.id);if(r.error)throw r.error;let fresh=0;
for(const m of r.data||[]){cidMap[m.title]=m.id;const ts=await get('cts:'+m.title),loc=await get('m:'+m.title);if(loc&&ts&&ts>=m.updated_at){const b=bookOf(loc);if(b)gbMap[b]=m.id;continue}fresh++}
if(fresh)toast('Scarico i tuoi musei dal tuo account…');
for(const m of r.data||[]){const ts=await get('cts:'+m.title),loc=await get('m:'+m.title);if(loc&&ts&&ts>=m.updated_at)continue;
const g0=await sb.rpc('museum_get',{p_id:m.id,p_secret:(await get('sec:'+m.title))||null});if(g0.error||!g0.data)continue;const d={data:g0.data};const rec=await dec(d.data.data,{},()=>{});rec.name=m.title;muted=true;try{save('m:'+m.title,rec);delKey('meta:'+m.title);save('cid:'+m.title,m.id);save('cts:'+m.title,m.updated_at);save('vis:'+m.title,m.visibility)}finally{muted=false}const b=bookOf(rec);if(b)gbMap[b]=m.id}
if(fresh)toast('Musei del tuo account scaricati ✓')}catch(e){}}
async function loadCids(){for(const n of await lib()){const id=await get('cid:'+n);if(id)cidMap[n]=id}}

/* ---------- accesso ---------- */
async function setUser(u){const was=user&&user.id;user=u||null;
if(user){const nm=(user.user_metadata&&user.user_metadata.name)||(user.email||'').split('@')[0]||'Utente';acct={name:nm.slice(0,30),cloud:true,email:user.email};save('acct',acct);acUI();
if(was!==user.id){await loadCids();try{await sb.from('profiles').upsert({id:user.id,name:nm.slice(0,40)})}catch(e){}pullOwn()}}
else{cidMap={};if(acct&&acct.cloud){acct=null;delKey('acct');acUI()}}
fillAcct()}
function acctDialog(){if(q('#cxd'))return;const d=mk('dialog',{id:'cxd'});d.innerHTML='<strong id="cxt"></strong><p id="cxp"></p><div id="cxf"><input id="cxe" type="email" autocomplete="email" placeholder="Email" aria-label="Email"><input id="cxn" maxlength="30" autocomplete="nickname" placeholder="Il tuo nome (compare come autore)" aria-label="Il tuo nome"><input id="cxw" type="password" autocomplete="current-password" placeholder="Password (almeno 6 caratteri)" aria-label="Password"></div><p id="cxs" role="alert"></p><div class="row"><button id="cxg"></button><button id="cxm" hidden>I miei musei</button><button id="cxo" hidden>Password dimenticata</button><button id="cxa"></button><button id="cxx">Esci dall’account</button><button id="cxl">Solo un nome su questo dispositivo</button><button id="cxc">Chiudi</button></div>';document.body.append(d);if(!q('#cxcss'))document.head.append(mk('style',{id:'cxcss',textContent:'#cxd input{display:block;width:100%;box-sizing:border-box;font:inherit;font-size:16px;background:transparent;color:inherit;border:1px solid var(--gold);border-radius:6px;padding:9px;margin:8px 0}#cxs{min-height:1.2em;color:#c0392b}#svp[hidden]{display:none}#svp{display:block;margin:10px 0;text-align:left}#svp small{display:block;opacity:.75;font-size:.82em;margin:2px 0 6px}#svp input,#mpw{display:block;width:100%;box-sizing:border-box;font:inherit;font-size:16px;background:transparent;color:inherit;border:1px solid var(--gold);border-radius:6px;padding:9px}#svv{width:100%;font:inherit;margin-top:8px;box-sizing:border-box;background:transparent;color:inherit;border:1px solid var(--gold);border-radius:6px;padding:9px}#cml{margin:8px 0;max-height:50vh;overflow:auto}#cml .hrow{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}'}));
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
function myDialog(){if(q('#cmy'))return;const d=mk('dialog',{id:'cmy'});d.innerHTML='<strong>I miei musei</strong><p id="cmp"></p><div id="cml"></div><div class="row"><button id="cmx">Chiudi</button></div>';document.body.append(d);q('#cmx').onclick=()=>d.close()}
async function openMy(){myDialog();q('#cmy').showModal();await myList()}
async function myList(){const box=q('#cml');if(!box)return;box.innerHTML='';
const loc=await lib();const cp=q('#cmp');if(cp)cp.textContent='Ogni museo salvato è anche sul server, visibile a tutti. La password (facoltativa) serve per modificarlo da un altro dispositivo.';
if(loc.length){box.append(mk('p',{textContent:'Su questo dispositivo:'}));for(const n of loc){const row=mk('div',{className:'hrow'});const on=!!cidMap[n],pr=await get('prot:'+n);
const t=mk('button',{textContent:n+' · '+(on?(pr?'online, con password':'online'):'solo qui')});t.onclick=async()=>{const rec=await get('m:'+n);if(!rec){toast('Museo non trovato.');return}q('#cmy').close();applyRec(rec);enter(true)};row.append(t);
if(!on){const b=mk('button',{textContent:'Metti online'});b.onclick=async()=>{b.disabled=true;const rec=await get('m:'+n);if(rec)await push(n,rec);myList()};row.append(b)}
box.append(row)}}
let r={data:[]};try{r=await sb.from('museums').select('id,title,author,protected,updated_at').order('updated_at',{ascending:false}).limit(100)}catch(e){}
const mine=new Set(Object.values(cidMap)),others=(r.data||[]).filter(m=>!mine.has(m.id)&&m.protected);
if(others.length){box.append(mk('p',{textContent:'Modifica un museo protetto con la sua password:'}));
for(const m of others){const row=mk('div',{className:'hrow'});const b=mk('button',{textContent:m.title+(m.author?' · '+m.author:'')+' · modifica…'});
b.onclick=()=>{if(row.querySelector('input'))return;const i=mk('input',{type:'password',id:'mpw',placeholder:'Password del museo',autocomplete:'off'}),g=mk('button',{textContent:'Apri per modificare'}),e=mk('small',{textContent:''});
g.onclick=async()=>{const pw=i.value.trim();if(!pw)return;g.disabled=true;e.textContent='';try{const ck=await sb.rpc('museum_check',{p_id:m.id,p_secret:pw});if(ck.error)throw ck.error;if(!ck.data){e.textContent='Password errata.';return}
const gg=await sb.rpc('museum_get',{p_id:m.id,p_secret:pw});if(gg.error)throw gg.error;const d={data:gg.data};const rec=await dec(d.data.data,{},()=>{});rec.name=d.data.title;muted=true;try{save('m:'+d.data.title,rec);delKey('meta:'+d.data.title);save('cid:'+d.data.title,m.id);save('cts:'+d.data.title,m.updated_at);save('sec:'+d.data.title,pw);save('prot:'+d.data.title,'1')}finally{muted=false}cidMap[d.data.title]=m.id;q('#cmy').close();applyRec(rec);enter(true)}catch(x){e.textContent=errTxt(x)}finally{g.disabled=false}};
row.append(i,g,e);i.focus()};row.append(b);box.append(row)}}
if(!loc.length&&!others.length)box.append(mk('p',{textContent:'Non hai ancora musei. Creane uno e salvalo: sarà subito online.'}))}

/* ---------- musei pubblici nel carosello ---------- */
const NAME2SLUG={'Renoir · la gioia di dipingere':'renoir','Tiziano · il colore di Venezia':'tiziano','Tiziano Vecellio':'tizvec','Amedeo Modigliani':'modigliani','11 settembre 2001':'s11','Patagonia':'patagonia','Beato Angelico · la luce che prega':'angelico'};
async function fetchRates(){if(!sb)return;try{let ok=false;try{const r=await fetch(SB_URL+'/rest/v1/rpc/museum_stats',{method:'POST',headers:{apikey:SB_KEY,'Content-Type':'application/json'},body:'{}'});if(r.ok){const rows=await r.json();const m={};for(const e of rows||[])if(e.votes>0)m[e.key]={avg:+e.avg,n:+e.votes};rateMap=m;ok=true}}catch(e){}
if(ok)return;const r=await sb.from('guestbook').select('museum_id,slug,stars').not('stars','is',null).limit(10000);if(r.error)return;const a={};for(const e of r.data||[]){const k=e.slug||e.museum_id;(a[k]=a[k]||[]).push(e.stars)}rateMap={};for(const k in a)rateMap[k]={avg:a[k].reduce((x,y)=>x+y,0)/a[k].length,n:a[k].length}}catch(e){}}
/* visitatori: un conteggio per browser e per museo */
function vid(){let v='';try{v=localStorage.getItem('mm_vid')||'';if(!v){v=(crypto.randomUUID?crypto.randomUUID():String(Math.random()).slice(2)+Date.now());localStorage.setItem('mm_vid',v)}}catch(e){v='anon'+Date.now()}return v}
async function track(key){if(!key)return;try{if(localStorage.getItem('mm_seen_'+key))return}catch(e){}
try{const r=await fetch(SB_URL+'/rest/v1/visits?on_conflict=key,visitor',{method:'POST',headers:{apikey:SB_KEY,'Content-Type':'application/json',Prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify({key,visitor:vid()})});if(r.ok){try{localStorage.setItem('mm_seen_'+key,'1')}catch(e){}}}catch(e){}}
function askPw(msg){return new Promise(ok=>{let d=q('#pwg');if(!d){d=mk('dialog',{id:'pwg'});d.innerHTML='<strong>Museo protetto</strong><p>Per entrare serve la password scelta dall\u2019autore.</p><input id="pwgi" type="password" autocomplete="off" aria-label="Password del museo" placeholder="Password"><p id="pwge" role="alert"></p><div class="row"><button id="pwgo">Entra</button><button id="pwgx">Annulla</button></div>';document.body.append(d)}
const i=q('#pwgi'),fin=v=>{d.onclose=null;d.close();ok(v)};i.value='';q('#pwge').textContent=msg||'';q('#pwgo').onclick=()=>{const v=i.value.trim();if(v)fin(v)};q('#pwgx').onclick=()=>fin(null);i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();q('#pwgo').click()}};d.oncancel=e=>{e.preventDefault();fin(null)};d.showModal();setTimeout(()=>i.focus(),50)})}
async function getMuseum(id){let sec=null;try{for(const n in cidMap)if(cidMap[n]===id){sec=await get('sec:'+n)||null;break}}catch(e){}
if(!sec)try{sec=sessionStorage.getItem('pw:'+id)||null}catch(e){}
let asked=false;for(;;){const r=await sb.rpc('museum_get',{p_id:id,p_secret:sec});if(!r.error){if(sec)try{sessionStorage.setItem('pw:'+id,sec)}catch(e){}return r.data}
const m=r.error.message||'';if(m.indexOf('PASSWORD')<0)throw r.error;loadHide();const pw=await askPw(asked?'Password errata. Riprova.':'');if(pw===null)return null;asked=true;sec=pw;loadShow('Scarico il museo\u2026')}}
async function openCloud(id,title){if(!sb)await loadSb();if(!sb){toast('Serve la connessione a internet.');return}loadShow('Scarico il museo…');try{const g=await getMuseum(id);if(!g){if(window.self!==window.top)parent.postMessage({mm:'close'},'*');else location.href='./';return}const d={data:g};if(d.data.age&&d.data.age!=='tutti'){loadHide();if(!(await ageGate(d.data.age)))return;loadShow('Scarico il museo…')}let n=0,tot=countMk(d.data.data)||1;const rec=await dec(d.data.data,{},()=>{n++;if(window.loadProg)loadProg(Math.min(.95,n/tot),'Scarico le opere… '+n+'/'+tot)});rec.name=d.data.title;rec.cloudId=id;track(id);applyRec(rec);enter(false)}catch(e){toast('Non riesco a scaricare il museo: '+errTxt(e))}finally{loadHide()}}
async function addCloudItems(){if(!sb)return;try{const r=await sb.from('museums').select('id,title,subtitle,category,age,author,thumb').order('updated_at',{ascending:false}).limit(100);if(r.error)return;
const mine=new Set(Object.values(cidMap)),have=new Set(visItems.map(i=>i.t+'|'+(i.a||'')));let add=0;
for(const m of r.data||[]){if(mine.has(m.id))continue;const it={t:m.title,s:m.subtitle||'',c:m.category||'PERSONALE',age:m.age||'tutti',a:m.author||'',gb:'cloud:'+m.id,img:okUrl(m.thumb)?m.thumb:null,r:rateMap[m.id]||{avg:0,n:0}};const f=()=>openCloud(m.id,m.title);it.fn=it.age!=='tutti'?()=>ageGate(it.age).then(ok=>{if(ok)return f()}):f;visItems.push(it);add++}
if(add)renderVis()}catch(e){}}

/* ---------- guestbook condiviso ---------- */
async function cloudGb(t){const r=await sb.from('guestbook').select('name,message,stars,created_at').eq(t.col,t.val).order('created_at',{ascending:true}).limit(300);if(r.error)throw r.error;return(r.data||[]).map(e=>({n:e.name,m:e.message||'',t:Date.parse(e.created_at)||Date.now(),...(e.stars?{r:e.stars}:{})}))}

/* ---------- aggancio all'app ---------- */
function hook(){
const _save=window.save;window.save=function(k,v){const r=_save.apply(this,arguments);if(!muted&&sb&&typeof k==='string'&&k.startsWith('m:')&&v&&v.map){const n=k.slice(2);(async()=>{if(cidMap[n]||await get('cid:'+n))schedulePush(n,v)})()}return r};
window.onDelKey=async k=>{if(muted||!sb||typeof k!=='string'||!k.startsWith('m:'))return;const n=k.slice(2),id=cidMap[n];if(!id)return;const sec=await get('sec:'+n);if(!sec)return;const r=await sb.rpc('museum_delete',{p_id:id,p_secret:sec});if(!r.error){delete cidMap[n];delKey('cid:'+n);delKey('cts:'+n);delKey('sec:'+n)}};
const _ap=window.applyRec;window.applyRec=function(r){pendSlug=null;curSlug=null;curCloudId=r&&(r.cloudId||cidMap[r.name])||null;if(curCloudId&&!slugMap[curCloudId]&&sb){const cid=curCloudId;sb.from('museums').select('slug').eq('id',cid).single().then(x=>{if(x&&x.data&&x.data.slug)slugMap[cid]=x.data.slug},()=>{})}return _ap.apply(this,arguments)};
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
/* password facoltativa + pubblicazione nel dialogo "Salva il museo" */
if(!q('#mmcss'))document.head.append(mk('style',{id:'mmcss',textContent:'#svp{display:block;margin:10px 0;text-align:left}#svp small{display:block;opacity:.75;font-size:.82em;margin:2px 0 6px}#svp input,#mpw,#pbu{display:block;width:100%;box-sizing:border-box;font:inherit;font-size:16px;background:transparent;color:inherit;border:1px solid var(--gold);border-radius:6px;padding:9px;margin:6px 0}#pbp{overflow-wrap:anywhere}#pwgi{display:block;width:100%;box-sizing:border-box;font:inherit;font-size:16px;background:transparent;color:inherit;border:1px solid var(--gold);border-radius:6px;padding:9px;margin:10px 0}#pwge{color:#e5756b;min-height:1.2em;margin:0 0 8px}'}));
const sva=q('#sva');if(sva&&!q('#svp')){const l=mk('label',{id:'svp'});l.innerHTML='<span><b>Password di modifica (facoltativa)</b><small id="svph"></small></span><input type="password" id="svpw" autocomplete="new-password" maxlength="40" placeholder="Lascia vuoto per non proteggerlo">';sva.after(l);q('#svpw').oninput=()=>{pendPw=q('#svpw').value.trim()}}
window.onSvOpen=async mode=>{pendPw='';const w=q('#svpw');if(!w)return;w.value='';const sp=q('#svp');if(sp)sp.hidden=(mode==='save');const sv0=q('#sv p');if(sv0)sv0.textContent=mode==='save'?'Il museo viene salvato su questo dispositivo. Per metterlo online premi «Pubblica».':'Il museo viene salvato su questo dispositivo e pubblicato sul server, con tutte le opere: chiunque potrà visitarlo.';const nm=(q('#svn')&&q('#svn').value||'').trim();const pr=nm?await get('prot:'+nm):'';q('#svph').textContent='Il museo viene pubblicato sul server ed è visibile a tutti. '+(pr?'Ha già una password: scrivine una nuova solo se vuoi cambiarla.':'La password serve per modificarlo o eliminarlo da un altro dispositivo.')};
function showPub(ok,err,url){let d=q('#pbr');if(!d){d=mk('dialog',{id:'pbr'});d.innerHTML='<strong id="pbt"></strong><p id="pbp"></p><input id="pbu" readonly aria-label="Indirizzo del museo"><div class="row"><button id="pbc">Copia indirizzo</button><button id="pbs">Condividi</button><button id="pbx">Chiudi</button></div>';document.body.append(d);q('#pbx').onclick=()=>d.close();
q('#pbc').onclick=async()=>{const u=q('#pbu').value;try{await navigator.clipboard.writeText(u);toast('Indirizzo copiato ✓')}catch(e){q('#pbu').select();try{document.execCommand('copy');toast('Indirizzo copiato ✓')}catch(_){}}};q('#pbs').onclick=()=>{try{navigator.share({title:'Museoon',url:q('#pbu').value}).catch(()=>{})}catch(e){}}}
q('#pbt').textContent=ok?'Museo pubblicato ✓':'Non sono riuscito a pubblicare';q('#pbp').textContent=ok?'Ora è visibile a tutti a questo indirizzo e compare nella homepage del sito.':(err||'Errore sconosciuto.')+' Il museo è comunque salvo su questo dispositivo.';q('#pbu').hidden=!ok;q('#pbc').hidden=!ok;q('#pbs').hidden=!(ok&&navigator.share);q('#pbu').value=url||'';d.showModal()}
window.onSaved=async(name,mode)=>{if(!sb)await loadSb();if(!sb){showPub(false,'Serve la connessione a internet.');return false}
let rec=null;for(let i=0;i<25&&!rec;i++){rec=await get('m:'+name);if(!rec)await new Promise(r=>setTimeout(r,150))}if(!rec){showPub(false,'Museo non trovato sul dispositivo.');return false}
clearTimeout(sched[name]);const ok=await push(name,rec,true);if(!ok){showPub(false,lastErr);return false}
const id=cidMap[name],slug=slugMap[id]||'';
const url='https://museoon.com/'+(slug?'m/'+slug+'/':'#cloud='+id);if(mode==='exit'){toast('Museo pubblicato ✓');return true}showPub(true,'',url);return true}
}
async function start(){let t=0;while(!db){if(++t>100)return;await new Promise(r=>setTimeout(r,100))}
hook();await loadSb();if(!sb)return;
sb.auth.onAuthStateChange((ev,s)=>{if(ev==='PASSWORD_RECOVERY'){mode='new';acctDialog();fillAcct();q('#cxs').textContent='';q('#cxd').showModal();return}if(ev==='SIGNED_OUT'&&user)setUser(null)});
try{const r=await sb.auth.getSession();if(r.data&&r.data.session)await setUser(r.data.session.user)}catch(e){}}
let readyP=Promise.resolve();window.MMcloud={push,pullOwn,openAcct,openCloud,openMine:()=>openMy(),get ready(){return readyP},state:()=>({slugMap,user:user&&user.id,cidMap,gbMap,curSlug,pendSlug,curCloudId})};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{readyP=start()});else readyP=start();
})();
