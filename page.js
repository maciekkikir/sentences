'use strict';
const $=i=>document.getElementById(i),box=$('box'),list=$('list'),scroll=$('scroll'),LOCAL=location.hostname==='127.0.0.1';
const read=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
const button=(text,f,cls,title)=>{const b=make('button',cls,text);b.type='button';if(title)b.title=title;b.onclick=e=>{e.stopPropagation();f()};return b};
let S=Data.clean(read('thoughts',{})),X=Data.clean(read('extras',{})),topic=read('topic',''),find=null,key=read('key',null),sel=null,joining=null,changing=null,base=null,undos=read('undos2',[]),redos=read('redos',[]),trouble='',note='',noteTimer;
const device=localStorage.device||(localStorage.device=Math.random().toString(36).slice(2,6));
let last=0;const stamp=()=>{last=Math.max(Date.now(),last+1,Data.top(S)+1,Data.top(X)+1);return String(last).padStart(14,'0')+'-'+device};

// ---- keeping: first on this device, at once
const again_=()=>{S=Data.merge(S,Data.clean(read('thoughts',{})));X=Data.merge(X,Data.clean(read('extras',{})))};
function keep(){
  again_();                                                              // another window may have written too
  try{localStorage.setItem('thoughts',Data.text(S));localStorage.setItem('extras',Data.text(X));trouble=''}catch{trouble='full'}}
addEventListener('storage',e=>{if(e.key==='thoughts'||e.key==='extras'){again_();draw()}if(e.key==='key'){key=read('key',null);places();soon(0)}});

// ---- then in the other places: the folder on the PC, and the private store that phone and PC share
class Fail extends Error{constructor(why){super(why);this.why=why}}
const ask=async(u,o={})=>{try{return await fetch(u,{cache:'no-store',signal:AbortSignal.timeout(20000),...o})}catch{throw new Fail('offline')}};
const DOCS=[{file:'thoughts.json',path:'/data',now:()=>S,set:v=>S=v,words:()=>Data.plain(S)},{file:'extras.json',path:'/extra',now:()=>X,set:v=>X=v,words:()=>Data.readable(S,X)}];
const folder={name:'folder',
  async get(doc){const r=await ask(doc.path);if(!r.ok)throw new Fail(r.status===500?'broken':'folder');const d=await r.json();return{data:Data.merge(Data.fromOld(d.old),Data.clean(d.data)),raw:d.data?Data.text(Data.clean(d.data)):'',tag:d.rev}},
  async put(doc,s,tag){const r=await ask(doc.path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({rev:tag,data:JSON.parse(s),text:doc.words()})});if(r.status===409)return false;if(!r.ok)throw new Fail('folder');return true}};
const b64=s=>{let o='';for(const b of new TextEncoder().encode(s))o+=String.fromCharCode(b);return btoa(o)},un64=s=>new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0)));
const hub={name:'hub',
  url:p=>(key.api||'https://api.github.com')+'/repos/'+key.repo+p,
  head:()=>({Authorization:'Bearer '+key.token,Accept:'application/vnd.github+json'}),
  bad(r){if(r.status===401)throw new Fail('key');if(r.status===403||r.status===429)throw new Fail(r.headers.get('x-ratelimit-remaining')==='0'||r.status===429?'busy':'key');throw new Fail(r.status===404?'gone':'busy')},
  last:{},
  async get(doc){const file='/contents/'+doc.file;if(this.seen!==this.url('')){const r=await ask(this.url(''),{headers:this.head()});if(!r.ok)this.bad(r);if((await r.json()).private!==true)throw new Fail('public');this.seen=this.url('')} // asked once each time the page opens, before anything is sent
    const known=this.last[doc.file]?.at===this.url('')?this.last[doc.file]:null;let r=await ask(this.url(file),{headers:{...this.head(),...(known?{'If-None-Match':known.etag}:{})}});
    if(r.status===304&&known)return known.got;const etag=r.headers.get('etag');
    if(r.status===404)return{data:Data.empty(),raw:''};
    if(!r.ok)this.bad(r);let j=await r.json();const tag=j.sha;
    if(j.encoding!=='base64'){r=await ask(this.url('/git/blobs/'+tag),{headers:this.head()});if(!r.ok)this.bad(r);j=await r.json()} // over 1 MB
    let raw;try{raw=un64(j.content);const d=JSON.parse(raw);if(d.v!==2)throw 0;const got={data:Data.clean(d),raw,tag};this.last[doc.file]=etag?{at:this.url(''),etag,got}:null;return got}catch{throw new Fail('broken')}},
  async put(doc,s,tag){const r=await ask(this.url('/contents/'+doc.file),{method:'PUT',headers:this.head(),body:JSON.stringify({message:'Sentences',content:b64(s),sha:tag})});if(r.status===409||r.status===422)return false;if(!r.ok)this.bad(r);return true}};
