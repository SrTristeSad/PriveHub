import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseEnv} from 'node:util';
import {SERVICES,DB_SERVICES,GROUPS,PORTS,plan,envText,bootstrapSql,livekitYaml,childEnvironment} from '../manager/config.mjs';
const templates=Object.fromEntries(SERVICES.map(name=>[name,parseEnv(readFileSync(new URL('../services/'+name+'/.env.example',import.meta.url),'utf8'))]));
function generator(){let n=0;return ()=> (++n).toString(16).padStart(64,'0');}
function fresh(){return plan(templates,{},generator()).config;}
test('generates all services with correct keys, unique ports and SQL accounts',()=>{
 const {config,created}=plan(templates,{},generator());
 assert.equal(created.length,10);assert.equal(DB_SERVICES.length,9);
 const keys=[];
 for(const group of Object.values(GROUPS)){const values=group.map(([s,k])=>config[s][k]);assert.equal(new Set(values).size,1);assert.match(values[0],/^[a-f0-9]{64}$/);keys.push(values[0]);}
 assert.equal(new Set(keys).size,keys.length);
 assert.equal(new Set(DB_SERVICES.map(s=>config[s].DB_PASSWORD)).size,9);
 assert.equal(new Set(DB_SERVICES.map(s=>config[s].DB_NAME)).size,9);
 for(const s of SERVICES){assert.equal(Number(config[s].PORT),PORTS[s]);assert.deepEqual(parseEnv(envText(config[s])),config[s]);}
 assert.equal(config.wallet.WALLET_MODE,'TEST');assert.equal(config.realtime.REALTIME_MODE,'TEST');
});
test('preserves existing configurations and rejects incomplete, conflicting or duplicate ports',()=>{
 const config=fresh();
 const existing=structuredClone(config);
 const result=plan(templates,existing,generator());
 assert.deepEqual(result.config,config);assert.equal(result.created.length,0);assert.deepEqual(existing,config);
 const conflict=structuredClone(config);conflict.channels.CONTENT_KEY='f'.repeat(64);
 assert.throws(()=>plan(templates,conflict,generator()),/Chaves divergentes/);
 const missing=structuredClone(config);delete missing.content.MEDIA_KEY;
 assert.throws(()=>plan(templates,missing,generator()),/campo ausente MEDIA_KEY/);
 const duplicate=structuredClone(config);duplicate.content.PORT=duplicate.channels.PORT;
 assert.throws(()=>plan(templates,duplicate,generator()),/porta inválida ou repetida/);
 const remote=structuredClone(config);remote.gateway.IDENTITY_URL='https://identity.example.com';
 assert.throws(()=>plan(templates,remote,generator()),/gerenciador local/);
});
test('bootstrap SQL and LiveKit config are local, non destructive and use actual generated credentials',()=>{
 const config=fresh(),sql=bootstrapSql(config),yaml=livekitYaml(config.realtime);
 assert.equal((sql.match(/CREATE DATABASE IF NOT EXISTS/g)??[]).length,9);
 assert.equal((sql.match(/CREATE USER IF NOT EXISTS/g)??[]).length,9);
 assert.equal((sql.match(/GRANT ALL PRIVILEGES/g)??[]).length,9);
 assert.equal(/DROP |ALTER USER|GRANT.* ON \*\.\*/i.test(sql),false);
 assert.ok(sql.includes(config.identity.DB_PASSWORD));
 assert.ok(yaml.includes('auto_create: false'));assert.ok(yaml.includes('127.0.0.1'));assert.ok(yaml.includes(config.realtime.LIVEKIT_API_SECRET));
 const custom=structuredClone(config);custom.identity.DB_HOST='db.example.com';assert.equal(bootstrapSql(custom),null);
 assert.equal(livekitYaml({...config.realtime,LIVEKIT_PUBLIC_URL:'wss://media.example.com'}),null);
});
test('child environment strips stale service config but preserves OS variables',()=>{
 const clean=childEnvironment({PATH:'example',DB_PASSWORD:'wrong',INTERNAL_KEY:'wrong',PORT:'99',NODE_OPTIONS:'--inspect',NODE_PATH:'wrong'},fresh());
 assert.deepEqual(clean,{PATH:'example'});
 assert.throws(()=>envText({BAD:'first\nsecond'}),/não serializável/);
});
