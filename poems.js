'use strict';
/* Poems and lyrics: a space of its own, apart from the sentences. The same joining rules (data.js), its own file
   (writing.json) in the PC folder and in the private store. Pieces from the folder on the PC are copies: ids "f-",
   never changed; changing one makes a copy of it. Nothing here is ever written back to that folder. */
const $=i=>document.getElementById(i),view=$('view'),foot=$('foot'),LOCAL=location.hostname==='127.0.0.1';
const read=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
const button=(text,f,cls)=>{const b=make('button',cls,text);b.type='button';b.onclick=f;return b};
const device=localStorage.device||(localStorage.device=Math.random().toString(36).slice(2,6));
let W=Data.clean(read('writing',{})),open=null,edit=read('writingDraft',null),gone=null,at={},running=false,timer,full=false;
let last=0;const stamp=()=>{last=Math.max(Date.now(),last+1,Data.top(W)+1);return String(last).padStart(14,'0')+'-'+device};
const title=t=>t.split('\n').find(l=>l.trim())?.trim()||'Untitled';
function keep(){W=Data.merge(W,Data.clean(read('writing',{})));try{localStorage.setItem('writing',Data.text(W));full=false}catch{full=true}}
function keepDraft(){try{edit?localStorage.setItem('writingDraft',JSON.stringify(edit)):localStorage.removeItem('writingDraft')}catch{full=true}}
function put(id,t,d){const o=W.cards[id];W.cards[id]={t,c:o?o.c:Date.now(),u:stamp(),h:o?[...o.h,o.u].slice(-80):[],...(d?{d:1}:{})};keep();soon()}

// ---- the other places
const b64=s=>{const b=new TextEncoder().encode(s);let x='';for(let i=0;i<b.length;i+=8192)x+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(x)};
const un64=s=>new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0)));
const ask=async(u,o={})=>{const r=await fetch(u,{cache:'no-store',signal:AbortSignal.timeout(20000),...o}).catch(()=>{throw'offline'});return r};
const folder={name:'folder',async get(){const r=await ask('/writing');if(!r.ok)throw'folder';const j=await r.json();return{data:Data.clean(j.data),raw:j.data?Data.text(Data.clean(j.data)):'',tag:j.rev}},
  async put(s,rev){const r=await ask('/writing',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({rev,data:JSON.parse(s),text:Data.live(W).map(i=>W.cards[i].t).join('\n\n----\n\n')})});if(r.status===409)return false;if(!r.ok)throw'folder';return true}};
const hub={name:'hub',async call(p,o={}){const k=read('key',null);return ask((k.api||'https://api.github.com')+'/repos/'+k.repo+p,{...o,headers:{Authorization:'Bearer '+k.token,Accept:'application/vnd.github+json'}})},
  async get(){let r=await this.call('');if(!r.ok)throw r.status===401?'key':'busy';if((await r.json()).private!==true)throw'public';
    r=await this.call('/contents/writing.json');if(r.status===404)return{data:Data.empty(),raw:''};if(!r.ok)throw'busy';let j=await r.json();const tag=j.sha;
    if(j.encoding!=='base64'){r=await this.call('/git/blobs/'+tag);if(!r.ok)throw'busy';j=await r.json()}
    try{const raw=un64(j.content),d=JSON.parse(raw);if(d.v!==2)throw 0;return{data:Data.clean(d),raw,tag}}catch{throw'broken'}},
  async put(s,sha){const r=await this.call('/contents/writing.json',{method:'PUT',body:JSON.stringify({message:'Writing',content:b64(s),sha})});if(r.status===409||r.status===422)return false;if(!r.ok)throw r.status===401||r.status===403?'key':'busy';return true}};
async function one(p){for(let n=0;n<5;n++){const got=await p.get(),before=Data.text(W);W=Data.merge(W,got.data);keep();const now=Data.text(W);
  if(now!==before&&!edit)draw();if(now===got.raw||(!got.raw&&now===Data.text(Data.empty())))return;if(await p.put(now,got.tag))return}throw'busy'}