const at={};let running=false,again=false,timer;
function soon(ms=1500){clearTimeout(timer);timer=setTimeout(sync,ms)}
async function one(p,doc){
  for(let n=0;n<6;n++){
    const got=await p.get(doc),before=Data.text(doc.now());
    doc.set(Data.merge(doc.now(),got.data));keep();const now=Data.text(doc.now());if(now!==before)draw();
    if(p===hub)arrived[doc.file]=got.raw||now;
    if(now===got.raw||(!got.raw&&now===Data.text(Data.empty())))return;
    if(await p.put(doc,now,got.tag)){if(p===hub)arrived[doc.file]=now;if(Data.text(doc.now())!==now)again=true;return}
    await new Promise(r=>setTimeout(r,200+Math.random()*600))}
  throw new Fail('busy')}
async function sync(){
  if(running){again=true;return}running=true;again=false;clearTimeout(timer);
  for(const p of[LOCAL&&folder,key&&hub])if(p){const all=()=>Data.text(S)+Data.text(X),was=all();try{for(const doc of DOCS)await one(p,doc);if(p===hub&&LOCAL&&all()!==was)again=true;at[p.name]='ok'}catch(e){if(!(e instanceof Fail))console.error(e);at[p.name]=e.why||'busy'}}
  running=false;say();if(key&&!offer&&$('places').open&&$('places').dataset.kind==='places'&&$('places').dataset.hub!==String(at.hub))places();soon(again?300:document.hidden?300000:Object.values(at).every(x=>x==='ok')?25000:8000)}
document.addEventListener('visibilitychange',()=>soon(0));addEventListener('online',()=>soon(0));addEventListener('focus',()=>soon(0));
const words={offline:'Kept here, sends later',key:'The key stopped working',gone:'Store not found, or the key cannot open it',public:'That store is public, nothing sent',busy:'Kept here, sends later',broken:'The shared copy cannot be read'};
function say(){
  let t=trouble?'No room left on this device':LOCAL&&at.folder==='broken'?'Kept here. The file in Documents cannot be read':LOCAL&&at.folder&&at.folder!=='ok'?'Kept here. Start Sentences again':!key?(LOCAL?'Only on this PC':'Only on this device'):!at.hub?'Looking':at.hub==='ok'?(waiting()?'Sending':'On phone and PC'):words[at.hub];
  $('state').textContent=note||t;$('state').classList.toggle('bad',!note&&(!!trouble||['key','gone','public','broken'].includes(at.hub)&&!!key||t.startsWith('Kept here. ')));
  $('undo').hidden=!undos.length||!!changing;$('redo').hidden=!redos.length||!!changing;$('copyall').hidden=!Data.live(S).length}
var arrived={};const waiting=()=>DOCS.some(d=>{const t=Data.text(d.now());return t!==(arrived[d.file]??Data.text(Data.empty()))}); // what the shared store has for certain
function tell(t){note=t;clearTimeout(noteTimer);noteTimer=setTimeout(()=>{note='';say()},2200);say()}

// ---- what is done by hand. Every change can be taken back
const alias=read('alias2',{}),real=(i,u)=>{while(alias[i+' '+u]!==undefined)u=alias[i+' '+u];return u}; // a stamp made by Undo or Redo counts as the one it went back to
function change(cards,links={},undoing,extras={}){
  const back={cards:{},links:{},extras:{}},u=stamp(),mixed=Data.empty();
  for(const[k,x]of Object.entries(extras)){const o=X.cards[k],t=undoing?x.t:x;
    back.extras[k]={t:o?o.t:'',made:u,was:o?o.u:''};if(undoing)alias[k+' '+u]=x.was;
    X.cards[k]={t,c:o?o.c:Date.now(),u,h:o?[...o.h,o.u].slice(-80):[],...(t?{}:{d:1})}}
  for(const[i,x]of Object.entries(cards)){const o=S.cards[i],from=x.from||o; // from: what the text looked like when changing it began
    back.cards[i]={t:o?o.t:'',d:o?o.d:1,made:u};if(undoing&&o&&x.was!==undefined)alias[i+' '+u]=x.was;back.cards[i].was=o?o.u:'';
    const n={t:x.d?'':x.t,c:o?o.c:x.c,u,h:from?[...from.h,from.u].slice(-80):[],...(x.d?{d:1}:{})};
    if(o&&from.u!==o.u)mixed.cards[i]=n;else S.cards[i]=n}
  for(const[k,d]of Object.entries(links)){const o=S.links[k],off=undoing?d.d:d;if(undoing)alias[k+' '+u]=d.was;back.links[k]={d:o?o.d:1,made:u,was:o?o.u:'',m:o&&(o.m||o.u)};S.links[k]=off?{u,d:1}:undoing&&d.m?{u,m:d.m}:{u}}
  const had=new Set(Object.keys(S.cards));S=Data.merge(S,mixed);
  for(const k in S.cards)if(!had.has(k))back.cards[k]={t:S.cards[k].t,d:1,made:S.cards[k].u,was:''}; // Undo also takes back the second copy this made
  keep();return back}
