/**
 * Mock API Service — simulates backend calls with realistic delays.
 *
 * Uses seed data from `@/lib/api/mock/seed` and supports full CRUD
 * operations, audit logging, and live-metrics simulation.
 */

import type {
  AreaKey,
  ProviderItem,
  Model,
  ChannelItem,
  WorkflowItem,
  KnowledgeEntityItem,
  Document,
  SearchTool,
  Skill,
  Account,
  McpServer,
  Plugin,
  SystemSettings,
  UtilityTool,
  Preferences,
  MemoryStats,
  KpiCard,
  SystemHealth,
  PerformanceMetric,
  ActivityChartPoint,
  ChannelUsagePoint,
  ModelUsagePoint,
  LiveEvent,
  NotificationItem,
  OnboardingStep,
  AuditEntry,
  LiveMetrics,
  CreateProviderRequest,
  UpdateProviderRequest,
  CreateChannelRequest,
  UpdateChannelRequest,
  CreateWorkflowRequest,
  UpdateWorkflowRequest,
  CreateEntityRequest,
  UpdateEntityRequest,
  UpdateSystemSettingsRequest,
  PaginatedResponse,
} from '@/lib/api/contracts'

import { seedData } from '@/lib/api/mock/seed'

// Re-export all contract types for convenience
export type {
  AreaKey,
  ProviderItem,
  Model,
  ChannelItem,
  WorkflowItem,
  KnowledgeEntityItem,
  Document,
  SearchTool,
  Skill,
  Account,
  McpServer,
  Plugin,
  SystemSettings,
  UtilityTool,
  Preferences,
  MemoryStats,
  KpiCard,
  SystemHealth,
  PerformanceMetric,
  ActivityChartPoint,
  ChannelUsagePoint,
  ModelUsagePoint,
  LiveEvent,
  NotificationItem,
  OnboardingStep,
  AuditEntry,
  LiveMetrics,
  CreateProviderRequest,
  UpdateProviderRequest,
  CreateChannelRequest,
  UpdateChannelRequest,
  CreateWorkflowRequest,
  UpdateWorkflowRequest,
  CreateEntityRequest,
  UpdateEntityRequest,
  UpdateSystemSettingsRequest,
  PaginatedResponse,
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj))
}

interface PaginationParams {
  page?: number
  pageSize?: number
}

function paginate<T>(items: T[], params?: PaginationParams): PaginatedResponse<T> {
  const page = Math.max(1, params?.page ?? 1)
  const pageSize = Math.max(1, params?.pageSize ?? 50)
  const total = items.length
  const start = (page - 1) * pageSize
  const data = items.slice(start, start + pageSize)
  return { data, meta: { page, pageSize, total } }
}

// ---------------------------------------------------------------------------
// MockApiService
// ---------------------------------------------------------------------------

export class MockApiService {
  private data: typeof seedData
  private nextIds: Record<string, number>
  private auditLog: AuditEntry[]

  constructor() {
    // Deep clone so each instance (and the singleton) gets an independent copy
    this.data = deepClone(seedData)

    // Compute starting nextIds from seed data
    this.nextIds = {
      providers: this.maxId(this.data.providers) + 1,
      models: this.maxId(this.data.models) + 1,
      channels: this.maxId(this.data.channels) + 1,
      workflows: this.maxId(this.data.workflows) + 1,
      knowledgeEntities: this.maxId(this.data.knowledgeEntities) + 1,
      documents: this.maxId(this.data.documents) + 1,
      searchTools: this.maxId(this.data.searchTools) + 1,
      skills: this.maxId(this.data.skills) + 1,
      accounts: this.maxId(this.data.accounts) + 1,
      mcpServers: this.maxId(this.data.mcpServers) + 1,
      plugins: this.maxId(this.data.plugins) + 1,
      utilityTools: this.maxId(this.data.utilityTools) + 1,
      notifications: this.maxId(this.data.notifications) + 1,
      recentEvents: this.maxId(this.data.recentEvents) + 1,
      onboardingSteps: this.maxId(this.data.onboardingSteps) + 1,
      auditLog: 1,
    }

    // Build seed audit log (same pattern as admin-store.ts)
    this.auditLog = this.buildSeedAuditLog()
  }

