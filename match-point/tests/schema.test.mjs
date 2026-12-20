// Reference check script for 0001_init.sql on embedded Postgres (PGlite).
// Optional manual run: npm install @electric-sql/pglite && node tests/schema.test.mjs
import {PGlite} from '@electric-sql/pglite';import fs from 'fs';import assert from 'assert';import path from 'path';import {fileURLToPath} from 'url';
const SQL=path.join(path.dirname(fileURLToPath(import.meta.url)),'../supabase/migrations/0001_init.sql');
const db=new PGlite();
await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.uid',true),'')::uuid$$;grant usage on schema auth to authenticated,anon;
create schema realtime;create table realtime.messages(id int);create function realtime.topic() returns text language sql as $$select current_setting('app.topic',true)$$;create table realtime.log(topic text,new_row jsonb);create function realtime.broadcast_changes(t text,e text,o text,tn text,ts text,n record,ol record,l text default 'ROW') returns void language plpgsql as $$begin insert into realtime.log values(t,to_jsonb(n));end$$;`);
await db.exec(fs.readFileSync(SQL,'utf8'));
await db.exec('grant all on all tables in schema public to authenticated');
const u=n=>`00000000-0000-0000-0000-0000000000${n}`;
const as=async(uid,q)=>{await db.exec(`select set_config('app.uid','${uid}',false);set role authenticated`);try{return(await db.query(q)).rows}finally{await db.exec('reset role')}};
const no=(p,m)=>assert.rejects(p,e=>e.message.includes(m)||assert.fail(e.message));
await db.exec(`insert into auth.users values('${u('01')}'),('${u('02')}'),('${u('03')}'),('${u('04')}')`);
// Club A + standalone tournament + Club B isolation
await as(u('01'),`insert into clubs(id,slug,name) values('${u('c1')}','club-a','Club A')`);
await as(u('04'),`insert into clubs(id,slug,name) values('${u('c2')}','club-b','Club B')`);
await as(u('01'),`insert into players(id,club_id,first_name,last_name) values('${u('a1')}','${u('c1')}','Ana','Reyes'),('${u('a2')}','${u('c1')}','Bea','Santos'),('${u('a3')}','${u('c1')}','Cris','Lopez'),('${u('a4')}','${u('c1')}','Dan','Dela Cruz')`);
await as(u('01'),`insert into tournaments(id,club_id,slug,name,format) values('${u('f1')}','${u('c1')}','sat','Sat','{"sets":1}')`);
await as(u('01'),`insert into tournaments(id,club_id,slug,name,format) values('${u('f2')}',null,'solo','Solo','{"sets":1}')`);
// PIN join for anonymous scorer u('02')
await as(u('01'),`select * from set_tournament_pin('${u('f1')}','4829')`);
await no(as(u('02'),`select * from join_tournament_with_pin('sat','0000')`),'invalid_pin');
await as(u('02'),`select * from join_tournament_with_pin('sat','4829')`);
// Matches in Club A tournament
await as(u('01'),`insert into matches(id,tournament_id,position,round,a1,b1) values('${u('b1')}','${u('f1')}',1,1,'${u('a1')}','${u('a2')}'),('${u('b2')}','${u('f1')}',2,1,'${u('a1')}','${u('a3')}'),('${u('b4')}','${u('f1')}',4,1,'${u('a3')}','${u('a4')}')`);
await as(u('01'),`insert into matches(id,tournament_id,position,a1,status,outcome,winner) values('${u('b3')}','${u('f1')}',3,'${u('a4')}','done','bye',0)`);
const S=u('02'),start=(m,d)=>`select * from start_match('${u(m)}','${d}',0::smallint,'{0,1}','f',1)`,save=(m,d,r,p,w='null')=>`select * from save_score('${u(m)}','${d}',${r},'${p}','f','[]',${w}::smallint)`;
assert.equal((await as(S,start('b1','dev-secret-A')))[0].status,'ongoing');
await no(as(S,start('b1','dev-secret-B')),'already_started');
await no(as(S,start('b2','dev-secret-B')),'player_busy');
assert.equal((await as(S,start('b4','dev-secret-B')))[0].status,'ongoing');
// Stranger u('03') and other club owner u('04') cannot see or start Club A matches
assert.equal((await as(u('03'),'select * from matches')).length,0);
assert.equal((await as(u('04'),'select * from matches')).length,0);
await no(as(u('03'),start('b2','dev-secret-C')),'not_allowed');
// Scoring, rapid undo from done -> release_match, close_match relinquishes lock, walkover + audit log
assert.equal((await as(S,save('b1','dev-secret-A',5,'0110')))[0].points,'0110');
assert.equal((await as(S,save('b1','dev-secret-A',6,'01100',0)))[0].status,'done');
assert.equal((await as(S,`select * from release_match('${u('b4')}','dev-secret-B',3)`))[0].status,'ready');
assert.equal((await as(S,`select * from record_walkover('${u('b4')}',1::smallint,4)`))[0].outcome,'walkover');
await as(S,`select * from close_match('${u('b1')}','dev-secret-A')`);
await no(as(S,save('b1','dev-secret-A',7,'0110')),'not_holder');
// Offline lock blocks round edits from other devices
await as(u('01'),`select * from set_offline_checkout('${u('f1')}','offline-super',true)`);
await no(as(u('01'),`select * from create_round('${u('f1')}',2,'[]'::jsonb,'other-dev')`),'tournament_offline_locked');
await as(u('01'),`select * from set_offline_checkout('${u('f1')}','offline-super',false)`);
// Public endpoint strips last_name & level; broadcast hashes device_id; match_edits captured walkover
const pub=(await db.query(`set role anon;select get_public_tournament('sat') as p;reset role`))[1].rows[0].p;
assert.equal(pub.players.find(p=>p.first_name==='Dan').last_initials,'DC');
assert(!('last_name' in pub.players[0])&&!('level' in pub.players[0]));
const bc=(await db.query(`select new_row from realtime.log where new_row ? 'device_id' and new_row->>'device_id' is not null limit 1`)).rows[0].new_row;
assert.notEqual(bc.device_id,'dev-secret-A');
assert((await as(S,`select * from match_edits where match_id='${u('b4')}' and action='walkover'`)).length===1);
// Duplicate player check constraint
await no(as(u('01'),`insert into matches(tournament_id,position,a1,b1) values('${u('f1')}',9,'${u('a1')}','${u('a1')}')`),'check');
console.log('schema ok');
