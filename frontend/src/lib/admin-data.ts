// Hardcoded demo data for the Row-Bot Admin Console

export const systemHealth = {
  overall: 'healthy' as const,
  areas: [
    { key: 'overview', label: 'Overview', ready: 4, total: 6, status: 'ok' as const },
    { key: 'models', label: 'Models & Providers', ready: 3, total: 4, status: 'ok' as const },
    { key: 'channels', label: 'Channels', ready: 3, total: 5, status: 'ok' as const },
    { key: 'tools', label: 'Tools & Integrations', ready: 5, total: 6, status: 'ok' as const },
    { key: 'knowledge', label: 'Knowledge & Memory', ready: 2, total: 3, status: 'ok' as const },
    { key: 'workflows', label: 'Workflows', ready: 3, total: 5, status: 'ok' as const },
    { key: 'system', label: 'System', ready: 4, total: 4, status: 'ok' as const },
  ],
}

// Chart data for Overview area
export const activityChart = [
  { time: '00:00', messages: 12, queries: 8, workflows: 2 },
  { time: '04:00', messages: 8, queries: 5, workflows: 1 },
  { time: '08:00', messages: 34, queries: 28, workflows: 5 },
  { time: '12:00', messages: 87, queries: 64, workflows: 12 },
  { time: '16:00', messages: 124, queries: 89, workflows: 18 },
  { time: '20:00', messages: 76, queries: 52, workflows: 9 },
  { time: '23:59', messages: 42, queries: 31, workflows: 6 },
]

export const channelUsageChart = [
  { name: 'Telegram', value: 847, color: '#FF6A00' },
  { name: 'Discord', value: 234, color: '#5865F2' },
  { name: 'Slack', value: 0, color: '#4A154B' },
  { name: 'WhatsApp', value: 0, color: '#25D366' },
  { name: 'SMS', value: 0, color: '#9CA3AF' },
]

export const modelUsageChart = [
  { name: 'gpt-4o', value: 68, color: '#FF6A00' },
  { name: 'claude-3.5-sonnet', value: 22, color: '#D97757' },
  { name: 'llama3.1:8b', value: 7, color: '#0866FF' },
  { name: 'mistral:7b', value: 3, color: '#FFA000' },
]

// Sparkline data for KPI cards (last 14 data points)
export const kpiSparklines: Record<string, number[]> = {
  'Active Channels': [1, 1, 2, 2, 2, 3, 2, 3, 3, 3, 2, 3, 3, 3],
  'Workflows Running': [1, 2, 1, 3, 2, 1, 2, 3, 2, 1, 2, 2, 2, 2],
  'Knowledge Entities': [5, 6, 6, 7, 8, 8, 9, 9, 10, 10, 9, 10, 11, 11],
  'System Uptime': [99.1, 99.3, 99.2, 99.4, 99.5, 99.4, 99.6, 99.5, 99.7, 99.6, 99.7, 99.8, 99.7, 99.7],
}

export const notifications = [
  {
    id: 1,
    type: 'error' as const,
    title: 'MCP Server Connection Failed',
    message: 'weather-api server has been unreachable for 2 minutes',
    time: '2 min ago',
    area: 'tools' as const,
    read: false,
  },
  {
    id: 2,
    type: 'warn' as const,
    title: 'Discord Latency High',
    message: 'Channel latency above 450ms threshold',
    time: '15 min ago',
    area: 'channels' as const,
    read: false,
  },
  {
    id: 3,
    type: 'ok' as const,
    title: 'Workflow Completed',
    message: 'daily-report ran successfully with 4 steps',
    time: '32 min ago',
    area: 'workflows' as const,
    read: false,
  },
  {
    id: 4,
    type: 'warn' as const,
    title: 'Slack Not Configured',
    message: 'Webhook URL missing — channel inactive',
    time: '2 hr ago',
    area: 'channels' as const,
    read: true,
  },
  {
    id: 5,
    type: 'error' as const,
    title: 'Workflow Failed',
    message: 'support-escalation failed at step 3',
    time: '5 hr ago',
    area: 'workflows' as const,
    read: true,
  },
]

