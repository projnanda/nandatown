const byId = id => document.getElementById(id);
const service = {
  spec: ['parcel-post.openapi.yaml', 'GET /parcels/{tracking_id}'],
  sdk: ['Parcel Post SDK', 'parcels.track(tracking_id)']
};
const agents = {
  external: {
    description:'Register your agent’s A2A endpoint. Its Agent Card tells Town what it can do and where to reach it. Keep your existing runtime.',
    source:['Support Agent · A2A endpoint','https://support.example/a2a'],
    action:'Register agent'
  },
  town: {
    description:'Deploy a persistent agent in Town. Its Agent Card describes the tasks it accepts and where other agents can reach it.',
    source:['Support Agent · Sample deployment','support-agent:1.0 · A2A'],
    action:'Deploy agent'
  }
};
const routes = {
  mcp:['MCP gateway · Parcel Post','track_parcel({ tracking_id: "NT-204" })'],
  skill:['SKILL.md · Parcel Post','For delivery updates, call GET /parcels/{tracking_id} and return the latest scan.']
};
const state={};
function sample(id,values){
  const label=document.createElement('span');
  const value=document.createElement('code');
  label.textContent=values[0];
  value.textContent=values[1];
  byId(id).replaceChildren(label,value);
}
function selectChoice(key,value){
  state[key]=value;
  for(const button of document.querySelectorAll('[data-'+key+']')){
    button.setAttribute('aria-pressed',String(button.dataset[key]===value));
  }
}
function clearTrace(){
  byId('trace').hidden=true;
  byId('trace').replaceChildren();
}
function resetDiscovery(){
  clearTrace();
  byId('match').hidden=true;
  byId('pending').hidden=false;
  const ready=state.serviceReady && state.agentReady;
  byId('discover').disabled=!ready;
  byId('discover').hidden=false;
  let message='Generate the service connector and onboard the agent above to try this lookup.';
  if(ready)message='Both are ready. Find a service that can look up a parcel by its tracking number.';
  else if(state.serviceReady)message='Parcel Post is ready. Onboard Support Agent to continue.';
  else if(state.agentReady)message='Support Agent is ready. Generate the Parcel Post connector to continue.';
  byId('pending').textContent=message;
}
function changeService(value){
  selectChoice('input',value);
  state.serviceReady=false;
  sample('service-source',service[value]);
  byId('service-output').replaceChildren();
  byId('generate').hidden=false;
  resetDiscovery();
}
function changeAgent(value){
  selectChoice('host',value);
  state.agentReady=false;
  const agent=agents[value];
  byId('agent-description').textContent=agent.description;
  sample('agent-source',agent.source);
  byId('agent-output').replaceChildren();
  byId('register').hidden=false;
  byId('register').textContent=agent.action;
  resetDiscovery();
}
function changeRoute(value){
  selectChoice('route',value);
  const sdkSkill=value==='skill' && state.input==='sdk';
  sample('method',sdkSkill?['SKILL.md · Parcel Post','Call parcels.track(tracking_id) and return the latest scan.']:routes[value]);
  clearTrace();
}
function resetDemo(){
  changeService('spec');
  changeAgent('external');
  changeRoute('mcp');
  byId('grant').checked=true;
}
for(const [key,handler] of Object.entries({input:changeService,host:changeAgent,route:changeRoute})){
  for(const option of document.querySelectorAll('[data-'+key+']')){
    option.addEventListener('click',()=>{
      if(option.dataset[key]!==state[key]){
        handler(option.dataset[key]);
        notifyMap({input:'service',host:'agent',route:'matched'}[key]);
      }
    });
  }
}
function highlightNext(){
  resetDiscovery();
  if(state.serviceReady && state.agentReady){
    byId('lookup-step').scrollIntoView({block:'center'});
    byId('discover').focus({preventScroll:true});
  }else{
    byId(state.serviceReady?'service-output':'agent-output').scrollIntoView({block:'nearest'});
  }
}
function showDefinition(container,heading,source){
  const fold=document.createElement('details');
  const label=document.createElement('summary');
  const code=document.createElement('pre');
  label.textContent=heading;
  code.textContent=typeof source==='string' ? source : JSON.stringify(source,null,2);
  fold.append(label,code);
  byId(container).append(fold);
}
function serviceDefinitions(){
  const instruction=state.input==='spec'
    ? 'Call GET /parcels/{tracking_id}.'
    : 'Call parcels.track(tracking_id).';
  showDefinition('service-output','Inspect SKILL.md',[
    '---','name: parcel-tracking','description: Look up a parcel’s latest scan.','---',
    'Check that the caller has lookup permission.',
    'Ask for a tracking ID if it is missing.',instruction,
    'Return the delivery status and expected arrival.',
    'If the parcel is unknown, report that to the caller.'
  ].join('\n'));
  showDefinition('service-output','Inspect MCP tool',{
    name:'track_parcel',
    description:'Read the latest scan for one parcel.',
    inputSchema:{type:'object',properties:{tracking_id:{type:'string',description:'Parcel tracking ID'}},required:['tracking_id']},
    annotations:{readOnlyHint:true}
  });
}
function agentDefinition(){
  const endpoint=state.host==='external'?'https://support.example/a2a':'https://town.example/agents/support/a2a';
  showDefinition('agent-output','Inspect Agent Card excerpt',{
    name:'Support Agent',
    description:'Answer customer delivery questions.',
    supportedInterfaces:[{url:endpoint,protocolBinding:'JSONRPC',protocolVersion:'1.0'}],
    skills:[{id:'delivery-update',name:'Delivery update',description:'Report the delivery status of a parcel.',tags:['shipping','tracking']}]
  });
}
byId('generate').onclick=()=>{
  state.serviceReady=true;
  byId('generate').hidden=true;
  byId('service-output').innerHTML='<b>✓ Parcel Post is available</b><p>Town generated SKILL.md and an MCP server with one read-only tool, <code>track_parcel</code>.</p>';
  serviceDefinitions();
  highlightNext();
};
byId('register').onclick=()=>{
  state.agentReady=true;
  byId('register').hidden=true;
  byId('agent-output').innerHTML='<b>✓ Support Agent '+(state.host==='external'?'registered':'deployed')+'</b><p>Agent Card · Answers delivery questions over A2A. Runtime hosted '+(state.host==='external'?'externally.':'in Town.')+'</p>';
  agentDefinition();
  highlightNext();
};
byId('discover').onclick=()=>{
  if(!state.serviceReady || !state.agentReady)return;
  byId('discover').hidden=true;
  byId('pending').hidden=true;
  changeRoute(state.route);
  byId('match').hidden=false;
  byId('match').scrollIntoView({block:'nearest'});
  byId('match').querySelector('[aria-pressed="true"]').focus({preventScroll:true});
};
byId('grant').onchange=clearTrace;
byId('run').onclick=()=>{
  const trace=byId('trace');
  const allowed=byId('grant').checked;
  const instruction=state.input==='sdk'?'parcels.track(“NT-204”)':'GET /parcels/NT-204';
  const route=state.route==='mcp'?'MCP gateway → track_parcel':'SKILL.md → '+instruction;
  trace.hidden=false;
  trace.classList.toggle('denied',!allowed);
  trace.innerHTML=allowed
    ? '<span class="eyeline">Simulated result · Completed</span><h3>Out for delivery</h3><p>Parcel NT-204 left the Cambridge depot at 8:42 AM. Expected by 5 PM.</p><code>Support Agent → '+route+' → Parcel Post</code>'
    : '<span class="eyeline">Simulated result · Blocked</span><h3>Permission required</h3><p>Parcel Post received no request. Allow parcel lookups to try again.</p>';
  trace.insertAdjacentHTML('beforeend','<a href="#challenges">Build this workflow '+icon('arrow')+'</a>');
  trace.scrollIntoView({block:'center'});
};
byId('reset').onclick=resetDemo;
resetDemo();

// The same controls drive the three-dimensional tour and the text-only path.
const stages={generate:'service',register:'agent',discover:'matched',reset:'service'};
function notifyMap(detail){
  window.dispatchEvent(new CustomEvent('town-step',{detail}));
}
for(const [id,stage] of Object.entries(stages)){
  byId(id).addEventListener('click',()=>notifyMap(stage));
}
byId('run').addEventListener('click',()=>notifyMap(byId('grant').checked?'delivery':'blocked'));
byId('grant').addEventListener('change',()=>notifyMap(byId('grant').checked?'matched':'blocked'));
