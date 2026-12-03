// Agent Town: everything the page says. Standalone: nothing here comes from site/.
// `services` are what an enterprise buys to run agents; `systems` are the business systems it
// already has, across the river, where agents do their work. Each is named for the real category,
// and each building flies the banner of the provider that runs it. Provider names are examples of
// what enterprises buy today, not partnerships: keep the on-page note that says so.

// a provider's banner colour, by its place in its list
export const accents = ['#e0b24a', '#6fc7b0', '#d98a5a', '#e6dcc3', '#a9b665', '#c4583a', '#3fa58c', '#c9a36b'];

// the city view paints whole buildings in the provider's colour, so its set is brighter
export const cityAccents = ['#f2b441', '#22a892', '#f0774a', '#3f86e0', '#7fb93f', '#e2574c', '#8e68d8', '#ec7fa9'];

export const services = [
  {
    id: 'models', sign: 'Models', name: 'Model providers', buys: 'Foundation models and inference', stage: 'Run',
    does: 'Agents come here to think. Every plan, answer and tool choice starts as a model call.',
    without: 'No models, no thinking. Every agent in town slows to a crawl.',
    providers: ['Anthropic', 'OpenAI', 'Google Gemini', 'AWS Bedrock', 'Azure AI Foundry', 'Mistral', 'Together AI'],
  },
  {
    id: 'cloud', sign: 'Cloud', name: 'Cloud and compute', buys: 'Cloud, Kubernetes and GPU capacity', stage: 'Run',
    does: 'The ground the town stands on: compute, storage and network for every agent.',
    without: 'Agents have nowhere to run their work.',
    providers: ['AWS', 'Microsoft Azure', 'Google Cloud', 'Oracle Cloud', 'CoreWeave', 'Red Hat OpenShift'],
  },
  {
    id: 'identity', sign: 'Identity', name: 'Identity and access', buys: 'Sign-on and permissions for people and agents', stage: 'Create, run',
    does: 'Every agent shows its papers here: who it is and who it acts for.',
    without: 'Nobody can tell one agent from another, or who sent it.',
    providers: ['Okta', 'Microsoft Entra ID', 'Ping Identity', 'Auth0', 'AWS IAM Identity Center', 'Google Cloud Identity'],
  },
  {
    id: 'secrets', sign: 'Secrets', name: 'Secrets vault', buys: 'Secrets and credential management', stage: 'Run',
    does: 'Keys and tokens stay locked up here, handed out one job at a time.',
    without: 'Keys end up in prompts, configs and logs.',
    providers: ['HashiCorp Vault', 'CyberArk', 'AWS Secrets Manager', 'Azure Key Vault', 'Google Secret Manager', 'Akeyless'],
  },
  {
    id: 'frameworks', sign: 'Frameworks', name: 'Agent frameworks', buys: 'Frameworks and SDKs for building agents', stage: 'Create',
    does: 'Where agents are built: the frameworks your teams write them in.',
    without: 'No new agents get built.',
    providers: ['LangGraph', 'CrewAI', 'Claude Agent SDK', 'OpenAI Agents SDK', 'Google ADK', 'Microsoft Agent Framework', 'LlamaIndex'],
  },
  {
    id: 'cicd', sign: 'Code & CI/CD', name: 'Code and CI/CD', buys: 'Source control, pipelines and artifact registry', stage: 'Create, maintain',
    does: 'Every agent is versioned, built and shipped from here, like any other software.',
    without: 'Agents ship by hand, and nobody knows which version is running.',
    providers: ['GitHub', 'GitLab', 'Azure DevOps', 'AWS CodePipeline', 'Google Cloud Build', 'JFrog Artifactory'],
  },
  {
    id: 'knowledge', sign: 'Knowledge', name: 'Knowledge and search', buys: 'Vector database and enterprise retrieval', stage: 'Create, run',
    does: 'Agents look things up here: documents, policies and everything your company knows.',
    without: 'Agents answer from memory alone, and guess.',
    providers: ['Pinecone', 'Weaviate', 'Elastic', 'MongoDB Atlas', 'Amazon OpenSearch', 'Azure AI Search', 'Vertex AI Search', 'Glean'],
  },
  {
    id: 'memory', sign: 'Memory', name: 'Agent memory', buys: 'Long-term memory and state for agents', stage: 'Run, evolve',
    does: 'What an agent learned yesterday is kept here for tomorrow.',
    without: 'Every run starts from nothing.',
    providers: ['Mem0', 'Zep', 'Letta', 'Redis', 'Postgres'],
  },
  {
    id: 'ontology', sign: 'Ontology', name: 'Ontology', buys: 'Knowledge graph and semantic layer', stage: 'Create, run',
    does: 'The shared map of the business: what a customer, an order or a policy is, and how they connect.',
    without: 'Every agent has its own idea of what "customer" means.',
    providers: ['Palantir Foundry', 'Neo4j', 'Stardog', 'dbt Semantic Layer', 'Atlan', 'Microsoft Fabric IQ'],
  },
  {
    id: 'tools', sign: 'Connectors', name: 'Tools and connectors', buys: 'MCP servers and integration platforms', stage: 'Create, run',
    does: 'Stalls of tools and connectors. The road to every existing system runs through here.',
    without: 'Agents can talk, but can’t do anything.',
    providers: ['Composio', 'Arcade', 'Merge', 'Workato', 'MuleSoft', 'Zapier'],
  },
  {
    id: 'payments', sign: 'Payments', name: 'Payments', buys: 'Payment rails and agent wallets', stage: 'Run',
    does: 'Where an agent pays: a card, a wallet or an invoice, inside the limits you set.',
    without: 'Agents can pick the order but can’t pay for it.',
    providers: ['Stripe', 'Adyen', 'PayPal', 'Visa Intelligent Commerce', 'Mastercard Agent Pay', 'Skyfire'],
  },
  {
    id: 'sandbox', sign: 'Sandboxes', name: 'Sandboxes', buys: 'Isolated code and browser execution', stage: 'Test, run',
    does: 'A walled yard where agents run code and browse without touching anything real.',
    without: 'Untested code runs in the open.',
    providers: ['E2B', 'Daytona', 'Modal', 'Browserbase', 'Cloudflare Sandboxes'],
  },
  {
    id: 'guardrails', sign: 'Guardrails', name: 'Guardrails and security', buys: 'AI security and data loss prevention', stage: 'Run, maintain',
    does: 'Checks what goes in and out: prompt attacks, leaked data, unsafe actions.',
    without: 'Nothing stops a bad prompt or a leak.',
    providers: ['Lakera', 'Prompt Security', 'Protect AI', 'HiddenLayer', 'Amazon Bedrock Guardrails', 'Microsoft Purview', 'Google Model Armor'],
  },
  {
    id: 'evals', sign: 'Evals', name: 'Evals and testing', buys: 'Evaluation, regression testing and red-teaming', stage: 'Test, evaluate',
    does: 'Agents sit their exams here before and after every change.',
    without: 'Nobody knows if an agent got better or worse.',
    providers: ['Braintrust', 'Patronus AI', 'Galileo', 'DeepEval', 'Promptfoo', 'Ragas'],
  },
  {
    id: 'humans', sign: 'Approvals', name: 'Human approvals', buys: 'Approvals, escalation and on-call', stage: 'Run, maintain',
    does: 'Where an agent stops to ask a person: approve this, take over, or wake someone up.',
    without: 'Agents either never ask, or wait forever.',
    providers: ['Slack', 'Microsoft Teams', 'Google Chat', 'PagerDuty', 'HumanLayer'],
  },
  {
    id: 'governance', sign: 'Governance', name: 'Governance and compliance', buys: 'AI governance, risk and compliance', stage: 'Maintain',
    does: 'Keeps the register of every agent, its risks and the rules it answers to.',
    without: 'No register, no audit, no answer for the regulator.',
    providers: ['Credo AI', 'IBM watsonx.governance', 'OneTrust', 'Holistic AI', 'ServiceNow AI Control Tower'],
  },
];

