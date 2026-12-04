import {api,wireVoice} from './voice.js';
const $ = id => document.getElementById(id);
let state;
function item(text) { const li=document.createElement('li'); li.textContent=text; return li; }
function render(next) {
  state=next;
  const directions=$('directions');
  directions.replaceChildren();
  const title=document.createElement('strong');
  title.textContent=next.affected ? 'Route under review' : next.publicRoute.name;
  directions.append(title);
  if (next.affected) directions.append(item('Step-free directions are temporarily unconfirmed. Ask at the information desk.'));
  else {
    const steps=document.createElement('ol'); steps.replaceChildren(...next.publicRoute.steps.map(item));
    directions.append(steps);
  }
  const timestamp=document.createElement('p');
  timestamp.textContent=next.publishedAt ? 'Last published '+new Date(next.publishedAt).toLocaleTimeString() : 'Venue’s baseline route';
  directions.append(timestamp);
  $('reports').replaceChildren(...next.reports.map(r=>item((r.closed?'Reviewed':'Pending')+' · '+next.routes[r.route].name+' — '+r.description)));
  if (!next.reports.length) $('reports').append(item('No reports yet.'));
  $('history').replaceChildren(...next.history.map(h=>item(h.action+' · '+h.authority+' · '+new Date(h.at).toLocaleTimeString())));
  $('role').hidden=!next.localRehearsal;
  $('token').hidden=next.mode!=='alter';
  $('reset').hidden=!next.localRehearsal;
  $('publish').querySelector('button').disabled=next.mode!=='alter' && !next.localRehearsal;
}
async function refresh() {
  try { const next=await api('state'); if (next.routes) render(next); else throw Error(); }
  catch { $('feedback').textContent='Could not load the venue state. Retry refresh.'; }
}
async function perform(path,body,headers) {
  let result;
  try { result=await api(path,body,headers); }
  catch { result={ok:false,error:'Could not reach the app server.'}; }
  if (result.state) render(result.state);
  $('feedback').textContent=result.pending?'Waiting for approval. Open the approval link, then refresh the route.':result.ok?'Saved.':result.error;
  $('approval').replaceChildren();
  for (const url of result.gates || []) {
    if (!String(url).startsWith('https://')) continue;
    const link=document.createElement('a'); link.href=url; link.target='_blank'; link.rel='noopener noreferrer';
    link.textContent='Review in Alter'; $('approval').append(link);
  }
  return {ok:result.ok,error:result.error,pending:result.pending};
}
$('refresh').addEventListener('click',refresh);
$('reset').addEventListener('click',()=>perform('reset',{}));
$('report').addEventListener('submit',async e=>{
  e.preventDefault();
  const form=e.currentTarget;
  const result=await perform('report',Object.fromEntries(new FormData(form)));
  if (result.ok) form.reset();
});
$('publish').addEventListener('submit',e=>{
  e.preventDefault();
  if (!state) return;
  const {route,role,token,checked}=Object.fromEntries(new FormData(e.currentTarget));
  perform('publish',{route,checked:checked==='on',revision:state.revision},{'x-demo-role':role,'x-coordinator-token':token});
});
wireVoice({
  report_issue:({route,description})=>perform('report',{route,description}),
  get_route:async()=>{
    const latest=await api('state');
    if (!latest.routes) return {ok:false,error:'Directions unavailable'};
    render(latest);
    return {ok:true,route:latest.publicRoute,verifiedAt:latest.publishedAt,needsReview:latest.affected,fallback:'Ask at the venue information desk.'};
  }
});
refresh();
