const repo = 'https://github.com/projnanda/nandatown-oss/';
const challenges = [
  {
    area:'Services', field:'Engineering', starter:true, title:'Turn an API into a skill', art:0,
    description:'Give a service owner a working SKILL.md and MCP connector from a single API operation.',
    scene:'A delivery company wants agents to look up a parcel while its implementation stays private. Build the first step of the onboarding agent using a sample OpenAPI document.',
    steps:['Let the owner choose one read-only operation and confirm its parameters.','Generate SKILL.md instructions and an MCP tool definition for that operation. Show both for review.','Run a local test against a mock service. Cover a valid tracking number, a missing field and an unknown parcel.'],
    reference:'Issue #48 on generating a skill from one operation', path:'issues/48', follow:'Try a second API or SDK and document which parts still need human input.'
  },
  {
    area:'Agents',field:'Engineering',title:'Bring an existing agent',art:1,
    description:'Register an A2A endpoint and send a test task while the agent stays on its own runtime.',
    scene:'A team already runs a support agent. Town needs to understand its Agent Card, reach its endpoint, and show what happened to a task.',
    steps:['Use the current external registration path and a sample Agent Card. Show the advertised capabilities and endpoint before registration.','Give the developer a clear message when the card is incomplete or the runtime needs an undeclared permission.','Track one task from acceptance to completion and compare the result with the agent’s own task record.'],
    reference:'Issue #16 on external A2A agents',path:'issues/16',follow:'Repeat the same test on a different runtime and document any compatibility gaps.'
  },
  {
    area:'Discovery',field:'Design',title:'Find the right service',art:2,
    description:'Help builders pair an agent with a service it can use, then follow their first call.',
    scene:'A registered agent needs a tracking update. The person using Town should be able to see why a particular service fits the task and which tools the agent can use.',
    steps:['Design a picker that shows only the agents and services available to the current user.','Show the selected skill or MCP tool, its inputs and the permissions needed to run it.','Prototype a successful lookup and a case where access changes before the call. Show the user what to do next.'],
    reference:'Issue #13 on selecting agents and services',path:'issues/13',follow:'Connect the picker to a building in the town map and test it with a first-time visitor.'
  },
  {
    area:'Evidence',field:'Research',title:'Verify a completed task',art:3,
    description:'Check whether the task really finished before counting it toward an agent’s reputation.',
    scene:'An A2A agent may accept a task immediately and finish it later. What evidence lets another person verify that it finished exactly once?',
    steps:['Define which facts the Town proxy can observe and which come from the external agent.','Compare a completed run, a failed run and repeated status checks. Count one final outcome per task.','Report the minimal evidence needed to link an outcome to an agent and a caller without publishing task content.'],
    reference:'Issue #31 on identity and task evidence',path:'issues/31',follow:'Compare evidence from two runtimes and record the differences.'
  },
  {
    area:'Coordination',field:'Engineering',title:'Recover a handoff',art:4,
    description:'Keep two agents working on the same request when a confirmation arrives late.',
    scene:'A support agent delegates a refund to a payments agent. The payments agent accepts it, but the reply arrives after the first agent times out.',
    steps:['Use a synthetic two-agent workflow to reproduce a delayed confirmation.','Keep the task identity across retries and show when the original request finishes.','Show one simulated refund even when the first agent restarts. Include a separate, legitimate second refund.'],
    reference:'Issue #27 on retries and duplicate actions',path:'issues/27',follow:'Extend the test to a longer chain of agents.'
  },
  {
    area:'Evaluation',field:'Research',title:'Compare local and hosted runs',art:5,
    description:'Run the same scenario in the Python testbed and hosted Town. Explain where the results differ.',
    scene:'The original sandbox gives developers a repeatable experiment. The hosted version adds persistent agents, real services and permissions. Which checks should agree?',
    steps:['Select one scenario and pin its inputs, expected result and protocol version.','Compare the local evidence with the hosted task record, including one intentionally failed step.','Publish a reproducible comparison. Identify which claims each system can actually support.'],
    reference:'Issue #30 on matching behavior across Town versions',path:'issues/30',follow:'Add a second scenario with a different service or protocol layer.'
  }
];
const cards = document.querySelector('#cards');
const brief = document.querySelector('#brief');


