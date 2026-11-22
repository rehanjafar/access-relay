import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('reports suspend directions, publication requires authority and rejects stale approvals', async () => {
  const dir=await mkdtemp(join(tmpdir(),'access-relay-'));
  process.env.DATA_DIR=dir;
  delete process.env.ALTER_API_KEY;
  delete process.env.HOST;
  try {
    const {handle}=await import('./api.mjs');
    const get=path=>handle({method:'GET',headers:{}},'/api/'+path,{});
    const post=(path,body,role)=>handle({method:'POST',headers:{'x-demo-role':role}},'/api/'+path,body);
    assert.equal((await get('state'))[1].publicRoute.name,'North concourse');
    assert.equal((await post('report',{route:'north',description:'Out of service'}))[0],201);
    const [, first]=await get('state');
    assert.equal(first.publicRoute,null);
    const replacement={route:'east',revision:first.revision,checked:true};
    assert.equal((await post('publish',replacement,'volunteer'))[0],403);
    await post('report',{route:'north',description:'Second independent report'});
    assert.equal((await post('publish',replacement,'coordinator'))[0],409);
    const [, second]=await get('state');
    assert.equal((await post('publish',{...replacement,revision:second.revision,route:'north'},'coordinator'))[0],409);
    assert.equal((await post('publish',{...replacement,revision:second.revision},'coordinator'))[0],200);
    const [, published]=await get('state');
    assert.equal(published.publicRoute.name,'East gallery');
    assert.ok(published.publishedAt);
    assert.equal((await post('alter-publish',replacement,'coordinator'))[0],403);
    await post('report',{route:'east',description:'East door is blocked'});
    assert.equal((await get('state'))[1].publicRoute,null);
  } finally { await rm(dir,{recursive:true,force:true}); }
});
