// Ratings and match-making: rules, brute-force check of the pairing, fallback, and a simulation.
import path from 'path';import {fileURLToPath} from 'url';
const PROTO=path.join(path.dirname(fileURLToPath(import.meta.url)),'../prototype/');
import fs from 'fs';import assert from 'assert';
(0,eval)(fs.readFileSync(PROTO+'matchmaking.js','utf8'));const M=globalThis.Matchmaking;
const W=(a,b,winner,g=[6,3],o={})=>({a,b,winner,type:'played',status:'done',sets:[{g:winner?[g[1],g[0]]:g}],at:1,...o});
const P=(id,level)=>({id,level});let ps=[P('a','intermediate'),P('b','intermediate'),P('n','newbie'),P('v','advanced')];
let r=M.rate(ps,[W('a','b',0)]);assert(r.a.rating>1500&&r.b.rating<1500&&Math.abs(r.a.rating+r.b.rating-3000)<1e-6&&r.a.rd<180);
const up=(h,id='a')=>M.rate(ps,h)[id].rating;
assert(up([W('a','b',0,[6,0])])>up([W('a','b',0,[7,6])]),'margin');
assert(up([W('a','v',0)])-1500>up([W('a','n',0)])-1500,'upset');assert(up([W('a','n',0,[7,6])])>1500,'win never lowers');
assert(up([W('a','b',0,[6,3],{type:'retired'})])<up([W('a','b',0)]));
for(const t of['walkover','default','bye','cancelled'])assert.equal(up([W('a','b',0,[6,3],{type:t})]),1500);
assert(Math.abs(up([W(['a','n'],['b','v'],0)])-1500)<Math.abs(up([W('a','b',0)])-1500)*1.2);
const far=M.rate(ps,[W('a','b',0),W('a','b',0,[6,3],{at:1+400*864e5})]),near=M.rate(ps,[W('a','b',0),W('a','b',0,[6,3],{at:2})]);assert(far.a.rd>near.a.rd);
// optimum vs brute force
const mk=(n,kind,seed)=>{let s=seed;const R=()=>(s=(s*16807)%2147483647)/2147483647;const players=[...Array(n)].map((_,i)=>({id:'p'+String(i).padStart(2,'0'),level:Object.keys(M.LEVELS)[Math.floor(R()*4)]}));
 const cur=[];for(let k=0;k<n;k++){const x=Math.floor(R()*n),y=(x+1+Math.floor(R()*(n-1)))%n;cur.push({...W(players[x].id,players[y].id,R()<.5?0:1),round:1+k%2})}return M.buildInput({kind,round:3,players,current:cur,past:[]})};
const perms=(a)=>a.length<2?[a]:a.flatMap((x,i)=>perms([...a.slice(0,i),...a.slice(i+1)]).map(p=>[x,...p]));
let hit=0,N=0;for(let sd=1;sd<=25;sd++)for(const[n,k]of[[6,'singles'],[7,'singles'],[8,'singles'],[8,'doubles'],[5,'doubles']]){
 const inp=mk(n,k,sd*97),b=M.strategies.balanced(inp);assert.equal(M.validate(inp,b),null);
 // exact: DP over subsets, using the cost of one-match inputs
 const id=inp.players.map(p=>p.id),t=k==='doubles'?2:1,sz=2*t,memo=new Map();
 const src=fs.readFileSync(PROTO+'matchmaking.js','utf8').replace('root.Matchmaking = {','root.MMC = costs; root.Matchmaking = {');globalThis.MMC||(0,eval)(src);const C=globalThis.MMC(inp);
 const best=(left,by)=>{if(!left.length)return 0;const key=left.join()+by;if(memo.has(key))return memo.get(key);let m=Infinity;const[x,...rest]=left;if(by)m=C.bye(x)+best(rest,by-1);
  if(t===1)rest.forEach((y,i)=>{m=Math.min(m,C.match([x],[y])+(rest.length-1>=by?best(rest.filter((_,j)=>j!==i),by):Infinity))});
  else for(let i=0;i<rest.length;i++)for(let j=i+1;j<rest.length;j++)for(let q=j+1;q<rest.length;q++){const T=[rest[i],rest[j],rest[q]],R=rest.filter(z=>!T.includes(z));if(R.length<by)continue;const z=best(R,by);m=Math.min(m,C.match([x,T[0]],[T[1],T[2]])+z,C.match([x,T[1]],[T[0],T[2]])+z,C.match([x,T[2]],[T[0],T[1]])+z)}
  memo.set(key,m);return m};
 const e=best(id,n%sz);N++;if(b.cost<=e+1e-6)hit++;else assert(b.cost<e+1.5,`${n} ${k} ${b.cost} ${e}`)}