const keepUndo=()=>{undos=undos.slice(-30);redos=redos.slice(-30);try{for(const[k,x]of[['undos2',undos],['redos',redos],['alias2',Object.fromEntries(Object.entries(alias).slice(-400))]])localStorage.setItem(k,JSON.stringify(x))}catch{}}; // still works after the page was closed
function act(cards,links,extras){undos.push(change(cards,links,false,extras));redos=[];keepUndo();draw();soon()}
function step(from,to){if(changing)return;const b=from.pop();if(!b)return;
  const still=(now,x)=>Object.fromEntries(Object.entries(x).filter(([i,y])=>now[i]&&real(i,now[i].u)===real(i,y.made))),cards=still(S.cards,b.cards),links=still(S.links,b.links),n=x=>Object.keys(x).length,extras=Object.fromEntries(Object.entries(b.extras||{}).filter(([k,y])=>X.cards[k]&&real(k,X.cards[k].u)===real(k,y.made)));
  if(n(cards)+n(links)+n(extras)<n(b.cards)+n(b.links)+n(b.extras||{}))tell('Changed on the other device since, left as it is');
  if(n(cards)+n(links)+n(extras)){to.push(change(cards,links,true,extras))}keepUndo();if(sel&&S.cards[sel].d)sel=null;if(joining&&S.cards[joining].d)joining=null;draw();soon()}
const undo=()=>step(undos,redos),redo=()=>step(redos,undos);
function remove(i){if(i===changing)stopChange();sel=null;
  const g=Data.groups(S).find(g=>g.ids.includes(i)),m=Data.beside(X),name=m.get(Data.k('n',i)),next=g?.ids.find(n=>n!==i); // the group keeps its name
  act({[i]:{t:S.cards[i].t,d:1}},{},name&&next?{...besideIs(Data.k('n',i),''),...besideIs(Data.k('n',next),name)}:{})}
const besideIs=(key,t)=>Object.fromEntries([key,...Object.keys(X.cards).filter(k=>k.startsWith(key+'~'))].filter(k=>k===key?t||X.cards[k]:!X.cards[k].d).map(k=>[k,k===key?t:''])); // writing one also clears its second version
function setBeside(key,t){t=t.trim();if((Data.beside(X).get(key)||'')!==t)act({},{},besideIs(key,t))}
function toggle(a,b){const ab=a+'>'+b,ba=b+'>'+a,on=k=>S.links[k]&&!S.links[k].d;act({},on(ab)||on(ba)?Object.fromEntries([ab,ba].filter(on).map(k=>[k,1])):{[ab]:0})} // the first one tapped comes first
let typed=false; // typed here and not sent: Ctrl+Z is for the typing then
function send(){
  const t=box.value.trim();
  if(changing){const i=changing;if(!t)return;const from=base;stopChange();if(from&&(t!==from.t||i.includes('~')&&!from.h.length))act({[i]:{t,from}});else draw();return}
  if(!t)return;typed=false;closeFind();const now=Date.now(),i=now.toString(36)+Math.random().toString(36).slice(2,8);box.value='';sel=null;draft();
  act({[i]:{t,c:now}},{},topic?{[Data.k('b',i)]:topic}:{});show(i,true)}
function startChange(i){if(changing){send();stopChange()}typed=false;if(!S.cards[i]||S.cards[i].d)return;changing=i;base={...S.cards[i]};localStorage.held=box.value;box.value=S.cards[i].t;sel=null;draft();draw();box.focus();box.setSelectionRange(box.value.length,box.value.length)}
function stopChange(){if(!changing)return;typed=false;changing=null;base=null;box.value=localStorage.held||'';localStorage.removeItem('held');draft();draw()}
function draft(){localStorage.draft=JSON.stringify({t:box.value,i:changing,base});box.style.height='auto';box.style.height=box.scrollHeight+2+'px';$('send').disabled=!box.value.trim()}
async function copy(t,what){try{await navigator.clipboard.writeText(t)}catch{const a=make('textarea');a.value=t;document.body.append(a);a.select();document.execCommand('copy');a.remove()}tell(what)}
function join(i){sel=null;joining=i;closeFind();frozen=Data.groups(S);draw()}
function endJoin(){const i=joining;joining=null;frozen=null;draw();draft();if(i)show(i)}