// The systems the enterprise already runs. Agents reach them through tools and connectors.
export const outposts = [
  {
    id: 'crm', sign: 'CRM', name: 'CRM', buys: 'Customer records',
    does: 'Agents read accounts and update deals here.',
    without: 'Agents can’t see or update a single customer.',
    providers: ['Salesforce', 'HubSpot', 'Microsoft Dynamics 365'],
  },
  {
    id: 'desk', sign: 'Service desk', name: 'Service desk', buys: 'IT and customer support',
    does: 'Agents open, route and close tickets here.',
    without: 'Tickets pile up with no agent to work them.',
    providers: ['ServiceNow', 'Jira Service Management', 'Zendesk', 'Intercom'],
  },
  {
    id: 'erp', sign: 'ERP & HR', name: 'ERP and HR', buys: 'Finance, supply chain and people systems',
    does: 'Invoices, orders and people records. Agents act here with the most care.',
    without: 'Agents can’t touch an invoice or an order.',
    providers: ['SAP', 'Oracle', 'Workday', 'NetSuite', 'Microsoft Dynamics 365'],
  },
  {
    id: 'docs', sign: 'Docs & email', name: 'Documents and email', buys: 'Productivity suite',
    does: 'Agents draft, file and send here.',
    without: 'Agents can’t read a document or send a note.',
    providers: ['Microsoft 365', 'Google Workspace', 'Notion', 'Confluence'],
  },
  {
    id: 'warehouse', sign: 'Warehouse', name: 'Data warehouse', buys: 'Analytics data platform',
    does: 'Agents query the numbers here.',
    without: 'Agents can’t answer a question about the business.',
    providers: ['Snowflake', 'Databricks', 'Google BigQuery', 'Amazon Redshift', 'Microsoft Fabric'],
  },
  {
    id: 'work', sign: 'Work tracking', name: 'Work tracking', buys: 'Projects and issues',
    does: 'Agents pick up tasks and report progress here.',
    without: 'Agents don’t know what to work on next.',
    providers: ['Jira', 'Linear', 'Asana', 'Azure Boards', 'monday.com'],
  },
  {
    id: 'legacy', sign: 'Legacy', name: 'Legacy and in-house', buys: 'Mainframes, databases and internal APIs',
    does: 'The systems you built yourselves, and the ones that have run for thirty years.',
    without: 'Half the business stays out of every agent’s reach.',
    providers: ['Internal APIs', 'Oracle Database', 'SQL Server', 'IBM Z mainframe', 'IBM Db2'],
  },
];