  // ---- Internal helpers ----

  private maxId(items: { id: number }[]): number {
    return items.length === 0 ? 0 : Math.max(...items.map((i) => i.id))
  }

  private async delay(): Promise<void> {
    const ms = Math.floor(Math.random() * 400) + 200 // 200-600ms
    return new Promise((resolve) => setTimeout(resolve, ms))
  }

  private getNextId(entity: string): number {
    const current = this.nextIds[entity] ?? 1
    this.nextIds[entity] = current + 1
    return current
  }

  private audit(
    action: AuditEntry['action'],
    entityType: AuditEntry['entityType'],
    entityName: string,
    description: string,
  ): void {
    const entry: AuditEntry = {
      id: this.getNextId('auditLog'),
      timestamp: Date.now(),
      action,
      entityType,
      entityName,
      description,
      user: 'admin@rowbot.dev',
    }
    this.auditLog = [entry, ...this.auditLog].slice(0, 100)
  }

  private buildSeedAuditLog(): AuditEntry[] {
    const now = Date.now()
    const min = 60 * 1000
    const seeds: Omit<AuditEntry, 'id' | 'user'>[] = [
      {
        timestamp: now - 4 * min,
        action: 'login',
        entityType: 'user',
        entityName: 'admin@rowbot.dev',
        description: 'Signed in to admin console',
      },
      {
        timestamp: now - 12 * min,
        action: 'create',
        entityType: 'workflow',
        entityName: 'Daily Report',
        description: 'Created workflow "Daily Report"',
      },
      {
        timestamp: now - 23 * min,
        action: 'update',
        entityType: 'channel',
        entityName: 'Telegram',
        description: 'Updated Telegram channel',
      },
      {
        timestamp: now - 34 * min,
        action: 'delete',
        entityType: 'plugin',
        entityName: 'legacy-tool',
        description: 'Deleted plugin "legacy-tool"',
      },
      {
        timestamp: now - 47 * min,
        action: 'configure',
        entityType: 'system',
        entityName: 'System Preferences',
        description: 'Updated system preferences',
      },
      {
        timestamp: now - 58 * min,
        action: 'toggle',
        entityType: 'skill',
        entityName: 'summarize-text',
        description: 'Enabled skill "summarize-text"',
      },
    ]
    return seeds
      .map((s, i) => ({
        ...s,
        id: seeds.length - i,
        user: 'admin@rowbot.dev' as const,
      }))
      .sort((a, b) => b.timestamp - a.timestamp)
  }

  // =========================================================================
  // Overview
  // =========================================================================

  async getOverviewMetrics(): Promise<{
    kpiCards: KpiCard[]
    performanceMetrics: PerformanceMetric[]
    systemHealth: SystemHealth
  }> {
    await this.delay()
    return {
      kpiCards: deepClone(this.data.kpiCards),
      performanceMetrics: deepClone(this.data.performanceMetrics),
      systemHealth: deepClone(this.data.systemHealth),
    }
  }

  async getActivityChart(): Promise<ActivityChartPoint[]> {
    await this.delay()
    return deepClone(this.data.activityChart)
  }

  async getChannelUsageChart(): Promise<ChannelUsagePoint[]> {
    await this.delay()
    return deepClone(this.data.channelUsageChart)
  }

  async getModelUsageChart(): Promise<ModelUsagePoint[]> {
    await this.delay()
    return deepClone(this.data.modelUsageChart)
  }

  async getRecentEvents(): Promise<LiveEvent[]> {
    await this.delay()
    return deepClone(this.data.recentEvents)
  }

  async getKpiSparklines(): Promise<Record<string, number[]>> {
    await this.delay()
    return deepClone(this.data.kpiSparklines)
  }

  async getActivityHeatmap(): Promise<number[][]> {
    await this.delay()
    return deepClone(this.data.activityHeatmap)
  }

  // =========================================================================
  // Providers
  // =========================================================================