// ---- drawing
let frozen=null; // while connecting, nothing jumps away from under the thumb
function draw(){
  if(sel&&(!S.cards[sel]||S.cards[sel].d))sel=null;if(joining&&S.cards[joining].d){joining=null;frozen=null}
  let gs=Data.groups(S);const M=Data.beside(X);
  const ls=Data.lines(S),mine=joining||sel,linked=new Set(ls.flatMap(([a,b])=>a===mine?[b]:b===mine?[a]:[]));
  if(joining){const alive=new Set(Data.live(S)),known=new Set(frozen.flatMap(g=>g.ids));frozen=frozen.map(g=>({ids:g.ids.filter(i=>alive.has(i))}));for(const i of alive)if(!known.has(i))frozen.push({ids:[i]});gs=frozen}
  const q=find===null?'':Data.fold(find.trim());
  if(!joining){if(topic)gs=gs.filter(g=>g.ids.some(i=>M.get(Data.k('b',i))===topic));
    if(q)gs=gs.filter(g=>Data.fold([Data.nameOf(M,g.ids),...g.ids.map(i=>S.cards[i].t+' '+(M.get(Data.k('b',i))||'')),...ls.filter(([a])=>g.ids.includes(a)).map(([a,b])=>M.get(Data.pair(a,b))||'')].join(' ')).includes(q))}
  const y=scroll.scrollTop,low=scroll.scrollHeight-y-scroll.clientHeight<30;oldOne(); // it changes the room below: before the place is set again
  const frag=document.createDocumentFragment();
  if(!gs.length)frag.append(make('p','none',q?(topic?'Nothing found under '+topic+'.':'Nothing found.'):topic?'Nothing under this yet.':'Write something down. It stays here.'));
  for(const g of gs){if(!g.ids.length)continue;const sec=make('section',g.ids.length>1?'group':'');sec.style.setProperty('--more',lanes(g.ids,ls)*6+'px');
    const name=Data.nameOf(M,g.ids);if(name){const h=button(name,()=>essayBox(g.ids),'name','Rename, or copy as the start of an essay');sec.append(h)}
    for(const i of g.ids){const c=make('article',i===joining?'from':i===sel?'on':linked.has(i)&&mine?'linked':'');c.dataset.i=i;if(i===changing)c.classList.add('changed');
      const say=make('div','t',S.cards[i].t);say.tabIndex=0;say.setAttribute('role','button');c.append(say);if(q&&Data.fold(S.cards[i].t).includes(q))c.classList.add('found');
      const under=M.get(Data.k('b',i));if(under&&under!==topic){const u=make('div','under'),l=bookLink(under);u.append(l?onDrive(l,under,'Open this book on the Drive'):under);c.append(u)}
      for(const[a,b]of ls){const other=a===i?b:b===i?a:null,why=other&&M.get(Data.pair(a,b)),k=g.ids.indexOf(other);if(why&&k<g.ids.indexOf(i)){const w=make('div','why',why);if(k<g.ids.indexOf(i)-1)w.prepend(make('span','',S.cards[other].t.slice(0,24)+(S.cards[other].t.length>24?'…':'')+' · '));c.append(w)}}
      if(i.includes('~')&&!S.cards[i].h.length)c.append(make('div','both','Changed on both devices at once. This is the other version.'));
      if(i===sel){const m=make('div','acts');m.append(button('Connect',()=>join(i),'main'),button('Change',()=>startChange(i)),button(g.ids.length>1?'Copy '+g.ids.length:'Copy',()=>copy(g.ids.map(n=>S.cards[n].t).join('\n'),g.ids.length>1?'Copied, all '+g.ids.length+' together':'Copied'),'',g.ids.length>1?'Copy this sentence and the ones connected to it':'Copy this sentence'),button('Remove',()=>remove(i)));
        if(linked.size)m.append(button('Why',()=>whyBox(i),'','Write why these are connected'));
        if(g.ids.length>1)m.append(button('Essay',()=>essayBox(g.ids),'','Name this group and copy it as the start of an essay'));
        m.append(button('Under',()=>topicBox(i),'','Put it under a book or a question'));c.append(m)}
      sec.append(c)}
    frag.append(sec)}
  const hl=topic&&!joining?quotesOf(topic).filter(([,t,n])=>!q||Data.fold(t+' '+n).includes(q)):[];
  if(hl.length){const d=make('details','quotes');d.open=hlOpen||!!q;d.ontoggle=()=>{if(!q)hlOpen=d.open};d.append(make('summary','','Highlights and notes ('+hl.length+')'));
    for(const[p,t,n]of hl){const b=make('blockquote');b.append(make('p','',t));if(n)b.append(make('p','mine',n));b.append(button('p. '+p+' · Copy',()=>copy(t+' (p. '+p+')','Copied'),'','Copy this highlight with its page'));d.append(b)}
    frag.prepend(d)}
  list.replaceChildren(frag);scroll.scrollTop=low?scroll.scrollHeight:y;wires(ls);
  document.body.classList.toggle('joining',!!joining);$('joining').hidden=!joining;$('writing').hidden=!!joining;$('changing').hidden=!changing;$('send').textContent=changing?'Save':'Send';
  if(joining)$('joining').firstElementChild.textContent=linked.size?'Tap another one, or tap a connected one to let it go.':'Tap what comes next.';
  $('topic').textContent=topic||'Everything';$('topic').classList.toggle('set',!!topic);
  say()}