// "Make it yours": one click sets every building that has a provider from that stack.
export const stacks = [
  { id: 'aws', label: 'AWS', match: /\b(AWS|Amazon)\b/ },
  { id: 'microsoft', label: 'Microsoft', match: /\b(Microsoft|Azure)\b/ },
  { id: 'google', label: 'Google', match: /\b(Google|Vertex)\b/ },
];

// What Nasiko runs from the castle once it is brought in.
export const nasiko = {
  name: 'Nasiko',
  vacant: 'No one in charge',
  parts: [
    { name: 'Agent Gateway', line: 'Every model call passes one gate, whichever provider answers it.', href: '/internal/route' },
    { name: 'MCP Gateway', line: 'Every tool call passes one gate, on the way to the connectors and your existing systems.', href: '/internal/mcp-gateways' },
    { name: 'Open Runtime', line: 'Runs agents, workflows and orchestrators in one place.', href: '/internal/multi-agent-harness' },
    { name: 'Agent mesh and durable runs', line: 'Long-running goals survive restarts and pass from agent to agent.' },
    { name: 'Governance', line: 'Rules on what every agent may reach and do, with every trip through town on the record.', href: '/internal/runtime-controls' },
    { name: 'TokenOps', line: 'Illustrative token usage and savings for each simulated agent, team and model.', href: '/internal/tokenops' },
  ],
};

// What an agent is doing right now, and the colour its veins take. The common cases, in the
// order the legend shows them.
export const statuses = {
  travel: { label: 'Calling through the gateway, on the record', short: 'Through the gateway', color: '#5fd4b4' },
  solo: { label: 'Calling direct, off the record', short: 'Direct, off the record', color: '#b9a98a' },
  work: { label: 'Working', short: 'Working', color: '#e0b24a' },
  wait: { label: 'Waiting for a person', short: 'Waiting for a person', color: '#ff9d4d' },
  blocked: { label: 'Blocked', short: 'Blocked', color: '#ff5a4f' },
  denied: { label: 'No access: turned away, fetching credentials', short: 'No access', color: '#ff4f9a' },
  loop: { label: 'Stuck in a retry loop', short: 'Stuck in a loop', color: '#b98cff' },
  dead: { label: 'Crashed, not resuming', short: 'Crashed', color: '#9c3a33' },
  rest: { label: 'Done, parked', short: 'Done', color: '#8fa58f' },
  idle: { label: 'Parked, no goal running', short: 'Parked', color: '#8a8073' },
  nomodel: { label: 'No model to think with', short: 'No model', color: '#6f685f' },
};

// Where agents run. Each runtime has a lot on the field at the far end of town; an agent can be
// parked in any of them. Nasiko governs its calls either way.
export const runtimes = [
  { id: 'nasiko', name: 'Nasiko runtime', tag: 'Nasiko runtime' }, // `tag`: the short name painted by its lot
  { id: 'agentcore', name: 'AWS Bedrock AgentCore', tag: 'AgentCore' },
  { id: 'langgraph', name: 'LangGraph Platform', tag: 'LangGraph' },
  { id: 'mastra', name: 'Mastra', tag: 'Mastra' },
];

