// Nanda Town landing-page integration of arvind-nasiko/townsim, revision 2a4aad6.
// The map uses the same Three.js renderer, buildings, service catalog, and agent movement.
import { createTown } from './scene.js';
import { services, outposts, goals, runtimes } from './data.js';

const get = id => document.getElementById(id);
const sim = get('sim');
let canvas = sim.querySelector('canvas');
const inspect = get('inspect');
const live = get('live');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const mobile = matchMedia('(max-width: 850px)');
const parcel = {
  id: 'parcel', name:'Parcel Post', sign:'Parcel Post', providers:['Tracking API'],
  does:'The shipping service returns the latest scan for a parcel. Its implementation stays with the provider.'
};
const businesses = outposts.map(x=>x.id==='legacy'?parcel:x);
const descriptions = Object.fromEntries([...services,...businesses].map(item=>[item.id,item]));
descriptions.castle = {name:'Town control plane',does:'The control plane connects agents to permitted services and tracks the work as it moves through town.'};
const delivery = {id:'delivery',name:'Track a parcel',crew:[{id:'support',role:'Support Agent',steps:[
  ['knowledge','Find a parcel service'],['tools','Call the tracking tool'],['parcel','Read the delivery status']
]}]};
const allGoals = [delivery,...goals];
const routes = {
  overview:{target:null,caption:'Town overview'},
  service:{target:'tools',caption:'Service onboarding · Connectors'},
  agent:{target:'castle',caption:'Agent onboarding · Control plane'},
  discovery:{target:'knowledge',caption:'Discovery · Service search'},
  matched:{target:'tools',caption:'Parcel Post · Tool selected'},
  delivery:{target:'parcel',caption:'Parcel Post · Tracking lookup'},
  blocked:{target:'governance',caption:'Access policy · Call blocked'}
};
const keyFor = id => {
  if(['tools','parcel','docs','legacy','warehouse','crm'].includes(id)) return 'services';
  if(['identity','secrets','guardrails','governance'].includes(id))return 'evidence';
  if(['knowledge','ontology','memory','desk'].includes(id))return 'discovery';
  if(['payments','humans','work','erp'].includes(id))return 'coordination';
  if(['evals','sandbox','cicd'].includes(id))return 'evaluation';
  return 'agents';
};
let town;
let paused=reduced.matches;
let stage='overview';
let selected=null;
let section='overview';
let savedFocus;
let activeStyle='town';
let lastUpdate=0;
let animFrame;
let nextScore=0;
let runInFlight=false;
const points=[
  ['service',get('service-step')],['agent',get('agent-step')],['discovery',get('lookup-step')]
];
function setCaption(text){
  if(live.textContent!==text)live.textContent=text;
}
function moveTo(next){
  stage=next;
  selected=null;
  inspect.hidden=true;
  sim.dataset.step=stage;
  setCaption(town ? routes[stage].caption : 'Town preview · Still view');
  town?.select(routes[stage].target);
}
function pick(id){
  if(!id || id===selected || !descriptions[id]){moveTo(stage);return;}
  selected=id;
  town.select(id);
  const item=descriptions[id];
  inspect.querySelector('strong').textContent=item.name;
  inspect.querySelector('p').textContent=item.does;
  inspect.querySelector('a').href='#'+keyFor(id);
  inspect.hidden=false;
  setCaption('Exploring · '+item.name);
}
function scrollScene(){
  animFrame=0;
  if(sim.classList.contains('expanded'))return;
  const anchor=mobile.matches?sim.offsetHeight+(innerHeight-sim.offsetHeight)*.47:innerHeight*.50;
  const current=points.filter(([,el])=>el.getBoundingClientRect().top<=anchor).at(-1)?.[0]||'overview';
  if(section!==current){
    section=current;
    if(current==='discovery' && !get('trace').hidden)moveTo(get('grant').checked?'delivery':'blocked');
    else if(current==='discovery' && !get('match').hidden)moveTo('matched');
    else moveTo(current);
  }
  if(town && !paused){
    const progress=Math.max(0,Math.min(1,-get('onboarding').getBoundingClientRect().top/get('onboarding').offsetHeight));
    town.turnTo(.11-.26*progress);
  }
}
function scheduleScroll(){
  if(!animFrame)animFrame=requestAnimationFrame(scrollScene);
}
function report({goals:states,agents}){
  if(!town || paused)return;
  const now=performance.now();
  if(now<lastUpdate+250)return;
  lastUpdate=now;
  if(!selected && stage==='overview'){
    const count=agents.filter(a=>!['idle','rest'].includes(a.state)).length;
    setCaption(count+' simulated agent'+(count===1?'':'s')+' active');
  }
  if(states.delivery==='done' && runInFlight){
    runInFlight=false;
    if(stage==='delivery' && !selected)moveTo('delivery');
  }
  if(now>=nextScore && states.support==='done' && states.ship==='done'){
    nextScore=now+3000;
    for(const id of ['support','ship','invoice'])town.setGoal(id,true,true);
  }
}
function renderMap(style){
  sim.dataset.ready='false';
  if(town){
    town.dispose();
    town=null;
    const nextCanvas=canvas.cloneNode(false);
    canvas.replaceWith(nextCanvas);
    canvas=nextCanvas;
  }
  activeStyle=style;
  sim.dataset.style=style;
  for(const id of ['town','city'])get(id).setAttribute('aria-pressed',String(style===id));
  try{
    town=createTown(canvas,{services,outposts:businesses,goals:allGoals,runtimes,style,tour:true,reduced:paused,onPick:pick,onAgents:report});
    town.setNasiko(true);
    town.select(null);
    for(const id of ['support','ship','invoice'])town.setGoal(id,true);
    town.turnTo(.11);
    town.advance(4.1);
    town.pause(paused);
    if(runInFlight)town.setGoal('delivery',true,true);
    moveTo(stage);
    if(!paused && stage==='overview')setCaption('Simulated agents active');
    sim.dataset.ready='true';
    scheduleScroll();
  }catch(err){
    sim.dataset.ready='fallback';
    setCaption('Town preview · Still view');
    console.warn('TownSim could not initialize WebGL',err);
  }
}
function updateMotion(){
  const label=paused?'Play animation':'Pause animation';
  const button=get('motion');
  button.title=label;
  button.setAttribute('aria-label',label);
  button.innerHTML=paused?'<svg viewBox="0 0 24 24"><path d="M6 4 20 12 6 20Z" fill="currentColor"/></svg>':'<svg viewBox="0 0 24 24"><path d="M8 5v14m8-14v14" stroke-width="3"/></svg>';
}
get('motion').onclick=()=>{paused=!paused;town?.pause(paused);updateMotion()};
get('overview').onclick=()=>{town?.resetAngle();moveTo('overview')};
inspect.querySelector('button').onclick=()=>moveTo(stage);
function expand(value){
  sim.classList.toggle('expanded',value);
  const label=value?'Exit full view':'Expand town';
  get('expand').title=label;
  get('expand').setAttribute('aria-label',label);
  get('expand').innerHTML=value?'<svg><use href="#close"/></svg>':'<svg viewBox="0 0 24 24"><path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6"/></svg>';
  for(const el of document.querySelectorAll('header,.story,#challenges,#process,#team,#faq,footer'))el.inert=value;
  if(value){
    savedFocus=document.activeElement;
    get('expand').focus({preventScroll:true});
  }else{
    savedFocus?.focus({preventScroll:true});
    scheduleScroll();
  }
}
get('expand').onclick=()=>expand(!sim.classList.contains('expanded'));
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
    if(sim.classList.contains('expanded'))expand(false);
    else if(selected)moveTo(stage);
  }
});
inspect.querySelector('a').onclick=()=>{if(sim.classList.contains('expanded'))expand(false)};
for(const id of ['town','city'])get(id).onclick=()=>{if(activeStyle!==id)renderMap(id)};
window.addEventListener('scroll',scheduleScroll,{passive:true});
window.addEventListener('resize',scheduleScroll);
window.addEventListener('town-step',({detail})=>{
  if(detail==='delivery'){
    runInFlight=true;
    town?.setGoal('delivery',true,true);
  }else if(runInFlight){
    runInFlight=false;
    town?.setGoal('delivery',false);
  }
  moveTo(detail);
  if(detail==='delivery' && !paused)town?.select('agent:delivery:support');
});
updateMotion();
renderMap('town');