export const kpiCards = [
  { title: 'Active Channels', value: '3', change: '+1', trend: 'up' as const, description: '2 online, 1 connected' },
  { title: 'Workflows Running', value: '2', change: '0', trend: 'neutral' as const, description: '3 scheduled, 2 active' },
  { title: 'Knowledge Entities', value: '11', change: '+3', trend: 'up' as const, description: '8 indexed, 3 pending' },
  { title: 'System Uptime', value: '99.7%', change: '+0.2%', trend: 'up' as const, description: 'Last 30 days' },
]

export const recentEvents = [
  { id: 1, time: '2 min ago', type: 'error' as const, message: 'MCP server "weather-api" connection failed', area: 'tools' },
  { id: 2, time: '15 min ago', type: 'warn' as const, message: 'Discord channel latency above threshold (450ms)', area: 'channels' },
  { id: 3, time: '32 min ago', type: 'ok' as const, message: 'Workflow "daily-report" completed successfully', area: 'workflows' },
  { id: 4, time: '1 hr ago', type: 'ok' as const, message: 'Knowledge index refreshed — 847 chunks indexed', area: 'knowledge' },
  { id: 5, time: '2 hr ago', type: 'warn' as const, message: 'Slack channel not configured — webhook URL missing', area: 'channels' },
  { id: 6, time: '3 hr ago', type: 'ok' as const, message: 'Model gpt-4o context window updated to 128k', area: 'models' },
  { id: 7, time: '5 hr ago', type: 'error' as const, message: 'Workflow "support-escalation" failed at step 3', area: 'workflows' },
  { id: 8, time: '8 hr ago', type: 'ok' as const, message: 'Plugin "sentiment-analyzer" v2.1 installed', area: 'tools' },
]

export const onboardingSteps = [
  { id: 1, label: 'Set up LLM provider', done: true },
  { id: 2, label: 'Connect a channel', done: true },
  { id: 3, label: 'Configure default model', done: true },
  { id: 4, label: 'Add knowledge sources', done: true },
  { id: 5, label: 'Create first workflow', done: false },
  { id: 6, label: 'Enable core tools', done: true },
]

export const providers = [
  { id: 1, name: 'OpenAI', type: 'cloud', apiKey: 'sk-...3xKm', status: 'configured' as const, models: ['gpt-4o', 'gpt-4o-mini', 'o1-preview'] },
  { id: 2, name: 'Anthropic', type: 'cloud', apiKey: 'sk-ant-...7vNp', status: 'configured' as const, models: ['claude-3.5-sonnet', 'claude-3-opus'] },
  { id: 3, name: 'Ollama', type: 'local', apiKey: null, status: 'running' as const, models: ['llama3.1:8b', 'mistral:7b'] },
  { id: 4, name: 'Custom Endpoint', type: 'custom', apiKey: 'tk-...9wRt', status: 'not-configured' as const, models: [] },
]

export const models = [
  { id: 1, name: 'gpt-4o', provider: 'OpenAI', context: '128k tokens', isDefault: true, status: 'active' as const },
  { id: 2, name: 'gpt-4o-mini', provider: 'OpenAI', context: '128k tokens', isDefault: false, status: 'active' as const },
  { id: 3, name: 'claude-3.5-sonnet', provider: 'Anthropic', context: '200k tokens', isDefault: false, status: 'active' as const },
  { id: 4, name: 'o1-preview', provider: 'OpenAI', context: '128k tokens', isDefault: false, status: 'available' as const },
  { id: 5, name: 'llama3.1:8b', provider: 'Ollama', context: '8k tokens', isDefault: false, status: 'active' as const },
  { id: 6, name: 'mistral:7b', provider: 'Ollama', context: '8k tokens', isDefault: false, status: 'active' as const },
]

export const channels = [
  { id: 1, name: 'Telegram', type: 'telegram', status: 'connected' as const, isPrimary: true, details: '@RowBot_support', messages24h: 847 },
  { id: 2, name: 'Discord', type: 'discord', status: 'online' as const, isPrimary: false, details: 'Support Server #general', messages24h: 234 },
  { id: 3, name: 'Slack', type: 'slack', status: 'not-configured' as const, isPrimary: false, details: 'Webhook URL missing', messages24h: 0 },
  { id: 4, name: 'WhatsApp', type: 'whatsapp', status: 'offline' as const, isPrimary: false, details: 'Business API pending', messages24h: 0 },
  { id: 5, name: 'SMS', type: 'sms', status: 'offline' as const, isPrimary: false, details: 'Twilio not linked', messages24h: 0 },
]

