// Scoring engine, names, round robin, wins table and offline sync planning.
// The functions are cut out of prototype/index.html between their /*MARKERS*/.
import path from 'path';import {fileURLToPath} from 'url';
const PROTO=path.join(path.dirname(fileURLToPath(import.meta.url)),'../prototype/');
import fs from 'fs';import assert from 'assert';
const h=fs.readFileSync(PROTO+'index.html','utf8');
const src=h.split('/*ENGINE*/')[1].split('/*END*/')[0];
const {play,stake}=new Function(src+';return{play,stake}')();
const C={sets:3,games:6,tb:'all',tbTo:7,win2:true,deuce:0,final:'full',mtbTo:10};
const G=(...w)=>w.flatMap(x=>[x,x,x,x]),rep=(n,a)=>Array(n).fill(a).flat();
const A=(c,ev,f=0)=>play({...C,...c},f,ev);
let s=A({},[0,0,0,1,1,1,0]);assert.deepEqual([s.p,s.n],[[4,3],0]);
s=A({deuce:1},[0,0,0,1,1,1,0]);assert.deepEqual(s.g,[1,0]);
s=A({deuce:2},[0,0,0,1,1,1,0]);assert.deepEqual(s.g,[0,0]);
s=A({deuce:2},[0,0,0,1,1,1,0,1,1]);assert.deepEqual(s.g,[0,1]);
s=A({deuce:2},[0,0,0,1,1,1,0,0]);assert.deepEqual(s.g,[1,0]);
// server alternation + tb
s=A({},G(0));assert.equal(s.server,1);
const six=G(...rep(6,[0,1]));s=A({},six);assert.equal(s.kind,'tb');assert.equal(s.server,0);
const seq=[];for(let i=0;i<6;i++)seq.push(A({},[...six,...[0,1,0,1,0,1].slice(0,i)]).server);assert.deepEqual(seq,[0,1,1,0,0,1]);
s=A({},[...six,...rep(7,[0])]);assert.deepEqual(s.sets[0].g,[7,6]);assert.equal(s.server,1);
s=A({},[...six,...rep(6,[0,1]),0]);assert.equal(s.sets.length,0);
s=A({win2:false},[...six,...rep(6,[0,1]),0]);assert.equal(s.sets.length,1);
// first to 5
s=A({games:5,tb:'last',sets:1},G(...rep(4,[0,1])));assert.equal(s.kind,'tb');
s=A({games:5,tb:'last',sets:1},[...G(...rep(4,[0,1])),...rep(7,[1])]);assert(s.over&&s.winner===1);assert.deepEqual(s.sets[0].g,[4,5]);
s=A({games:5,tb:'sudden',sets:1},G(...rep(4,[0,1]),0));assert(s.over);
s=A({games:5,tb:'adv',sets:1},G(...rep(5,[0,1]),0));assert(!s.over);
s=A({games:5,tb:'adv',sets:1},G(...rep(5,[0,1]),0,0));assert(s.over);
// sets count
const st=w=>G(...rep(6,[w]));
for(const n of[1,3,5]){const k=Math.ceil(n/2);assert(!A({sets:n},rep(k,st(0)).slice(0,-1)).over);assert(A({sets:n},rep(k,st(0))).over);
 const c={...C,sets:n};assert.deepEqual(stake(c,0,rep(k,st(0)).slice(0,-1)).match,[0])}