// ---- find, books and questions, names, notes
function closeFind(){if(find===null)return;find=null;$('find').value='';$('findrow').hidden=true}
$('findbtn').onclick=()=>{if(find!==null){closeFind();draw();scroll.scrollTop=scroll.scrollHeight;return}if(joining)return;find='';$('findrow').hidden=false;$('find').focus()};
$('find').oninput=()=>{find=$('find').value;draw();scroll.scrollTop=scroll.scrollHeight};
function panel(title,...parts){const p=$('placein');p.replaceChildren(make('h2','',title),...parts);$('places').dataset.kind='panel';if(!$('places').open)$('places').showModal()}
let panelKeep=null; // names and notes are saved however the dialog is closed
const keepPanel=()=>{const f=panelKeep;panelKeep=null;f?.()};
const row=(...b)=>{const r=make('div','acts');r.append(...b);return r},shut=()=>$('places').close();
const field=(value,label,tag='input')=>{const a=make(tag);a.value=value;a.placeholder=label;a.setAttribute('aria-label',label);if(tag==='textarea')a.rows=3;return a};
function choose(t){topic=t;localStorage.topic=JSON.stringify(t);sel=null;shut();draw();scroll.scrollTop=scroll.scrollHeight}
const hash=t=>{let h=2166136261;for(const c of t)h=Math.imul(h^c.charCodeAt(0),16777619);return(h>>>0).toString(36)};
const bookLink=name=>{const c=X.cards['u:'+hash(name)];return c&&!c.d&&c.t.startsWith('https://drive.google.com/')?c.t:''};
let hlOpen=false;
const quoted=()=>Object.entries(X.cards).filter(([k,c])=>k.startsWith('q:')&&!c.d);
const quotesOf=name=>{const pre='q:'+hash(name)+'-';return quoted().filter(([k])=>k.startsWith(pre)).sort(([a],[b])=>a.slice(pre.length)-b.slice(pre.length)).flatMap(([,c])=>{try{return[JSON.parse(c.t)]}catch{return[]}})};
const onDrive=(href,text,title,cls)=>{const a=make('a',cls,text);a.href=href;a.title=title;a.target='_blank';a.rel='noopener noreferrer';a.onclick=e=>e.stopPropagation();return a};
function topicBox(i){ // without a sentence: what to look at and write under. With one: where it belongs
  const M=Data.beside(X),all=[...new Set([...Data.live(S).map(n=>M.get(Data.k('b',n))),topic,...Object.entries(X.cards).filter(([k,c])=>k.startsWith('l:')&&!c.d&&X.cards['q:'+k.slice(2)+'-0']).map(([,c])=>c.t)].filter(Boolean))],now=i?M.get(Data.k('b',i))||'':topic;
  const to=t=>{if(!i)return choose(t);shut();setBeside(Data.k('b',i),t)},list_=make('div','pick'),f=make('form'),a=field('','A new book or question');
  const books=Object.entries(X.cards).filter(([k,c])=>k.startsWith('l:')&&!c.d).map(([,c])=>c.t);
  const fill=()=>{const words=Data.fold(a.value.trim()).split(/\s+/).filter(Boolean),hits=words.length?[...new Set([...all,...books.sort((x,y)=>x.localeCompare(y))])].filter(t=>words.every(w=>Data.fold(t).includes(w))).slice(0,30):['',...all];
    list_.replaceChildren(...hits.map(t=>button(t||(i?'Nothing':'Everything'),()=>to(t),t===now&&!words.length?'main':'')))};
  fill();a.oninput=fill;a.autocomplete='off';
  f.append(a,row(button('Add',()=>{},'main'),button('Close',shut)));f.querySelector('button').type='submit';f.querySelector('button').onclick=null;
  f.onsubmit=e=>{e.preventDefault();if(a.value.trim())to(a.value.trim())};
  const l=now&&bookLink(now);
  panel(i?'Put it under':'Write under',...(l?[onDrive(l,'Open '+now,'Open this book on the Drive','open')]:[]),list_,f);if(LOCAL)a.focus()}