console.log(`optimal in ${hit}/${N}`);
// validate + fallback
const inp=mk(6,'singles',5);M.strategies.bad=async()=>({matches:[{a:['p00'],b:['p00']}],byes:[]});M.strategies.boom=async()=>{throw 1};
for(const s of['bad','boom','nope'])assert.equal((await M.run(inp,s)).by,'balanced');
M.strategies.ok=async i=>{const x=i.players.map(p=>p.id);return{matches:[[0,1],[2,3],[4,5]].map(([a,b])=>({a:[x[a]],b:[x[b]]})),byes:[]}};assert.equal((await M.run(inp,'ok')).by,'ok');
// simulation: hidden skill, some wrong self-reported levels, two tournaments
const corr=(x,y)=>{const rk=a=>a.map(v=>a.filter(w=>w<v).length),p=rk(x),q=rk(y),n=x.length;return 1-6*p.reduce((s,v,i)=>s+(v-q[i])**2,0)/(n*(n*n-1))};
for(const kind of['singles','doubles']){let c0=0,c1=0,c2=0,gapB=[0,0,0],rem=0,byeSpread=0,S=60;
 for(let sd=1;sd<=S;sd++){let s=sd*7717;const R=()=>(s=(s*16807)%2147483647)/2147483647;const lv=Object.keys(M.LEVELS);
  const players=[...Array(13)].map((_,i)=>{const k=Math.floor(R()*4);const shift=R()<.3?(R()<.5?-1:1):0;return{id:'p'+i,level:lv[k],true:1000+250*Math.max(0,Math.min(3,k+shift))+(R()-.5)*200}});
  const T=i=>players.find(p=>p.id===i).true,all=[];const play=(rounds,past,day)=>{const cur=[];for(let rd=1;rd<=rounds;rd++){const inp=M.buildInput({kind,round:rd,players,current:cur,past}),o=M.strategies.balanced(inp);
    if(!past.length)gapB[rd===1?0:rd===rounds?1:2]+=o.matches.reduce((z,m)=>z+Math.abs(m.a.reduce((q,i)=>q+T(i),0)-m.b.reduce((q,i)=>q+T(i),0))/m.a.length,0)/o.matches.length;
    for(const m of o.matches){const A=m.a.reduce((q,i)=>q+T(i),0)/m.a.length,B=m.b.reduce((q,i)=>q+T(i),0)/m.b.length,pg=1/(1+10**(-(A-B)/900));let g=[0,0];while(Math.max(...g)<6)g[R()<pg?0:1]++;if(cur.some(c=>kind==='singles'&&c.a+''+c.b===m.a+''+m.b))rem++;cur.push({...m,winner:g[0]>g[1]?0:1,sets:[{g}],type:'played',status:'done',round:rd,at:day*864e5+rd})}
    o.byes.forEach(i=>cur.push({a:[i],b:null,type:'bye',status:'done',winner:0,round:rd}))}
   const bc=players.map(p=>cur.filter(m=>m.type==='bye'&&m.a[0]===p.id).length);byeSpread=Math.max(byeSpread,Math.max(...bc)-Math.min(...bc));return cur};
  const tr=players.map(p=>p.true),est=h=>{const r=M.rate(players,h);return players.map(p=>r[p.id].rating)};
  const t1=play(6,[],1),t2=play(6,t1,30);c0+=corr(est([]),tr)/S;c1+=corr(est(t1),tr)/S;c2+=corr(est([...t1,...t2]),tr)/S}
 console.log(kind,'rank match with true skill: levels',c0.toFixed(2),'after 1 tournament',c1.toFixed(2),'after 2',c2.toFixed(2),'| skill gap round 1',(gapB[0]/S|0),'round 6',(gapB[1]/S|0),'| bye spread',byeSpread)}
const t0=Date.now();M.strategies.balanced(mk(64,'doubles',3));console.log('64 players ms',Date.now()-t0);