// match tiebreak
s=A({final:'mtb'},[...st(0),...st(1)]);assert.equal(s.kind,'mtb');
s=A({final:'mtb'},[...st(0),...st(1),...rep(10,[1])]);assert(s.over&&s.winner===1);
// both match point on sudden death
assert.deepEqual(stake({...C,sets:1,deuce:1,tb:'sudden'},0,[...G(...rep(5,[0,1])),0,0,0,1,1,1]).match,[0,1]);
const cut=(a,b)=>h.split(a)[1].split(b)[0];
const {labels,ids}=new Function(cut('/*NAMES*/','/*ENDNAMES*/')+';return{labels,ids}')();
const p=(first,last,nick)=>({first,last,nick});
assert.deepEqual(labels([p('Ana','Reyes'),p('Bea','Santos')]),['Ana','Bea']);
assert.deepEqual(labels([p('Ana','Reyes'),p('Ana','Dela Cruz')]),['Ana R','Ana DC']);
assert.deepEqual(labels([p('Ana','Reyes'),p('Ana','Ramos')]),['Ana 1','Ana 2']);
assert.deepEqual(labels([p('Ana','Reyes'),p('Carlo','Tan'),p('Ana','Ramos'),p('Ana','Dela Cruz')]),['Ana 1','Carlo','Ana 2','Ana DC']);
assert.deepEqual(labels([p('Maria Cristina','Lopez','Cris'),p('Juan Miguel','Bautista')]),['Cris','Juan Mi']);
const {roundRobin,table}=new Function('ids',cut('/*TOURNEY*/','/*ENDTOURNEY*/')+';return{roundRobin,table}')(ids);
for(const n of[2,3,4,5,6,7,8]){const x=[...Array(n)].map((_,i)=>n%2?'p'+i:['p'+i,'q'+i]),r=roundRobin(x),k=new Set(r.filter(x=>x.b).map(x=>[x.a,x.b].map(String).sort().join('|')));assert.equal(k.size,n*(n-1)/2);assert.equal(r.filter(x=>!x.b).length,n%2?n:0);assert(r.every(x=>x.a))}
const W=(a,b,winner,sets=[],type='played')=>({a,b,winner,sets,type,status:'done'});
let T=table([W('a','b',1,[{g:[4,6]}]),W('a','c',0,[{g:[6,0]}]),W('b','c',1,[],'walkover'),W('c',null,0,[],'bye')]);
assert.deepEqual(T.map(x=>[x.p[0],x.w,x.l]),[['c',2,1],['b',1,1],['a',1,1]]);
T=table([W(['a','b'],['c','d'],0,[{g:[6,2]}]),W(['e','f'],['a','b'],1,[{g:[2,6]}])]);assert.deepEqual([T[0].p,T[0].w,T.length],[['a','b'],2,3]);
T=table([W(['a','b'],['c','d'],0,[{g:[6,2]}]),W(['a','c'],['b','d'],0,[{g:[6,2]}])]);assert.deepEqual([T[0].p,T[0].w,T.length],[['a'],2,4]);
// doubles serving order A1 B1 A2 B2
const who=ev=>{const s=play(C,0,ev);return s.server+'-'+Math.floor(s.turn/2)%2};
assert.deepEqual([0,1,2,3,4].map(n=>who(G(...Array(n).fill(0).map((_,i)=>i%2)))),['0-0','1-0','0-1','1-1','0-0']);
// sync planning
const {plan,canon,merge}=new Function(cut('/*SYNC*/','/*ENDSYNC*/')+';return{plan,canon,merge}')();
assert.equal(canon({b:1,a:{d:1,c:2}}),canon({a:{c:2,d:1},b:1}));
assert.deepEqual(merge({a:{x:1},by:{dev:1}},{a:{y:2},by:null}),{a:{x:1,y:2},by:null});
let q=plan({k:{v:1},l:{v:2},n:{v:9},c:{v:2},m:{v:3,rev:5,by:{dev:'me'}}},{k:{v:1},l:{v:1},x:{v:1},c:{v:1},m:{v:1}},{k:{v:7},l:{v:1},x:{v:1},c:{v:3},z:{v:4},m:{v:2,rev:4,by:{dev:'me'}}},'me');
assert.deepEqual([q.push.sort(),q.take.sort(),q.clash],[['l','m','n','x'],['k','z'],['c']]);
q=plan({c:{v:2}},{c:{v:1}},{c:{v:3}},'me',{c:'here'});assert.deepEqual(q.push,['c']);q=plan({c:{v:2}},{c:{v:1}},{c:{v:3}},'me',{c:'server'});assert.deepEqual(q.take,['c']);
console.log('logic: all ok');