const detail = document.querySelector('#detail');

const icon = name => '<svg aria-hidden="true"><use href="#'+name+'"/></svg>';
const colors = ['#f3bc70','#9bc5dc','#a2cba9'];
function artwork(index){
  return '<span class="scene-card" style="background-image:url(/contribute/assets/view-'+index+'.webp)" aria-hidden="true"></span>';
}
function tag(challenge){
  return '<span class="category" style="--tone:'+colors[challenge.art%3]+'">'+challenge.area+'</span>';
}
for(const challenge of challenges){
  const button = document.createElement('button');
  button.className = 'challenge';
  button.dataset.field = challenge.field;
  button.innerHTML = artwork(challenge.art)+tag(challenge)+
    '<span class="area">'+challenge.title+'</span><span class="description">'+challenge.description+
    '</span><span class="card-foot"><span>'+challenge.field+(challenge.starter ? ' · Good first challenge' : '')+'</span>'+icon('arrow')+'</span>';
  button.addEventListener('click',()=>{
    history.replaceState(null,'','#'+slug(challenge));
    openChallenge(challenge);
  });
  cards.append(button);
}
const filters = document.querySelectorAll('.filters button');
for(const filter of filters){
  filter.onclick=()=>{
    for(const item of filters) item.setAttribute('aria-pressed',String(item===filter));
    for(const card of cards.children) card.hidden=filter.textContent!=='All' && card.dataset.field!==filter.textContent;
    const count=cards.querySelectorAll(':scope > :not([hidden])').length;
    document.querySelector('#result').textContent=count+(count===1?' challenge':' challenges');
  };
}
function slug(challenge){
  return challenge.area.toLowerCase().replaceAll(' ','-');
}
function openLinkedChallenge(){
  const challenge=challenges.find(item=>'#'+slug(item)===location.hash);
  if(challenge)openChallenge(challenge);
}
brief.addEventListener('close',()=>{
  if(challenges.some(item=>'#'+slug(item)===location.hash)){
    history.replaceState(null,'',location.pathname+location.search);
  }
});
window.addEventListener('hashchange',openLinkedChallenge);
openLinkedChallenge();
function openChallenge(c){
  detail.innerHTML=tag(c)+'<h2 id="brief-title">'+c.title+'</h2><p>'+c.scene+
    '</p><h3>What to build</h3><ol>'+c.steps.map(step=>'<li>'+step+'</li>').join('')+
    '</ol><h3>Keep contributing</h3><p>'+c.follow+
    '</p><p class="context">Related work · '+c.reference+'</p><div class="actions"><a class="github btn primary" target="_blank" rel="noopener" href="'+repo+c.path+'">View on GitHub '+icon('out')+
    '</a><button class="btn secondary" id="copy">Copy proposal template</button></div><div class="status" role="status"></div>';
  brief.showModal();
  brief.scrollTop=0;
  const template=['Proposed contribution: '+c.title,repo+c.path,'','What I will test:',c.scene,'','Acceptance criteria:',...c.steps.map(step=>'- [ ] '+step),'','My approach:','How to reproduce:','What I need feedback on:'].join('\n');
  detail.querySelector('#copy').onclick=async()=>{
    const status=detail.querySelector('.status');
    try{
      await navigator.clipboard.writeText(template);
      status.textContent='Copied. Add your approach before posting on GitHub.';
    }catch{
      const box=document.createElement('textarea');
      box.value=template;box.rows=7;box.style.width='100%';box.setAttribute('aria-label','Proposal template');
      status.replaceChildren(box);box.focus();box.select();
    }
  };
}
{
  const dialog=brief;
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  dialog.onclick=event=>{
    const r=dialog.getBoundingClientRect();
    if(event.target===dialog && (event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom)) dialog.close();
  };
}
const menu=document.querySelector('.menu');
const nav=document.querySelector('nav');
function toggleMenu(open){
  nav.classList.toggle('open',open);
  menu.setAttribute('aria-expanded',String(open));
}
menu.onclick=()=>toggleMenu(!nav.classList.contains('open'));
nav.onclick=()=>toggleMenu(false);
document.addEventListener('keydown',event=>{if(event.key==='Escape') toggleMenu(false)});
document.addEventListener('click',event=>{if(!event.target.closest('header')) toggleMenu(false)});
