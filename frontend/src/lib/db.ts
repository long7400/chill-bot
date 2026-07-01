import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: ['query'],
  })

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db

/**
 * Seed the database with demo data from admin-data.ts.
 * Safe to call multiple times — skips if data already exists.
 */
export async function seedDatabase() {
  // Avoid re-seeding if any providers already exist
  const existing = await db.provider.count()
  if (existing > 0) return

  await db.provider.createMany({
    data: [
      { id: 1, name: 'OpenAI', type: 'cloud', apiKey: 'sk-...3xKm', status: 'configured', models: JSON.stringify(['gpt-4o', 'gpt-4o-mini', 'o1-preview']) },
      { id: 2, name: 'Anthropic', type: 'cloud', apiKey: 'sk-ant-...7vNp', status: 'configured', models: JSON.stringify(['claude-3.5-sonnet', 'claude-3-opus']) },
      { id: 3, name: 'Ollama', type: 'local', status: 'running', models: JSON.stringify(['llama3.1:8b', 'mistral:7b']) },
      { id: 4, name: 'Custom Endpoint', type: 'custom', apiKey: 'tk-...9wRt', status: 'not-configured', models: '[]' },
    ],
  })

  await db.model.createMany({
    data: [
      { id: 1, name: 'gpt-4o', provider: 'OpenAI', context: '128k tokens', isDefault: true, status: 'active' },
      { id: 2, name: 'gpt-4o-mini', provider: 'OpenAI', context: '128k tokens', isDefault: false, status: 'active' },
      { id: 3, name: 'claude-3.5-sonnet', provider: 'Anthropic', context: '200k tokens', isDefault: false, status: 'active' },
      { id: 4, name: 'o1-preview', provider: 'OpenAI', context: '128k tokens', isDefault: false, status: 'available' },
      { id: 5, name: 'llama3.1:8b', provider: 'Ollama', context: '8k tokens', isDefault: false, status: 'active' },
      { id: 6, name: 'mistral:7b', provider: 'Ollama', context: '8k tokens', isDefault: false, status: 'active' },
    ],
  })

  await db.channel.createMany({
    data: [
      { id: 1, name: 'Telegram', type: 'telegram', status: 'connected', isPrimary: true, details: '@RowBot_support', messages24h: 847 },
      { id: 2, name: 'Discord', type: 'discord', status: 'online', isPrimary: false, details: 'Support Server #general', messages24h: 234 },
      { id: 3, name: 'Slack', type: 'slack', status: 'not-configured', isPrimary: false, details: 'Webhook URL missing', messages24h: 0 },
      { id: 4, name: 'WhatsApp', type: 'whatsapp', status: 'offline', isPrimary: false, details: 'Business API pending', messages24h: 0 },
      { id: 5, name: 'SMS', type: 'sms', status: 'offline', isPrimary: false, details: 'Twilio not linked', messages24h: 0 },
    ],
  })

  await db.workflow.createMany({
    data: [
      { id: 1, name: 'Daily Report', trigger: 'scheduled', triggerDetail: 'Every day 09:00', steps: 4, lastRun: '2 hr ago', status: 'success', sortOrder: 0 },
      { id: 2, name: 'Support Escalation', trigger: 'webhook', triggerDetail: 'POST /escalate', steps: 6, lastRun: '5 hr ago', status: 'failed', sortOrder: 1 },
      { id: 3, name: 'New User Onboarding', trigger: 'task', triggerDetail: 'User created event', steps: 5, lastRun: '1 day ago', status: 'success', sortOrder: 2 },
      { id: 4, name: 'Weekly Analytics', trigger: 'scheduled', triggerDetail: 'Every Monday 08:00', steps: 3, lastRun: '3 days ago', status: 'success', sortOrder: 3 },
      { id: 5, name: 'Alert Pipeline', trigger: 'webhook', triggerDetail: 'POST /alert', steps: 7, lastRun: 'Never', status: 'pending', sortOrder: 4 },
    ],
  })

  await db.knowledgeEntity.createMany({
    data: [
      { id: 1, name: 'Product FAQ', type: 'document', connections: 5, status: 'indexed' },
      { id: 2, name: 'API Reference', type: 'document', connections: 8, status: 'indexed' },
      { id: 3, name: 'Troubleshooting Guide', type: 'document', connections: 3, status: 'indexed' },
      { id: 4, name: 'Pricing Info', type: 'document', connections: 4, status: 'indexed' },
      { id: 5, name: 'Team Contacts', type: 'entity', connections: 6, status: 'indexed' },
      { id: 6, name: 'SLA Policies', type: 'document', connections: 2, status: 'pending' },
      { id: 7, name: 'Release Notes', type: 'document', connections: 3, status: 'indexed' },
      { id: 8, name: 'Security Protocols', type: 'document', connections: 4, status: 'indexed' },
      { id: 9, name: 'Onboarding Flow', type: 'entity', connections: 5, status: 'indexed' },
      { id: 10, name: 'Escalation Matrix', type: 'entity', connections: 7, status: 'indexed' },
      { id: 11, name: 'Known Issues', type: 'document', connections: 3, status: 'pending' },
    ],
  })

  await db.document.createMany({
    data: [
      { id: 1, name: 'product-faq.pdf', chunks: 156, status: 'indexed', size: '2.4 MB', date: '2025-01-12' },
      { id: 2, name: 'api-reference.md', chunks: 342, status: 'indexed', size: '890 KB', date: '2025-01-10' },
      { id: 3, name: 'troubleshooting.md', chunks: 89, status: 'indexed', size: '456 KB', date: '2025-01-08' },
      { id: 4, name: 'sla-policies.pdf', chunks: 0, status: 'failed', size: '1.2 MB', date: '2025-01-06' },
      { id: 5, name: 'release-notes.md', chunks: 234, status: 'indexed', size: '567 KB', date: '2025-01-05' },
    ],
  })

  await db.searchTool.createMany({
    data: [
      { id: 1, name: 'Web Search', engine: 'searxng', status: 'active', queries24h: 156 },
      { id: 2, name: 'Code Search', engine: 'github', status: 'active', queries24h: 42 },
      { id: 3, name: 'Document Search', engine: 'internal', status: 'active', queries24h: 89 },
    ],
  })

  await db.skill.createMany({
    data: [
      { id: 1, name: 'Smart Router', description: 'Intelligently routes queries to appropriate tools', category: 'routing', enabled: true },
      { id: 2, name: 'Sentiment Analyzer', description: 'Detects emotional tone in user messages', category: 'analysis', enabled: true },
      { id: 3, name: 'Code Generator', description: 'Generates code snippets from descriptions', category: 'generation', enabled: true },
      { id: 4, name: 'Summarizer', description: 'Condenses long conversations and documents', category: 'processing', enabled: false },
      { id: 5, name: 'Translator', description: 'Real-time language translation', category: 'processing', enabled: true },
      { id: 6, name: 'Escalation Handler', description: 'Detects and routes urgent issues', category: 'routing', enabled: true },
    ],
  })

  await db.account.createMany({
    data: [
      { id: 1, service: 'GitHub', handle: 'row-bot-org', status: 'connected' },
      { id: 2, service: 'Google', handle: 'admin@rowbot.dev', status: 'connected' },
      { id: 3, service: 'X (Twitter)', handle: '@RowBotAI', status: 'expired' },
    ],
  })

  await db.mcpServer.createMany({
    data: [
      { id: 1, name: 'weather-api', url: 'http://localhost:3001/mcp', status: 'error', tools: 3, lastSeen: '2 min ago' },
      { id: 2, name: 'database-query', url: 'http://localhost:3002/mcp', status: 'active', tools: 5, lastSeen: 'Just now' },
      { id: 3, name: 'file-system', url: 'http://localhost:3003/mcp', status: 'active', tools: 8, lastSeen: 'Just now' },
    ],
  })

  await db.plugin.createMany({
    data: [
      { id: 1, name: 'Sentiment Analyzer', version: 'v2.1', author: 'Row-Bot Team', installed: true },
      { id: 2, name: 'Auto-Tagger', version: 'v1.4', author: 'Community', installed: true },
      { id: 3, name: 'Response Templates', version: 'v3.0', author: 'Row-Bot Team', installed: false },
      { id: 4, name: 'Analytics Dashboard', version: 'v1.0', author: 'Community', installed: false },
    ],
  })

  await db.systemSetting.createMany({
    data: [
      { id: 1, key: 'coreTools', value: JSON.stringify({ webSearch: true, codeExecution: true, fileAccess: true, shellAccess: false, browserAutomation: true }) },
      { id: 2, key: 'workspace', value: JSON.stringify('/home/rowbot/workspace') },
      { id: 3, key: 'shellBlocklist', value: JSON.stringify(['rm -rf', 'mkfs', 'dd', ':(){:|:&};:']) },
      { id: 4, key: 'tunnel', value: JSON.stringify('active') },
      { id: 5, key: 'tunnelUrl', value: JSON.stringify('https://rowbot.loca.lt') },
      { id: 6, key: 'logLevel', value: JSON.stringify('info') },
      { id: 7, key: 'preferences', value: JSON.stringify({ botName: 'Row-Bot', botIdentity: 'A helpful support assistant for the Row-Bot platform.', selfImprovement: true, learningRate: 'moderate', feedbackCollection: true }) },
    ],
  })

  await db.auditLog.createMany({
    data: [
      { action: 'update', entityType: 'provider', entityName: 'OpenAI', description: 'API key updated', user: 'admin@rowbot.dev' },
      { action: 'create', entityType: 'workflow', entityName: 'Daily Report', description: 'Workflow created', user: 'admin@rowbot.dev' },
      { action: 'delete', entityType: 'document', entityName: 'old-faq.pdf', description: 'Document removed', user: 'admin@rowbot.dev' },
      { action: 'update', entityType: 'channel', entityName: 'Discord', description: 'Status changed to online', user: 'admin@rowbot.dev' },
      { action: 'error', entityType: 'mcpServer', entityName: 'weather-api', description: 'Connection failed', user: 'admin@rowbot.dev' },
    ],
  })

  await db.notification.createMany({
    data: [
      { type: 'error', title: 'MCP Server Connection Failed', message: 'weather-api server has been unreachable for 2 minutes', time: '2 min ago', area: 'tools', read: false },
      { type: 'warn', title: 'Discord Latency High', message: 'Channel latency above 450ms threshold', time: '15 min ago', area: 'channels', read: false },
      { type: 'ok', title: 'Workflow Completed', message: 'daily-report ran successfully with 4 steps', time: '32 min ago', area: 'workflows', read: false },
      { type: 'warn', title: 'Slack Not Configured', message: 'Webhook URL missing — channel inactive', time: '2 hr ago', area: 'channels', read: true },
      { type: 'error', title: 'Workflow Failed', message: 'support-escalation failed at step 3', time: '5 hr ago', area: 'workflows', read: true },
    ],
  })

  await db.utilityTool.createMany({
    data: [
      { id: 1, name: 'Database Backup', description: 'Create a snapshot of the current database', lastRun: '1 day ago' },
      { id: 2, name: 'Cache Clear', description: 'Clear all cached responses and embeddings', lastRun: '3 days ago' },
      { id: 3, name: 'Log Export', description: 'Export system logs for analysis', lastRun: '5 days ago' },
      { id: 4, name: 'Config Validator', description: 'Validate all configuration files', lastRun: '1 week ago' },
    ],
  })
}