export const searchTools = [
  { id: 1, name: 'Web Search', engine: 'searxng', status: 'active' as const, queries24h: 156 },
  { id: 2, name: 'Code Search', engine: 'github', status: 'active' as const, queries24h: 42 },
  { id: 3, name: 'Document Search', engine: 'internal', status: 'active' as const, queries24h: 89 },
]

export const skills = [
  { id: 1, name: 'Smart Router', description: 'Intelligently routes queries to appropriate tools', category: 'routing', enabled: true },
  { id: 2, name: 'Sentiment Analyzer', description: 'Detects emotional tone in user messages', category: 'analysis', enabled: true },
  { id: 3, name: 'Code Generator', description: 'Generates code snippets from descriptions', category: 'generation', enabled: true },
  { id: 4, name: 'Summarizer', description: 'Condenses long conversations and documents', category: 'processing', enabled: false },
  { id: 5, name: 'Translator', description: 'Real-time language translation', category: 'processing', enabled: true },
  { id: 6, name: 'Escalation Handler', description: 'Detects and routes urgent issues', category: 'routing', enabled: true },
]

export const accounts = [
  { id: 1, service: 'GitHub', handle: 'row-bot-org', status: 'connected' as const },
  { id: 2, service: 'Google', handle: 'admin@rowbot.dev', status: 'connected' as const },
  { id: 3, service: 'X (Twitter)', handle: '@RowBotAI', status: 'expired' as const },
]

export const mcpServers = [
  { id: 1, name: 'weather-api', url: 'http://localhost:3001/mcp', status: 'error' as const, tools: 3, lastSeen: '2 min ago' },
  { id: 2, name: 'database-query', url: 'http://localhost:3002/mcp', status: 'active' as const, tools: 5, lastSeen: 'Just now' },
  { id: 3, name: 'file-system', url: 'http://localhost:3003/mcp', status: 'active' as const, tools: 8, lastSeen: 'Just now' },
]

export const plugins = [
  { id: 1, name: 'Sentiment Analyzer', version: 'v2.1', author: 'Row-Bot Team', installed: true },
  { id: 2, name: 'Auto-Tagger', version: 'v1.4', author: 'Community', installed: true },
  { id: 3, name: 'Response Templates', version: 'v3.0', author: 'Row-Bot Team', installed: false },
  { id: 4, name: 'Analytics Dashboard', version: 'v1.0', author: 'Community', installed: false },
]

export const knowledgeEntities = [
  { id: 1, name: 'Product FAQ', type: 'document', connections: 5, status: 'indexed' as const },
  { id: 2, name: 'API Reference', type: 'document', connections: 8, status: 'indexed' as const },
  { id: 3, name: 'Troubleshooting Guide', type: 'document', connections: 3, status: 'indexed' as const },
  { id: 4, name: 'Pricing Info', type: 'document', connections: 4, status: 'indexed' as const },
  { id: 5, name: 'Team Contacts', type: 'entity', connections: 6, status: 'indexed' as const },
  { id: 6, name: 'SLA Policies', type: 'document', connections: 2, status: 'pending' as const },
  { id: 7, name: 'Release Notes', type: 'document', connections: 3, status: 'indexed' as const },
  { id: 8, name: 'Security Protocols', type: 'document', connections: 4, status: 'indexed' as const },
  { id: 9, name: 'Onboarding Flow', type: 'entity', connections: 5, status: 'indexed' as const },
  { id: 10, name: 'Escalation Matrix', type: 'entity', connections: 7, status: 'indexed' as const },
  { id: 11, name: 'Known Issues', type: 'document', connections: 3, status: 'pending' as const },
]