function essayBox(ids){const was=Data.nameOf(Data.beside(X),ids),a=field(was,'Name of this group'),save=()=>{const t=a.value.trim(),m=Data.beside(X),over={};if(t!==was){for(const n of ids)if(m.get(Data.k('n',n)))Object.assign(over,besideIs(Data.k('n',n),''));Object.assign(over,besideIs(Data.k('n',ids[0]),t));act({},{},over)}};
  const done=()=>{keepPanel();shut()};a.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();done()}};
  panel('Essay',a,make('p','store',ids.map(n=>S.cards[n].t).join('\n')),row(button('Save name',done,'main'),button('Copy as essay',()=>{done();copy(Data.essay(S,X,ids),'Copied')})));panelKeep=save}
function whyBox(i){const M=Data.beside(X),others=Data.lines(S).flatMap(([a,b])=>a===i?[b]:b===i?[a]:[]),boxes=[];
  const parts=[make('p','store',S.cards[i].t)];for(const n of others){const k=Data.pair(i,n),a=field(M.get(k)||'','Why these two?','textarea');boxes.push([k,a,a.value]);parts.push(make('p','other',S.cards[n].t),a)}
  panel('Why these two',...parts,row(button('Save',()=>{keepPanel();shut()},'main')));
  panelKeep=()=>{const over={};for(const[k,a,was]of boxes)if(a.value.trim()!==was)Object.assign(over,besideIs(k,a.value.trim()));if(Object.keys(over).length)act({},{},over)}}
$('topic').onclick=()=>topicBox();

// ---- one old loose sentence a day
function oldOne(){const d=new Date(),day=d.toDateString(),start=new Date(d.getFullYear(),d.getMonth(),d.getDate()).getTime();
  let o=read('daily',{});
  if(o.day!==day){const id=Data.daily(S,day,start);o=id?{day,id}:{};if(id)localStorage.daily=JSON.stringify(o)}
  const c=o.id&&!o.done&&S.cards[o.id],show_=!!c&&!c.d&&!joining&&!changing&&find===null&&!topic&&!box.value&&!Data.lines(S).some(l=>l.includes(o.id));
  $('daily').hidden=!show_;if(!show_)return;
  $('dailytext').textContent=c.t;const done=()=>{localStorage.daily=JSON.stringify({...o,done:1})};
  $('dconnect').onclick=()=>{done();join(o.id);show(o.id)};$('dremove').onclick=()=>{done();remove(o.id)};$('dlater').onclick=()=>{done();draw()}}

// ---- saying it: the speech program on this PC types into the box (nothing leaves the PC)
$('speak').onmousedown=e=>e.preventDefault();
$('speak').onclick=async()=>{box.focus();try{const r=await fetch('/speak',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}),x=await r.json();
  if(x.started)tell('Speech program is starting. Press Speak again in a moment');else if(r.ok){const on=$('speak').classList.toggle('main');$('speak').textContent=on?'Done':'Speak'}else tell('Speech program not found')}catch{tell('Start Sentences again')}};
const lane=new Map(); // connections that skip a sentence each get their own track at the side
function lanes(ids,ls){const n=new Map(ids.map((i,k)=>[i,k])),arcs=ls.filter(([a,b])=>n.has(a)&&n.has(b)&&Math.abs(n.get(a)-n.get(b))>1).map(([a,b])=>({k:a+'>'+b,s:Math.min(n.get(a),n.get(b)),e:Math.max(n.get(a),n.get(b))})).sort((x,y)=>x.e-x.s-(y.e-y.s)),tracks=[];
  for(const x of arcs){let t=tracks.findIndex(l=>l.every(y=>x.e<y.s||x.s>y.e));if(t<0){t=tracks.length;tracks.push([])}tracks[t].push(x);lane.set(x.k,Math.min(t,7))}
  return Math.max(0,Math.min(tracks.length,8)-2)}
