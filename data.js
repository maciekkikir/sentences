'use strict';
/* The thoughts, and how two devices put theirs together.
   Every sentence and every connection carries a stamp (time + device). Putting two copies together keeps
   the newer of each. If the same sentence was changed on both devices at once, both texts are kept.
   card: {t text, c made at, u stamp, h stamps it has replaced, d 1 = removed}
   link: "a>b": {u stamp, d 1 = taken away}                                                         */
const Data=(()=>{
const empty=()=>({v:2,cards:{},links:{}});
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const fix=u=>/^1[\d.]{14}/.test(u)?'00x'+u:u; // stamps from the first hours could grow too long; they count as old
function clean(x){ // never trust what comes from outside
  const o=empty();if(!x||typeof x!=='object')return o;
  for(const[i,c]of Object.entries(x.cards||{}))if(i!=='__proto__'&&c&&typeof c.t==='string'&&typeof c.u==='string'){const k={t:c.t,c:+c.c||0,u:fix(c.u),h:Array.isArray(c.h)?c.h.filter(s=>typeof s==='string').map(fix):[]};if(c.d)k.d=1;o.cards[i]=k}
  for(const[i,l]of Object.entries(x.links||{}))if(i.includes('>')&&l&&typeof l.u==='string')o.links[i]=l.d?{u:fix(l.u),d:1}:{u:fix(l.u),...(typeof l.m==='string'?{m:fix(l.m)}:{})};
  return o}
const past=(...l)=>[...new Set(l.flat())].sort().slice(-80);
const same=(a,b)=>a.t===b.t&&!a.d===!b.d;
function putCard(o,i,b){
  const a=own(o.cards,i)?o.cards[i]:null;
  if(!a){o.cards[i]=b;return}
  if(a.u===b.u){o.cards[i]={...a,h:past(a.h,b.h)};return}
  const aOld=b.h.includes(a.u),bOld=a.h.includes(b.u);
  let win=a.u>b.u?a:b,lose=win===a?b:a;
  if(aOld&&!bOld){win=b;lose=a}else if(bOld&&!aOld){win=a;lose=b}
  else if(!same(a,b)&&!(aOld&&bOld)){            // changed on both at once
    if(win.d){[win,lose]=[lose,win]}             // a change beats a removal
    if(!lose.d)putCard(o,i+'~'+lose.u,{t:lose.t,c:lose.c,u:lose.u,h:[]})} // keep the other text too
  o.cards[i]={...win,h:past(a.h,b.h,lose.u).filter(s=>s!==win.u)}}
function merge(a,b){
  const o={v:2,cards:{...a.cards},links:{...a.links}};
  for(const i of Object.keys(b.cards).sort())putCard(o,i,b.cards[i]);
  for(const[i,l]of Object.entries(b.links))if(!own(o.links,i)||l.u>o.links[i].u)o.links[i]=l;
  return o}
// the same thoughts always give the same text, so copies can be compared
function text(o){const s=x=>Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]]));
  const cards={};for(const k of Object.keys(o.cards).sort()){const c=o.cards[k];cards[k]={t:c.t,c:c.c,u:c.u,h:c.h,...(c.d?{d:1}:{})}}
  const links={};for(const k of Object.keys(o.links).sort())links[k]=s(o.links[k]);
  return JSON.stringify({v:2,cards,links},null,1)}
function fromOld(v){ // version 1: {cards:[{id,t,x,y}],lines:[[a,b]]}
  const o=empty();if(!v||!Array.isArray(v.cards))return o;
  v.cards.forEach((c,n)=>{if(c&&c.id&&typeof c.t==='string')o.cards[c.id]={t:c.t,c:n+1,u:'0',h:[]}});
  for(const l of v.lines||[])o.links[l[0]+'>'+l[1]]={u:'0'};return o}
// ---- looking at them
const since=l=>l.m||l.u;
const live=o=>Object.keys(o.cards).filter(i=>!o.cards[i].d).sort((a,b)=>o.cards[a].c-o.cards[b].c||(a<b?-1:1));
const lines=o=>Object.keys(o.links).filter(k=>!o.links[k].d).sort((a,b)=>since(o.links[a])<since(o.links[b])?-1:since(o.links[a])>since(o.links[b])?1:a<b?-1:1).map(k=>k.split('>')).filter(([a,b])=>a!==b&&[a,b].every(i=>own(o.cards,i)&&!o.cards[i].d));
function groups(o){ // connected sentences together, in the order of their connections; a group stands where its newest sentence is
  const ids=live(o),ls=lines(o),near=new Map(ids.map(i=>[i,[]])),next=new Map(ids.map(i=>[i,[]])),into=new Map(ids.map(i=>[i,0]));
  for(const[a,b]of ls){near.get(a).push(b);near.get(b).push(a);next.get(a).push(b);into.set(b,into.get(b)+1)}
  const seen=new Set(),out=[];
  for(const i of ids){if(seen.has(i))continue;
    const g=new Set([i]),q=[i];while(q.length)for(const n of near.get(q.pop()))if(!g.has(n)){g.add(n);q.push(n)}
    g.forEach(n=>seen.add(n));const members=ids.filter(n=>g.has(n)),done=new Set(),order=[];
    const walk=s=>{const st=[s];while(st.length){const n=st.pop();if(done.has(n))continue;done.add(n);order.push(n);const nx=next.get(n);for(const m of nx)into.set(m,into.get(m)-1);for(const m of[...nx].reverse())if(into.get(m)<=0)st.push(m)}};
    for(const n of members)if(!done.has(n)&&!into.get(n))walk(n);for(const n of members)if(!done.has(n))walk(n);
    out.push({ids:order,at:o.cards[members.at(-1)].c})}
  return out.sort((a,b)=>a.at-b.at)}
const plain=o=>groups(o).map(g=>g.ids.map(i=>o.cards[i].t).join('\n')).join('\n\n');
const top=o=>[...Object.values(o.cards),...Object.values(o.links)].reduce((m,x)=>Math.max(m,parseInt(x.u.slice(0,14),10)||0),0);
return{empty,clean,merge,text,fromOld,live,lines,groups,plain,top}})();
if(typeof module!=='undefined')module.exports=Data;