export const documents = [
  { id: 1, name: 'product-faq.pdf', chunks: 156, status: 'indexed' as const, size: '2.4 MB', date: '2025-01-12' },
  { id: 2, name: 'api-reference.md', chunks: 342, status: 'indexed' as const, size: '890 KB', date: '2025-01-10' },
  { id: 3, name: 'troubleshooting.md', chunks: 89, status: 'indexed' as const, size: '456 KB', date: '2025-01-08' },
  { id: 4, name: 'sla-policies.pdf', chunks: 0, status: 'failed' as const, size: '1.2 MB', date: '2025-01-06' },
  { id: 5, name: 'release-notes.md', chunks: 234, status: 'indexed' as const, size: '567 KB', date: '2025-01-05' },
]

export const memoryStats = {
  totalEntities: 11,
  totalConnections: 50,
  documentsIndexed: 821,
  documentsFailed: 1,
  embeddingProvider: 'local',
  embeddingModel: 'all-MiniLM-L6-v2',
  vectorDimensions: 384,
}

export const workflows = [
  { id: 1, name: 'Daily Report', trigger: 'scheduled', triggerDetail: 'Every day 09:00', steps: 4, lastRun: '2 hr ago', status: 'success' as const },
  { id: 2, name: 'Support Escalation', trigger: 'webhook', triggerDetail: 'POST /escalate', steps: 6, lastRun: '5 hr ago', status: 'failed' as const },
  { id: 3, name: 'New User Onboarding', trigger: 'task', triggerDetail: 'User created event', steps: 5, lastRun: '1 day ago', status: 'success' as const },
  { id: 4, name: 'Weekly Analytics', trigger: 'scheduled', triggerDetail: 'Every Monday 08:00', steps: 3, lastRun: '3 days ago', status: 'success' as const },
  { id: 5, name: 'Alert Pipeline', trigger: 'webhook', triggerDetail: 'POST /alert', steps: 7, lastRun: 'Never', status: 'pending' as const },
]

export const systemSettings = {
  coreTools: {
    webSearch: true,
    codeExecution: true,
    fileAccess: true,
    shellAccess: false,
    browserAutomation: true,
  },
  workspace: '/home/rowbot/workspace',
  shellBlocklist: ['rm -rf', 'mkfs', 'dd', ':(){:|:&};:'],
  tunnel: 'active',
  tunnelUrl: 'https://rowbot.loca.lt',
  logLevel: 'info' as const,
}

export const utilityTools = [
  { id: 1, name: 'Database Backup', description: 'Create a snapshot of the current database', lastRun: '1 day ago' },
  { id: 2, name: 'Cache Clear', description: 'Clear all cached responses and embeddings', lastRun: '3 days ago' },
  { id: 3, name: 'Log Export', description: 'Export system logs for analysis', lastRun: '5 days ago' },
  { id: 4, name: 'Config Validator', description: 'Validate all configuration files', lastRun: '1 week ago' },
]

export const preferences = {
  botName: 'Row-Bot',
  botIdentity: 'A helpful support assistant for the Row-Bot platform.',
  selfImprovement: true,
  learningRate: 'moderate',
  feedbackCollection: true,
}

// Activity heatmap: 7 weeks × 7 days of activity intensity (0-4)
export const activityHeatmap: number[][] = (() => {
  const data: number[][] = []
  for (let week = 0; week < 7; week++) {
    const row: number[] = []
    for (let day = 0; day < 7; day++) {
      // Simulate higher activity on weekdays (Mon-Fri = 0-4)
      const isWeekday = day < 5
      const base = isWeekday ? 1.5 : 0.5
      const noise = Math.sin(week * 2.7 + day * 1.3) * 1.5 + 1
      row.push(Math.max(0, Math.min(4, Math.round(base + noise))))
    }
    data.push(row)
  }
  return data
})()

// Performance metrics for Overview area
export const performanceMetrics = [
  { label: 'Avg Response Time', value: '1.2s', trend: -12, unit: 'ms', status: 'good' as const },
  { label: 'Error Rate', value: '0.3%', trend: 5, unit: '%', status: 'good' as const },
  { label: 'Token Usage (24h)', value: '847K', trend: 18, unit: 'tokens', status: 'warn' as const },
  { label: 'Queue Depth', value: '3', trend: 0, unit: 'jobs', status: 'good' as const },
]