function soon(ms=800){clearTimeout(timer);timer=setTimeout(sync,ms)}
async function sync(){if(running)return soon();running=true;clearTimeout(timer);const was=Data.text(W);
  for(const p of[LOCAL&&folder,read('key',null)&&hub])if(p)try{await one(p);at[p.name]='ok'}catch(e){if(typeof e!=='string')console.error(e);at[p.name]=typeof e==='string'?e:'busy'}
  running=false;say();soon(was!==Data.text(W)&&LOCAL?500:document.hidden?300000:25000)}
function say(){const k=read('key',null);$('state').textContent=full?'No room left on this device':LOCAL&&at.folder&&at.folder!=='ok'?'Kept here. Start Sentences again':!k?(LOCAL?'Only on this PC':'Only on this device'):at.hub==='ok'?'On phone and PC':!at.hub?'Looking':at.hub==='key'?'The key stopped working':at.hub==='public'?'That store is public, nothing sent':'Kept here, sends later'}
$('state').onclick=()=>sync();addEventListener('online',()=>soon(0));addEventListener('focus',()=>soon(0));document.addEventListener('visibilitychange',()=>soon(0));
addEventListener('storage',e=>{if(e.key==='writing'){W=Data.merge(W,Data.clean(read('writing',{})));if(!edit)draw()}});

// ---- the folder on the PC, read only
const hash=s=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return(h>>>0).toString(36)};
async function bring(){if(!LOCAL)return;try{const r=await ask('/originals');if(!r.ok)return;for(const f of await r.json()){const id='f-'+hash(f.name)+'-'+hash(f.text);if(!W.cards[id])W.cards[id]={t:f.text,c:f.at,u:'0',h:[]}}keep();draw()}catch{}}

// ---- the page
const startEdit=(id,t)=>{edit={id,t,base:id&&W.cards[id]?W.cards[id].t:''};keepDraft();draw();$('write').focus()};
function save(){const t=edit.t.replace(/\s+$/,'');if(!t){stop();return}
  let id=edit.id&&!edit.id.startsWith('f-')?edit.id:null;
  if(edit.id?.startsWith('f-')&&t===edit.base){stop();return}
  if(id&&W.cards[id]&&W.cards[id].t!==edit.base&&W.cards[id].t!==t)id=null; // changed on the other device meanwhile: keep both
  id=id||'p-'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);if(W.cards[id]?.t!==t)put(id,t);open=id;stop()}
function stop(){edit=null;keepDraft();draw();soon(0)}
function draw(){view.textContent='';foot.textContent='';
  if(edit){const a=make('textarea');a.id='write';a.value=edit.t;a.placeholder='The first line is the title';a.setAttribute('aria-label','Your poem or lyrics');a.oninput=()=>{edit.t=a.value;keepDraft()};view.append(a);foot.append(button('Cancel',()=>{if(edit.t===edit.base||confirm('Throw away what you just typed?'))stop()}),button('Save',save,'main'));return}
  const c=open&&W.cards[open];
  if(c&&!c.d){const own=!open.startsWith('f-');view.append(make('div','read',c.t));
    foot.append(button('All',()=>{open=null;draw()}),button('Copy',e=>navigator.clipboard.writeText(c.t).then(()=>e.target.textContent='Copied')));
    if(own)foot.append(button('Remove',()=>{gone={id:open,t:c.t};put(open,'',true);open=null;draw()}));
    foot.append(button(own?'Change':'Change a copy',()=>startEdit(open,c.t),'main'));return}
  const ids=Data.live(W).reverse();
  if(!ids.length)view.append(make('p','none','Nothing here yet.'));
  for(const i of ids){const t=W.cards[i].t,b=button('',()=>{open=i;draw();$('scroll').scrollTop=0},'piece'),lines=t.split('\n').filter(l=>l.trim());b.append(make('b','',title(t)),make('i','',lines.slice(1,3).join('\n')));if(i.startsWith('f-'))b.append(make('u','','Original'));view.append(b)}
  if(gone)foot.append(button('Bring back the removed one',()=>{put(gone.id,gone.t);gone=null;draw()}));
  foot.append(button('New',()=>startEdit(null,''),'main'))}
draw();say();bring().then(()=>soon(0));
if('serviceWorker'in navigator&&!LOCAL)navigator.serviceWorker.register('sw.js');