  async getProviders(params?: PaginationParams): Promise<PaginatedResponse<ProviderItem>> {
    await this.delay()
    return paginate(deepClone(this.data.providers), params)
  }

  async getProvider(id: number): Promise<ProviderItem | null> {
    await this.delay()
    const item = this.data.providers.find((p) => p.id === id)
    return item ? deepClone(item) : null
  }

  async createProvider(data: CreateProviderRequest): Promise<ProviderItem> {
    await this.delay()
    const item: ProviderItem = {
      id: this.getNextId('providers'),
      name: data.name,
      type: data.type,
      apiKey: data.apiKey ?? null,
      endpoint: data.endpoint,
      status: data.status ?? 'not-configured',
      models: data.models ?? [],
    }
    this.data.providers.push(item)
    this.audit('create', 'provider', item.name, `Added provider "${item.name}"`)
    return deepClone(item)
  }

  async updateProvider(id: number, data: UpdateProviderRequest): Promise<ProviderItem> {
    await this.delay()
    const idx = this.data.providers.findIndex((p) => p.id === id)
    if (idx === -1) throw new Error(`Provider ${id} not found`)
    this.data.providers[idx] = { ...this.data.providers[idx], ...data }
    this.audit('update', 'provider', this.data.providers[idx].name, `Updated provider "${this.data.providers[idx].name}"`)
    return deepClone(this.data.providers[idx])
  }

