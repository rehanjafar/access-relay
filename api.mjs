import { mkdirSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { timingSafeEqual } from 'node:crypto';
import { resolve } from 'node:path';

const dir = resolve(process.env.DATA_DIR || '.data');
const file = resolve(dir, 'state.json');
const mode = process.env.ALTER_API_KEY ? 'alter' : 'local-demo';
const localRehearsal = new Set(['127.0.0.1', '::1', 'localhost']).has(process.env.HOST || '127.0.0.1');
const routes = {
  north: { name:'North concourse', steps:['Enter through the main doors','Take the north elevator to Level 2','Follow the blue signs to River Hall'] },
  east: { name:'East gallery', steps:['Enter through the east doors next to the information desk','Take the east elevator to Level 2','Follow the yellow signs to River Hall'] }
};
const initial = () => ({revision:0, route:'north', publishedAt:null, reports:[], history:[]});
const read = () => existsSync(file) ? JSON.parse(readFileSync(file,'utf8')) : initial();
function save(state) {
  mkdirSync(dir,{recursive:true});
  writeFileSync(file+'.tmp', JSON.stringify(state),{mode:0o600});
  renameSync(file+'.tmp',file);
}
function matches(actual, expected) {
  if (!expected || typeof actual !== 'string') return false;
  const a=Buffer.from(actual), b=Buffer.from(expected);
  return a.length===b.length && timingSafeEqual(a,b);
}
function view(state) {
  const affected = state.reports.some(report => report.route === state.route && !report.closed);
  return {...state, mode, localRehearsal: mode === 'local-demo' && localRehearsal, routes, publicRoute:affected ? null : routes[state.route], affected};
}
const bad = (status,error) => [status,{ok:false,error}];
function publish(body, authority) {
  const state=read();
  if (body.revision !== state.revision) return bad(409,'The incident changed while you were reviewing it. Refresh and verify again.');
  if (!Object.hasOwn(routes,body.route)) return bad(400,'Choose a route from the venue map.');
  if (body.checked !== true) return bad(400,'Confirm that you verified the replacement route.');
  const active = state.reports.filter(report => !report.closed);
  if (!active.length) return bad(409,'There is no pending incident.');
  if (active.some(report => report.route === body.route)) {
    return bad(409,'The replacement has an unresolved report. Choose the other route or verify conditions in person.');
  }
  const at = new Date().toISOString();
  state.route=body.route;
  state.publishedAt=at;
  state.revision++;
  state.reports=state.reports.map(report=>({...report,closed:true}));
  state.history.unshift({action:'Published '+routes[body.route].name, at, authority});
  save(state);
  return [200,{ok:true,state:view(state)}];
}
async function requestApproval(req,body) {
  if (!process.env.ALTER_TARGET_URL || !process.env.ALTER_GRANT_ID || !process.env.ALTER_PROVIDER_SECRET || !process.env.COORDINATOR_TOKEN) {
    return bad(503,'Configure the Alter grant, provider credential, callback URL, and coordinator token.');
  }
  if (!matches(req.headers['x-coordinator-token'],process.env.COORDINATOR_TOKEN)) return bad(403,'Coordinator authorization is required.');
  const { App, HttpMethod } = await import('@alter-ai/alter-sdk');
  const app = new App({apiKey:process.env.ALTER_API_KEY});
  try {
    const response = await app.proxyRequest({
      method:HttpMethod.POST,url:process.env.ALTER_TARGET_URL,grantId:process.env.ALTER_GRANT_ID,
      json:{route:body.route,revision:body.revision,checked:body.checked}
    });
    if ('status' in response && Array.isArray(response.gates)) {
      return [202,{ok:true,pending:true,gates:response.gates.map(gate=>gate.approvalUrl).filter(Boolean)}];
    }
    return [response.status_code ?? response.statusCode, await response.bodyJson()];
  } catch { return bad(502,'Alter did not complete the request. Check the grant, policy and provider configuration.'); }
  finally { await app.close(); }
}
export async function handle(req,path,body) {
  if (req.method==='GET' && path==='/api/alter-check') {
    return matches(req.headers['x-api-key'],process.env.ALTER_PROVIDER_SECRET) ? [200,{ok:true}] : bad(403,'Invalid provider credential.');
  }
  if (req.method==='GET' && path==='/api/openapi.json') return [200,{openapi:'3.0.3',info:{title:'Access Relay',version:'1.0.0'},paths:{'/api/alter-publish':{post:{operationId:'publish_route',responses:{200:{description:'Route published'},409:{description:'Incident changed'}}}}}}];
  if (req.method==='GET' && path==='/api/state') return [200,view(read())];
  if (req.method!=='POST') return bad(404,'Unknown operation.');
  if (path==='/api/report') {
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    if (!Object.hasOwn(routes, body.route) || description.length<5 || description.length>280) return bad(400,'Choose a route and add 5–280 characters.');
    const state=read();
    if (state.reports.length>=100) return bad(409,'The demo report history is full.');
    const at = new Date().toISOString();
    state.revision++;
    state.reports.unshift({id:state.revision, route:body.route, description, at, closed:false});
    state.history.unshift({action:'Reported '+routes[body.route].name,at,authority:'Volunteer report'});
    save(state);
    return [201,{ok:true,state:view(state)}];
  }
  if (path==='/api/publish') {
    if (mode==='alter') return requestApproval(req,body);
    if (!localRehearsal) return bad(403,'Configure Alter before publishing on a shared deployment.');
    if (req.headers['x-demo-role']!=='coordinator') return bad(403,'Volunteers can report incidents. A coordinator must publish a replacement.');
    return publish(body,'Local demo coordinator');
  }
  if (path==='/api/alter-publish') {
    if (mode!=='alter' || !matches(req.headers['x-api-key'],process.env.ALTER_PROVIDER_SECRET)) return bad(403,'Invalid provider credential.');
    return publish(body,'Alter provider grant');
  }
  if (path==='/api/reset' && mode==='local-demo' && localRehearsal) {
    save(initial());
    return [200,{ok:true,state:view(read())}];
  }
  return bad(404,'Unknown operation.');
}