function wires(ls){
  list.querySelector(':scope>svg')?.remove();if(!ls.length)return;
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),o=list.getBoundingClientRect(),pos=new Map(),order=[],half=parseFloat(getComputedStyle(document.body).lineHeight)/2;
  for(const c of list.querySelectorAll('article')){const r=c.firstElementChild.getBoundingClientRect();pos.set(c.dataset.i,[r.left-o.left-13,r.top-o.top+9+half]);order.push(c.dataset.i)}
  const used=new Set(),mine=joining||sel,where=new Map(order.map((i,n)=>[i,n])),on=[];
  for(const[a,b]of ls){if(!pos.has(a)||!pos.has(b))continue; // search and books show only some
    const[[x1,y1],[x2,y2]]=[pos.get(a),pos.get(b)].sort((p,q)=>p[1]-q[1]),p=document.createElementNS(ns,'path');used.add(a).add(b);
    const x=Math.max(3,Math.min(x1,x2)-9-(lane.get(a+'>'+b)||0)*6),r=Math.min(7,Math.min(x1,x2)-x);
    p.setAttribute('d',Math.abs(where.get(a)-where.get(b))<2&&x1===x2?`M${x1} ${y1}V${y2}`:`M${x1} ${y1}H${x+r}Q${x} ${y1} ${x} ${y1+r}V${y2-r}Q${x} ${y2} ${x+r} ${y2}H${x2}`);
    if(a===mine||b===mine){p.setAttribute('class','on');on.push(p)}else svg.append(p)}
  svg.append(...on);
  for(const i of used){const c=document.createElementNS(ns,'circle'),[x,y]=pos.get(i);c.setAttribute('cx',x);c.setAttribute('cy',y);c.setAttribute('r',4);svg.append(c)}
  list.prepend(svg)}
function show(i,end){const e=list.querySelector(`[data-i="${CSS.escape(i)}"]`);if(end)scroll.scrollTop=scroll.scrollHeight;else e?.scrollIntoView({block:'nearest'})}

// ---- hands
function pick(i){if(joining){if(i===joining)endJoin();else toggle(joining,i);return}sel=sel===i?null:i;const top=()=>list.querySelector(`[data-i="${CSS.escape(i)}"]`).getBoundingClientRect().top,was=top();draw();scroll.scrollTop+=top()-was;if(sel)show(i)} // the tapped one stays under the thumb
list.onclick=e=>{const c=e.target.closest('article');if(e.target.closest('.acts,.name'))return;if(!c)return;if(String(getSelection())&&!getSelection().isCollapsed)return;pick(c.dataset.i)};
scroll.onclick=e=>{if(!e.target.closest('article,.name')&&sel){sel=null;draw()}};
$('writing').onsubmit=e=>{e.preventDefault();send();box.focus()};
$('send').onmousedown=e=>e.preventDefault(); // the phone keyboard stays open
box.oninput=()=>{typed=true;draft();if(!$('daily').hidden)$('daily').hidden=true};box.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!matchMedia('(pointer:coarse)').matches){e.preventDefault();send()}};
$('undo').onclick=undo;$('redo').onclick=redo;$('copyall').onclick=()=>copy(Data.plain(S),'All copied');$('done').onclick=endJoin;$('cancel').onclick=stopChange;
addEventListener('keydown',e=>{
  if($('places').open)return;
  if(e.key==='Escape'){if(find!==null){closeFind();draw()}else if(joining)endJoin();else if(changing)stopChange();else if(sel){sel=null;draw()}}
  else if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())&&(!e.target.matches('input,textarea')||e.target===box&&!box.value&&!typed)){e.preventDefault();e.shiftKey||e.key.toLowerCase()==='y'?redo():undo()}
  else if((e.key==='Enter'||e.key===' ')&&e.target.classList.contains('t')){e.preventDefault();const i=e.target.parentNode.dataset.i;pick(i);list.querySelector(`[data-i="${CSS.escape(i)}"] .t`)?.focus()}
  else if(e.key==='Delete'&&sel&&!e.target.matches('input,textarea'))remove(sel);
  else if(e.key.length===1&&e.key!==' '&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!joining&&!e.target.matches('input,textarea'))box.focus() // start typing, it lands in the box
  });
let wide=innerWidth;addEventListener('resize',()=>{if(innerWidth!==wide){wide=innerWidth;draft()}wires(Data.lines(S));if(document.activeElement===box&&!changing)scroll.scrollTop=scroll.scrollHeight});