  async deleteProvider(id: number): Promise<void> {
    await this.delay()
    const item = this.data.providers.find((p) => p.id === id)
    this.data.providers = this.data.providers.filter((p) => p.id !== id)
    this.audit('delete', 'provider', item?.name ?? `#${id}`, `Deleted provider "${item?.name ?? `#${id}`}"`)
  }

  // =========================================================================
  // Models
  // =========================================================================

  async getModels(): Promise<Model[]> {
    await this.delay()
    return deepClone(this.data.models)
  }

  async getModel(id: number): Promise<Model | null> {
    await this.delay()
    const item = this.data.models.find((m) => m.id === id)
    return item ? deepClone(item) : null
  }

  // =========================================================================
  // Channels
  // =========================================================================

  async getChannels(params?: PaginationParams): Promise<PaginatedResponse<ChannelItem>> {
    await this.delay()
    return paginate(deepClone(this.data.channels), params)
  }

  async getChannel(id: number): Promise<ChannelItem | null> {
    await this.delay()
    const item = this.data.channels.find((c) => c.id === id)
    return item ? deepClone(item) : null
  }

  async createChannel(data: CreateChannelRequest): Promise<ChannelItem> {
    await this.delay()
    const item: ChannelItem = {
      id: this.getNextId('channels'),
      name: data.name,
      type: data.type,
      status: data.status ?? 'not-configured',
      isPrimary: data.isPrimary ?? false,
      details: data.details ?? '',
      messages24h: data.messages24h ?? 0,
    }
    this.data.channels.push(item)
    this.audit('create', 'channel', item.name, `Connected channel "${item.name}"`)
    return deepClone(item)
  }

  async updateChannel(id: number, data: UpdateChannelRequest): Promise<ChannelItem> {
    await this.delay()
    const idx = this.data.channels.findIndex((c) => c.id === id)
    if (idx === -1) throw new Error(`Channel ${id} not found`)
    this.data.channels[idx] = { ...this.data.channels[idx], ...data }
    this.audit('update', 'channel', this.data.channels[idx].name, `Updated channel "${this.data.channels[idx].name}"`)
    return deepClone(this.data.channels[idx])
  }

  async deleteChannel(id: number): Promise<void> {
    await this.delay()
    const item = this.data.channels.find((c) => c.id === id)
    this.data.channels = this.data.channels.filter((c) => c.id !== id)
    this.audit('delete', 'channel', item?.name ?? `#${id}`, `Deleted channel "${item?.name ?? `#${id}`}"`)
  }

  // =========================================================================
  // Workflows
  // =========================================================================

  async getWorkflows(params?: PaginationParams): Promise<PaginatedResponse<WorkflowItem>> {
    await this.delay()
    return paginate(deepClone(this.data.workflows), params)
  }

  async getWorkflow(id: number): Promise<WorkflowItem | null> {
    await this.delay()
    const item = this.data.workflows.find((w) => w.id === id)
    return item ? deepClone(item) : null
  }

  async createWorkflow(data: CreateWorkflowRequest): Promise<WorkflowItem> {
    await this.delay()
    const item: WorkflowItem = {
      id: this.getNextId('workflows'),
      name: data.name,
      trigger: data.trigger,
      triggerDetail: data.triggerDetail,
      description: data.description ?? '',
      steps: data.steps ?? 1,
      lastRun: data.lastRun ?? 'Never',
      status: data.status ?? 'pending',
    }
    this.data.workflows.push(item)
    this.audit('create', 'workflow', item.name, `Created workflow "${item.name}"`)
    return deepClone(item)
  }

  async updateWorkflow(id: number, data: UpdateWorkflowRequest): Promise<WorkflowItem> {
    await this.delay()
    const idx = this.data.workflows.findIndex((w) => w.id === id)
    if (idx === -1) throw new Error(`Workflow ${id} not found`)
    this.data.workflows[idx] = { ...this.data.workflows[idx], ...data }
    this.audit('update', 'workflow', this.data.workflows[idx].name, `Updated workflow "${this.data.workflows[idx].name}"`)
    return deepClone(this.data.workflows[idx])
  }

  async deleteWorkflow(id: number): Promise<void> {
    await this.delay()
    const item = this.data.workflows.find((w) => w.id === id)
    this.data.workflows = this.data.workflows.filter((w) => w.id !== id)
    this.audit('delete', 'workflow', item?.name ?? `#${id}`, `Deleted workflow "${item?.name ?? `#${id}`}"`)
  }

  async reorderWorkflows(ids: number[]): Promise<void> {
    await this.delay()
    const reordered: WorkflowItem[] = []
    for (const id of ids) {
      const found = this.data.workflows.find((w) => w.id === id)
      if (found) reordered.push(found)
    }
    // Append any that weren't in the ids list
    for (const w of this.data.workflows) {
      if (!ids.includes(w.id)) reordered.push(w)
    }
    this.data.workflows = reordered
    this.audit('reorder', 'workflow', `${ids.length} workflow(s)`, 'Reordered workflow sequence')
  }

  async runWorkflow(id: number): Promise<WorkflowItem> {
    await this.delay()
    const idx = this.data.workflows.findIndex((w) => w.id === id)
    if (idx === -1) throw new Error(`Workflow ${id} not found`)
    // 80% chance success, 20% chance failed
    this.data.workflows[idx].status = Math.random() > 0.2 ? 'success' : 'failed'
    this.data.workflows[idx].lastRun = 'Just now'
    this.audit('run', 'workflow', this.data.workflows[idx].name, `Ran workflow "${this.data.workflows[idx].name}" — ${this.data.workflows[idx].status}`)
    return deepClone(this.data.workflows[idx])
  }

  // =========================================================================
  // Knowledge
  // =========================================================================

  async getKnowledgeEntities(params?: PaginationParams): Promise<PaginatedResponse<KnowledgeEntityItem>> {
    await this.delay()
    return paginate(deepClone(this.data.knowledgeEntities), params)
  }

  async createEntity(data: CreateEntityRequest): Promise<KnowledgeEntityItem> {
    await this.delay()
    const item: KnowledgeEntityItem = {
      id: this.getNextId('knowledgeEntities'),
      name: data.name,
      type: data.type,
      content: data.content,
      connections: data.connections ?? 0,
      status: data.status ?? 'pending',
    }
    this.data.knowledgeEntities.push(item)
    this.audit('create', 'entity', item.name, `Added knowledge entity "${item.name}"`)
    return deepClone(item)
  }

  async updateEntity(id: number, data: UpdateEntityRequest): Promise<KnowledgeEntityItem> {
    await this.delay()
    const idx = this.data.knowledgeEntities.findIndex((e) => e.id === id)
    if (idx === -1) throw new Error(`Entity ${id} not found`)
    this.data.knowledgeEntities[idx] = { ...this.data.knowledgeEntities[idx], ...data }
    this.audit('update', 'entity', this.data.knowledgeEntities[idx].name, `Updated knowledge entity "${this.data.knowledgeEntities[idx].name}"`)
    return deepClone(this.data.knowledgeEntities[idx])
  }

  async deleteEntity(id: number): Promise<void> {
    await this.delay()
    const item = this.data.knowledgeEntities.find((e) => e.id === id)
    this.data.knowledgeEntities = this.data.knowledgeEntities.filter((e) => e.id !== id)
    this.audit('delete', 'entity', item?.name ?? `#${id}`, `Deleted knowledge entity "${item?.name ?? `#${id}`}"`)
  }

  async getDocuments(): Promise<Document[]> {
    await this.delay()
    return deepClone(this.data.documents)
  }

  async getMemoryStats(): Promise<MemoryStats> {
    await this.delay()
    return deepClone(this.data.memoryStats)
  }

  // =========================================================================
  // Tools
  // =========================================================================

  async getSearchTools(): Promise<SearchTool[]> {
    await this.delay()
    return deepClone(this.data.searchTools)
  }

  async getSkills(): Promise<Skill[]> {
    await this.delay()
    return deepClone(this.data.skills)
  }

  async toggleSkill(id: number): Promise<Skill> {
    await this.delay()
    const idx = this.data.skills.findIndex((s) => s.id === id)
    if (idx === -1) throw new Error(`Skill ${id} not found`)
    this.data.skills[idx].enabled = !this.data.skills[idx].enabled
    const action = this.data.skills[idx].enabled ? 'Enabled' : 'Disabled'
    this.audit('toggle', 'skill', this.data.skills[idx].name, `${action} skill "${this.data.skills[idx].name}"`)
    return deepClone(this.data.skills[idx])
  }

  async getAccounts(): Promise<Account[]> {
    await this.delay()
    return deepClone(this.data.accounts)
  }

  async getMcpServers(): Promise<McpServer[]> {
    await this.delay()
    return deepClone(this.data.mcpServers)
  }

  async getPlugins(): Promise<Plugin[]> {
    await this.delay()
    return deepClone(this.data.plugins)
  }

  async togglePlugin(id: number): Promise<Plugin> {
    await this.delay()
    const idx = this.data.plugins.findIndex((p) => p.id === id)
    if (idx === -1) throw new Error(`Plugin ${id} not found`)
    this.data.plugins[idx].installed = !this.data.plugins[idx].installed
    const action = this.data.plugins[idx].installed ? 'Installed' : 'Uninstalled'
    this.audit('toggle', 'plugin', this.data.plugins[idx].name, `${action} plugin "${this.data.plugins[idx].name}"`)
    return deepClone(this.data.plugins[idx])
  }

  // =========================================================================
  // System
  // =========================================================================

  async getSystemSettings(): Promise<SystemSettings> {
    await this.delay()
    return deepClone(this.data.systemSettings)
  }

  async updateSystemSettings(data: UpdateSystemSettingsRequest): Promise<SystemSettings> {
    await this.delay()
    this.data.systemSettings = {
      ...this.data.systemSettings,
      ...data,
      coreTools: data.coreTools
        ? { ...this.data.systemSettings.coreTools, ...data.coreTools }
        : this.data.systemSettings.coreTools,
    }
    this.audit('configure', 'system', 'System Settings', 'Updated system settings')
    return deepClone(this.data.systemSettings)
  }

  async getUtilityTools(): Promise<UtilityTool[]> {
    await this.delay()
    return deepClone(this.data.utilityTools)
  }

  async runUtilityTool(id: number): Promise<UtilityTool> {
    await this.delay()
    const idx = this.data.utilityTools.findIndex((t) => t.id === id)
    if (idx === -1) throw new Error(`Utility tool ${id} not found`)
    this.data.utilityTools[idx].lastRun = 'Just now'
    this.audit('run', 'system', this.data.utilityTools[idx].name, `Ran utility "${this.data.utilityTools[idx].name}"`)
    return deepClone(this.data.utilityTools[idx])
  }

  async getPreferences(): Promise<Preferences> {
    await this.delay()
    return deepClone(this.data.preferences)
  }

  async updatePreferences(data: Partial<Preferences>): Promise<Preferences> {
    await this.delay()
    this.data.preferences = { ...this.data.preferences, ...data }
    this.audit('configure', 'system', 'System Preferences', 'Updated system preferences')
    return deepClone(this.data.preferences)
  }

  // =========================================================================
  // Audit
  // =========================================================================

  async getAuditLog(params?: PaginationParams): Promise<PaginatedResponse<AuditEntry>> {
    await this.delay()
    return paginate(deepClone(this.auditLog), params)
  }

  // =========================================================================
  // Notifications
  // =========================================================================

  async getNotifications(): Promise<NotificationItem[]> {
    await this.delay()
    return deepClone(this.data.notifications)
  }

  async dismissNotification(id: number): Promise<void> {
    await this.delay()
    this.data.notifications = this.data.notifications.filter((n) => n.id !== id)
  }

  async markAllNotificationsRead(): Promise<void> {
    await this.delay()
    this.data.notifications = this.data.notifications.map((n) => ({ ...n, read: true }))
  }

  // =========================================================================
  // Live (SSE simulation)
  // =========================================================================

  async getLiveMetrics(): Promise<LiveMetrics> {
    await this.delay()
    // Simulate live metric fluctuation
    const msgDelta = Math.floor(Math.random() * 5) + 1
    const queryDelta = Math.floor(Math.random() * 4)
    const wfDelta = Math.random() > 0.7 ? 1 : 0
    return {
      messages: 1081 + msgDelta,
      queries: 287 + queryDelta,
      activeWorkflows: 2 + wfDelta,
      pulse: Date.now(),
    }
  }

  // =========================================================================
  // Import
  // =========================================================================

  async importWorkflows(items: Record<string, any>[]): Promise<WorkflowItem[]> {
    await this.delay()
    const created: WorkflowItem[] = []
    for (const raw of items) {
      const item: WorkflowItem = {
        id: this.getNextId('workflows'),
        name: String(raw.name ?? 'Imported Workflow'),
        trigger: normalizeWorkflowTrigger(raw.trigger),
        triggerDetail: String(raw.triggerDetail ?? raw.trigger_detail ?? ''),
        description: raw.description ? String(raw.description) : '',
        steps: typeof raw.steps === 'number' ? raw.steps : 1,
        lastRun: String(raw.lastRun ?? raw.last_run ?? 'Never'),
        status: normalizeWorkflowStatus(raw.status),
      }
      this.data.workflows.push(item)
      created.push(deepClone(item))
    }
    this.audit('create', 'workflow', `${items.length} workflow(s)`, `Imported ${items.length} workflow${items.length === 1 ? '' : 's'}`)
    return created
  }

  async importProviders(items: Record<string, any>[]): Promise<ProviderItem[]> {
    await this.delay()
    const created: ProviderItem[] = []
    for (const raw of items) {
      const item: ProviderItem = {
        id: this.getNextId('providers'),
        name: String(raw.name ?? 'Imported Provider'),
        type: normalizeProviderType(raw.type),
        apiKey: raw.apiKey === null || raw.apiKey === undefined ? (raw.api_key ?? null) : String(raw.apiKey),
        endpoint: raw.endpoint ? String(raw.endpoint) : undefined,
        status: normalizeProviderStatus(raw.status),
        models: normalizeStringArray(raw.models),
      }
      this.data.providers.push(item)
      created.push(deepClone(item))
    }
    this.audit('create', 'provider', `${items.length} provider(s)`, `Imported ${items.length} provider${items.length === 1 ? '' : 's'}`)
    return created
  }

  async importChannels(items: Record<string, any>[]): Promise<ChannelItem[]> {
    await this.delay()
    const created: ChannelItem[] = []
    for (const raw of items) {
      const item: ChannelItem = {
        id: this.getNextId('channels'),
        name: String(raw.name ?? 'Imported Channel'),
        type: normalizeChannelType(raw.type),
        status: normalizeChannelStatus(raw.status),
        isPrimary: Boolean(raw.isPrimary ?? raw.is_primary ?? false),
        details: String(raw.details ?? ''),
        messages24h: typeof raw.messages24h === 'number' ? raw.messages24h : (raw.messages_24h ?? 0),
      }
      this.data.channels.push(item)
      created.push(deepClone(item))
    }
    this.audit('create', 'channel', `${items.length} channel(s)`, `Imported ${items.length} channel${items.length === 1 ? '' : 's'}`)
    return created
  }

  async importEntities(items: Record<string, any>[]): Promise<KnowledgeEntityItem[]> {
    await this.delay()
    const created: KnowledgeEntityItem[] = []
    for (const raw of items) {
      const item: KnowledgeEntityItem = {
        id: this.getNextId('knowledgeEntities'),
        name: String(raw.name ?? 'Imported Entity'),
        type: normalizeEntityType(raw.type),
        content: raw.content ? String(raw.content) : undefined,
        connections: typeof raw.connections === 'number' ? raw.connections : 0,
        status: normalizeEntityStatus(raw.status),
      }
      this.data.knowledgeEntities.push(item)
      created.push(deepClone(item))
    }
    this.audit('create', 'entity', `${items.length} entity(s)`, `Imported ${items.length} entit${items.length === 1 ? 'y' : 'ies'}`)
    return created
  }
}

// ---------------------------------------------------------------------------
// Import normalization helpers (mirrors admin-store.ts logic)
// ---------------------------------------------------------------------------

function normalizeWorkflowTrigger(raw: unknown): WorkflowItem['trigger'] {
  const v = String(raw ?? '').toLowerCase()
  if (v === 'scheduled' || v === 'webhook' || v === 'task') return v
  return 'task'
}

function normalizeWorkflowStatus(raw: unknown): WorkflowItem['status'] {
  const v = String(raw ?? '').toLowerCase()
  if (v === 'success' || v === 'failed' || v === 'pending') return v
  return 'pending'
}

function normalizeProviderType(raw: unknown): ProviderItem['type'] {
  const v = String(raw ?? '').toLowerCase()
  if (v === 'cloud' || v === 'local' || v === 'custom') return v
  return 'custom'
}

function normalizeProviderStatus(raw: unknown): ProviderItem['status'] {
  const v = String(raw ?? '').toLowerCase()
  if (v === 'configured' || v === 'running' || v === 'not-configured') return v
  return 'not-configured'
}

function normalizeChannelType(raw: unknown): ChannelItem['type'] {
  const v = String(raw ?? '').toLowerCase()
  if (v === 'telegram' || v === 'discord' || v === 'slack' || v === 'whatsapp' || v === 'sms') return v
  return 'telegram'
}

function normalizeChannelStatus(raw: unknown): ChannelItem['status'] {
  const v = String(raw ?? '').toLowerCase()
  if (v === 'connected' || v === 'online' || v === 'not-configured' || v === 'offline') return v
  return 'not-configured'
}

function normalizeEntityType(raw: unknown): KnowledgeEntityItem['type'] {
  const v = String(raw ?? '').toLowerCase()
  if (v === 'document' || v === 'entity') return v
  return 'document'
}

function normalizeEntityStatus(raw: unknown): KnowledgeEntityItem['status'] {
  const v = String(raw ?? '').toLowerCase()
  if (v === 'indexed' || v === 'pending' || v === 'failed') return v
  return 'pending'
}

function normalizeStringArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((v) => String(v)).filter((v) => v.length > 0)
  }
  if (typeof raw === 'string') {
    return raw
      .split(/[\n,]/)
      .map((v) => v.trim())
      .filter((v) => v.length > 0)
  }
  return []
}

// ---------------------------------------------------------------------------
// Singleton export
// ---------------------------------------------------------------------------

export const mockApi = new MockApiService()