// Goals an enterprise hands to agents. Switching one on sends its crew out; each agent has a
// role and works its steps in order: a step is a call to a service, or ('@role') a message to
// another agent of the same goal. Services no running goal
// needs go on standby.
export const goals = [
  {
    id: 'support', name: 'Resolve a support ticket', line: 'A customer wants a refund for a double charge.',
    crew: [
      { id: 'triage', role: 'Triage agent', steps: [
        ['desk', 'Picks up the ticket'], ['identity', 'Checks who is asking'], ['models', 'Works out what went wrong'],
        ['knowledge', 'Finds the refund policy'], ['@resolver', 'Hands the case to the resolver agent'],
      ] },
      { id: 'resolver', role: 'Resolver agent', steps: [
        ['tools', 'Picks up the CRM connector'], ['crm', 'Reads the customer’s account'], ['memory', 'Recalls their past tickets'],
        ['models', 'Drafts the reply'], ['guardrails', 'Checks the reply for leaked data'], ['humans', 'Asks a person to approve the refund'],
        ['payments', 'Issues the refund'], ['desk', 'Replies and closes the ticket'],
      ] },
    ],
  },
  {
    id: 'invoice', name: 'Pay a supplier invoice', line: 'An invoice arrives by email, over the approval limit.',
    crew: [
      { id: 'intake', role: 'Intake agent', steps: [
        ['docs', 'Reads the invoice email'], ['models', 'Pulls out the line items'], ['ontology', 'Matches the supplier and the order'],
        ['erp', 'Checks the purchase order'], ['@payer', 'Passes the matched invoice to the payments agent'],
      ] },
      { id: 'payer', role: 'Payments agent', steps: [
        ['identity', 'Proves who it acts for'], ['secrets', 'Fetches the payment key'], ['governance', 'Checks the spending policy'],
        ['humans', 'Gets approval over the limit'], ['payments', 'Pays the supplier'], ['erp', 'Books the payment'],
      ] },
    ],
  },
  {
    id: 'ship', name: 'Ship a code fix', line: 'A bug is filed against the checkout service.',
    crew: [
      { id: 'coder', role: 'Coding agent', steps: [
        ['work', 'Picks up the issue'], ['cicd', 'Clones the repository'], ['models', 'Writes the fix'],
        ['sandbox', 'Runs the tests'], ['cicd', 'Opens a pull request'], ['@reviewer', 'Asks the review agent to look'],
      ] },
      { id: 'reviewer', role: 'Review agent', steps: [
        ['cicd', 'Reads the pull request'], ['models', 'Reviews the change'], ['evals', 'Runs the regression suite'],
        ['guardrails', 'Scans for secrets'], ['humans', 'Asks an engineer to approve'], ['cloud', 'Deploys the fix'], ['work', 'Closes the issue'],
      ] },
    ],
  },
  {
    id: 'insight', name: 'Answer a revenue question', line: 'Finance asks why renewals dipped last quarter.',
    crew: [
      { id: 'analyst', role: 'Analyst agent', steps: [
        ['crm', 'Reads the renewals pipeline'], ['ontology', 'Looks up what counts as a renewal'], ['warehouse', 'Runs the query'],
        ['models', 'Writes the answer'], ['docs', 'Sends the summary'],
      ] },
    ],
  },
  {
    id: 'onboard', name: 'Onboard a new hire', line: 'Someone starts on Monday.',
    crew: [
      { id: 'hr', role: 'Onboarding agent', steps: [
        ['erp', 'Reads the new hire record'], ['identity', 'Creates their account'], ['secrets', 'Issues their credentials'],
        ['legacy', 'Adds them to payroll'], ['docs', 'Sends the welcome pack'], ['work', 'Opens their first-week tasks'],
      ] },
    ],
  },
  {
    id: 'build', name: 'Build and release a new agent', line: 'A team wants a claims-handling agent in production.',
    crew: [
      { id: 'builder', role: 'Builder agent', steps: [
        ['frameworks', 'Scaffolds the agent'], ['models', 'Writes its prompts'], ['sandbox', 'Tries it out'], ['evals', 'Scores it against test cases'],
        ['governance', 'Registers it and its risks'], ['cicd', 'Ships it'], ['cloud', 'Starts it running'],
      ] },
    ],
  },
];
// The share of token cost Nasiko saves, as a range (Nasiko's own figure: 40-50%).
export const saving = [0.4, 0.5];
export const startGoals = ['support', 'ship']; // what is running when the page opens

export const copy = {
  title: 'Nanda Agent Town',
  cityTitle: 'Nanda Agent Town',
  intro: 'Running agents takes a whole town of services, around the systems you already have. Give it work, set it up like yours, then bring in Nasiko.',
  hint: 'Pick a building to change who runs it, or close it.',
  goalsHint: 'Give it work. Switch on one goal or several; each sets its own agents calling the services they need.',
  saving: 'Token counts and savings are simulated.',
  on: 'Bring in Nasiko',
  off: 'Send Nasiko away',
  note: 'Conceptual visual mockup only. No live agents or connected services. All activity and metrics are simulated. Providers are examples, not verified integrations or partnerships.',
  status: {
    start: 'No one runs this town. Agents cut across it and nobody keeps count.',
    on: 'Nasiko runs the town. Every trip takes the road, through the gates, on the record.',
    off: 'Nasiko has left. The lanterns are out and the agents are on their own again.',
  },
};