// ---- phone and PC
const REPO=/^[\w.-]+\/[\w.-]+$/;let offer=null;
function useKey(k){key=k;localStorage.setItem('key',JSON.stringify(k));delete at.hub;places();sync().then(places)}
function places(){
  const p=$('placein');$('places').dataset.kind='places';p.replaceChildren();$('places').dataset.hub=at.hub;const close=button('Close',()=>$('places').close(),'main'),row=(...b)=>{const r=make('div','acts');r.append(...b);p.append(r)};
  p.append(make('h2','','Phone and PC'));
  if(offer){p.append(make('p','','Keep the sentences on this device together with this private store?'),make('p','store',offer.repo));const k=offer;row(button('Yes',()=>{offer=null;useKey(k)},'main'),button('No',()=>{offer=null;$('places').close()}));return}
  if(key){
    p.append(make('p','',at.hub==='ok'?'The same sentences on your phone and PC, kept in your private store:':at.hub?words[at.hub]+'.':'Looking.'),make('p','store',key.repo));
    if(LOCAL&&key.page&&at.hub==='ok'){const q=make('img','qr'),c=qrcode(0,'M');c.addData(key.page+'#'+new URLSearchParams({repo:key.repo,key:key.token}));c.make();q.src=c.createDataURL(5,20);q.alt='Square code for the phone';p.append(make('p','','Another device: point the phone camera at this. It is a key, so show it to nobody.'),q)}
    row(close,button('Take the key off this device',()=>{key=null;localStorage.removeItem('key');delete at.hub;places();say()}));return}
  p.append(make('p','',LOCAL?'Your sentences are in Documents, Sentences, on this PC only.':'Your sentences are on this device only. Scan the square code on your PC, or fill this in.'));
  const f=make('form'),a=make('input'),b=make('input'),m=make('p','bad');a.placeholder='name/store';a.value=LOCAL&&window.setup?.repo||'';a.setAttribute('aria-label','Store');b.placeholder='Key';b.type='password';b.autocomplete='off';b.setAttribute('aria-label','Key');const ok=make('button','main','Join');
  f.append(a,b,m,ok);f.onsubmit=e=>{e.preventDefault();if(!REPO.test(a.value.trim())||!b.value.trim()){m.textContent='Both are needed.';return}useKey({repo:a.value.trim(),token:b.value.trim(),page:window.setup?.page||(LOCAL?'':location.origin+location.pathname)})};
  p.append(f);row(button('Close',()=>$('places').close()))}
$('state').onclick=()=>{places();$('places').showModal()};$('places').onclick=e=>{if(e.target===$('places'))$('places').close()};$('places').onclose=()=>{offer=null;keepPanel()};
function link(){const h=new URLSearchParams(location.hash.slice(1)),r=h.get('repo'),k=h.get('key');if(!k)return;history.replaceState(null,'',location.pathname);if(!REPO.test(r||''))return;if(key&&key.repo===r&&key.token===k)return;offer={repo:r,token:k,page:location.origin+location.pathname};places();$('places').showModal()}
addEventListener('hashchange',link);
new ResizeObserver(()=>wires(Data.lines(S))).observe(list); // the box growing moves the sentences: the lines go with them

// ---- start
const d=read('draft',{});box.value=d.t||'';if(d.i&&S.cards[d.i]&&d.base){changing=d.i;base=d.base}
draw();draft();scroll.scrollTop=scroll.scrollHeight;document.fonts.ready.then(()=>{draft();wires(Data.lines(S))});
navigator.storage?.persist?.();if(!LOCAL&&'serviceWorker'in navigator)navigator.serviceWorker.register('sw.js');
if(LOCAL)fetch('/setup').then(r=>r.json()).then(x=>{window.setup=x;$('speak').hidden=!x.speak}).catch(()=>{}).finally(sync);else sync();
link();if(!matchMedia('(pointer:coarse)').matches)box.focus();

// ---- the names of the books, from a list on the PC, so that "Under" can suggest them; they travel with the names and notes
if(LOCAL)ask('/books').then(async r=>{let n=0;for(const t of r.ok?await r.json():[]){const b=t.trim();if(!b)continue;const id='l:'+hash(b);if(!X.cards[id]){X.cards[id]={t:b,c:0,u:'0',h:[]};n++}}if(n){keep();soon(0)}}).catch(()=>{});
if(LOCAL)ask('/quotes').then(async r=>{let n=0;for(const[b,l]of Object.entries(r.ok?await r.json():{}))l.forEach((x,i)=>{const id='q:'+hash(b.trim())+'-'+i,t=JSON.stringify(x),o=X.cards[id];if(!o||o.t!==t){X.cards[id]={t,c:0,u:stamp(),h:o?[...o.h,o.u]:[]};n++}});if(n){keep();draw();soon(0)}}).catch(()=>{});
if(LOCAL)ask('/booklinks').then(async r=>{let n=0;for(const[b,url]of Object.entries(r.ok?await r.json():{})){const id='u:'+hash(b.trim()),o=X.cards[id];if(!o||o.t!==url){X.cards[id]={t:url,c:0,u:stamp(),h:o?[...o.h,o.u]:[]};n++}}if(n){keep();draw();soon(0)}}).catch(()=>{});
