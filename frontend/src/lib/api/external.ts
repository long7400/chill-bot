/**
 * External Backend API Adapter
 *
 * Service layer that abstracts the actual backend API calls.
 * Currently delegates to the Mock API service, but can be swapped
 * to a real backend by changing the `adapter` implementation.
 *
 * Usage:
 *   import { externalApi } from '@/lib/api/external'
 *   const providers = await externalApi.getProviders()
 *
 * When the real backend is ready, just change `createAdapter('mock')`
 * to `createAdapter('external')` and provide the base URL.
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
} from '@/lib/api/contracts'
import { mockApi } from '@/lib/api/mock'

// ---------------------------------------------------------------------------
// Adapter interface — defines the contract for any backend
// ---------------------------------------------------------------------------

export interface BackendAdapter {
  // Overview
  getOverviewMetrics(): Promise<{
    kpiCards: KpiCard[]
    performanceMetrics: PerformanceMetric[]
    systemHealth: SystemHealth
  }>
  getActivityChart(): Promise<ActivityChartPoint[]>
  getChannelUsageChart(): Promise<ChannelUsagePoint[]>
  getModelUsageChart(): Promise<ModelUsagePoint[]>
  getRecentEvents(): Promise<LiveEvent[]>
  getKpiSparklines(): Promise<Record<string, number[]>>
  getActivityHeatmap(): Promise<number[][]>

  // Providers
  getProviders(): Promise<ProviderItem[]>
  getModels(): Promise<Model[]>
  createProvider(data: CreateProviderRequest): Promise<ProviderItem>
  updateProvider(id: number, data: UpdateProviderRequest): Promise<ProviderItem>
  deleteProvider(id: number): Promise<void>

  // Channels
  getChannels(): Promise<ChannelItem[]>
  getChannel(id: number): Promise<ChannelItem | null>
  createChannel(data: CreateChannelRequest): Promise<ChannelItem>
  updateChannel(id: number, data: UpdateChannelRequest): Promise<ChannelItem>
  deleteChannel(id: number): Promise<void>

  // Workflows
  getWorkflows(): Promise<WorkflowItem[]>
  getWorkflow(id: number): Promise<WorkflowItem | null>
  createWorkflow(data: CreateWorkflowRequest): Promise<WorkflowItem>
  updateWorkflow(id: number, data: UpdateWorkflowRequest): Promise<WorkflowItem>
  deleteWorkflow(id: number): Promise<void>
  reorderWorkflows(ids: number[]): Promise<void>
  runWorkflow(id: number): Promise<{ success: boolean; message: string }>

  // Knowledge
  getKnowledgeEntities(): Promise<KnowledgeEntityItem[]>
  getDocuments(): Promise<Document[]>
  getMemoryStats(): Promise<MemoryStats>
  createEntity(data: CreateEntityRequest): Promise<KnowledgeEntityItem>
  updateEntity(id: number, data: UpdateEntityRequest): Promise<KnowledgeEntityItem>
  deleteEntity(id: number): Promise<void>

  // Tools
  getTools(): Promise<{
    searchTools: SearchTool[]
    skills: Skill[]
    accounts: Account[]
    mcpServers: McpServer[]
    plugins: Plugin[]
  }>
  toggleSkill(id: number, enabled: boolean): Promise<void>
  togglePlugin(id: number, installed: boolean): Promise<void>

  // System
  getSystemSettings(): Promise<SystemSettings>
  updateSystemSettings(data: UpdateSystemSettingsRequest): Promise<SystemSettings>
  getUtilityTools(): Promise<UtilityTool[]>
  runUtilityTool(id: number): Promise<{ success: boolean }>
  getPreferences(): Promise<Preferences>
  updatePreferences(data: Partial<Preferences>): Promise<Preferences>

  // Notifications
  getNotifications(): Promise<NotificationItem[]>
  dismissNotification(id: number): Promise<void>
  markAllNotificationsRead(): Promise<void>

  // Audit
  getAuditLog(): Promise<AuditEntry[]>
}

// ---------------------------------------------------------------------------
// Mock adapter — delegates to the in-memory MockApiService
// ---------------------------------------------------------------------------

function createMockAdapter(): BackendAdapter {
  // Wrap paginated methods to return just the data array for backward compatibility
  return {
    // Overview
    getOverviewMetrics: () => mockApi.getOverviewMetrics(),
    getActivityChart: () => mockApi.getActivityChart(),
    getChannelUsageChart: () => mockApi.getChannelUsageChart(),
    getModelUsageChart: () => mockApi.getModelUsageChart(),
    getRecentEvents: () => mockApi.getRecentEvents(),
    getKpiSparklines: () => mockApi.getKpiSparklines(),
    getActivityHeatmap: () => mockApi.getActivityHeatmap(),

    // Providers
    getProviders: () => mockApi.getProviders().then((r) => r.data),
    getModels: () => mockApi.getModels(),
    createProvider: (data) => mockApi.createProvider(data),
    updateProvider: (id, data) => mockApi.updateProvider(id, data),
    deleteProvider: (id) => mockApi.deleteProvider(id),

    // Channels
    getChannels: () => mockApi.getChannels().then((r) => r.data),
    getChannel: (id) => mockApi.getChannel(id),
    createChannel: (data) => mockApi.createChannel(data),
    updateChannel: (id, data) => mockApi.updateChannel(id, data),
    deleteChannel: (id) => mockApi.deleteChannel(id),

    // Workflows
    getWorkflows: () => mockApi.getWorkflows().then((r) => r.data),
    getWorkflow: (id) => mockApi.getWorkflow(id),
    createWorkflow: (data) => mockApi.createWorkflow(data),
    updateWorkflow: (id, data) => mockApi.updateWorkflow(id, data),
    deleteWorkflow: (id) => mockApi.deleteWorkflow(id),
    reorderWorkflows: (ids) => mockApi.reorderWorkflows(ids),
    runWorkflow: (id) => mockApi.runWorkflow(id).then((w) => ({ success: w.status === 'success', message: `Workflow ${w.name}: ${w.status}` })),

    // Knowledge
    getKnowledgeEntities: () => mockApi.getKnowledgeEntities().then((r) => r.data),
    getDocuments: () => mockApi.getDocuments(),
    getMemoryStats: () => mockApi.getMemoryStats(),
    createEntity: (data) => mockApi.createEntity(data),
    updateEntity: (id, data) => mockApi.updateEntity(id, data),
    deleteEntity: (id) => mockApi.deleteEntity(id),

    // Tools
    getTools: async () => {
      const [searchTools, skills, accounts, mcpServers, plugins] = await Promise.all([
        mockApi.getSearchTools(),
        mockApi.getSkills(),
        mockApi.getAccounts(),
        mockApi.getMcpServers(),
        mockApi.getPlugins(),
      ])
      return { searchTools, skills, accounts, mcpServers, plugins }
    },
    toggleSkill: async (id, _enabled) => { await mockApi.toggleSkill(id) },
    togglePlugin: async (id, _installed) => { await mockApi.togglePlugin(id) },

    // System
    getSystemSettings: () => mockApi.getSystemSettings(),
    updateSystemSettings: (data) => mockApi.updateSystemSettings(data),
    getUtilityTools: () => mockApi.getUtilityTools(),
    runUtilityTool: async (id) => { await mockApi.runUtilityTool(id); return { success: true } },
    getPreferences: () => mockApi.getPreferences(),
    updatePreferences: (data) => mockApi.updatePreferences(data),

    // Notifications
    getNotifications: () => mockApi.getNotifications(),
    dismissNotification: (id) => mockApi.dismissNotification(id),
    markAllNotificationsRead: () => mockApi.markAllNotificationsRead(),

    // Audit
    getAuditLog: () => mockApi.getAuditLog().then((r) => r.data),
  }
}

// ---------------------------------------------------------------------------
// External adapter — delegates to a real backend API
// ---------------------------------------------------------------------------

function createExternalAdapter(baseUrl: string): BackendAdapter {
  // Placeholder — implement when the real backend is available
  // This follows the same interface but makes real HTTP calls
  const fetchJson = async <T>(path: string, options?: RequestInit): Promise<T> => {
    const res = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options?.headers,
      },
    })
    const json = await res.json()
    if (!json.success) {
      throw new Error(json.error?.message ?? 'API request failed')
    }
    return json.data as T
  }

  return {
    getOverviewMetrics: () => fetchJson('/api/overview'),
    getActivityChart: () => fetchJson('/api/overview?type=activity'),
    getChannelUsageChart: () => fetchJson('/api/overview?type=channel-usage'),
    getModelUsageChart: () => fetchJson('/api/overview?type=model-usage'),
    getRecentEvents: () => fetchJson('/api/overview?type=recent-events'),
    getKpiSparklines: () => fetchJson('/api/overview?type=sparklines'),
    getActivityHeatmap: () => fetchJson('/api/overview?type=heatmap'),

    getProviders: () => fetchJson('/api/providers'),
    getModels: () => fetchJson('/api/providers?type=models'),
    createProvider: (data) => fetchJson('/api/providers', { method: 'POST', body: JSON.stringify(data) }),
    updateProvider: (id, data) => fetchJson(`/api/providers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    deleteProvider: (id) => fetchJson(`/api/providers/${id}`, { method: 'DELETE' }),

    getChannels: () => fetchJson('/api/channels'),
    getChannel: (id) => fetchJson(`/api/channels/${id}`),
    createChannel: (data) => fetchJson('/api/channels', { method: 'POST', body: JSON.stringify(data) }),
    updateChannel: (id, data) => fetchJson(`/api/channels/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    deleteChannel: (id) => fetchJson(`/api/channels/${id}`, { method: 'DELETE' }),

    getWorkflows: () => fetchJson('/api/workflows'),
    getWorkflow: (id) => fetchJson(`/api/workflows/${id}`),
    createWorkflow: (data) => fetchJson('/api/workflows', { method: 'POST', body: JSON.stringify(data) }),
    updateWorkflow: (id, data) => fetchJson(`/api/workflows/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    deleteWorkflow: (id) => fetchJson(`/api/workflows/${id}`, { method: 'DELETE' }),
    reorderWorkflows: (ids) => fetchJson('/api/workflows/reorder', { method: 'PUT', body: JSON.stringify(ids) }),
    runWorkflow: (id) => fetchJson(`/api/workflows/${id}/run`, { method: 'POST' }),

    getKnowledgeEntities: () => fetchJson('/api/knowledge'),
    getDocuments: () => fetchJson('/api/knowledge?type=documents'),
    getMemoryStats: () => fetchJson('/api/knowledge?type=memory-stats'),
    createEntity: (data) => fetchJson('/api/knowledge', { method: 'POST', body: JSON.stringify(data) }),
    updateEntity: (id, data) => fetchJson(`/api/knowledge/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    deleteEntity: (id) => fetchJson(`/api/knowledge/${id}`, { method: 'DELETE' }),

    getTools: () => fetchJson('/api/tools'),
    toggleSkill: (id, enabled) => fetchJson('/api/tools', { method: 'PUT', body: JSON.stringify({ type: 'skill', id, enabled }) }),
    togglePlugin: (id, installed) => fetchJson('/api/tools', { method: 'PUT', body: JSON.stringify({ type: 'plugin', id, installed }) }),

    getSystemSettings: () => fetchJson('/api/system'),
    updateSystemSettings: (data) => fetchJson('/api/system', { method: 'PUT', body: JSON.stringify(data) }),
    getUtilityTools: () => fetchJson('/api/system?type=utility-tools'),
    runUtilityTool: (id) => fetchJson(`/api/system/tools/${id}/run`, { method: 'POST' }),
    getPreferences: () => fetchJson('/api/system?type=preferences'),
    updatePreferences: (data) => fetchJson('/api/system?type=preferences', { method: 'PUT', body: JSON.stringify(data) }),

    getNotifications: () => fetchJson('/api/notifications'),
    dismissNotification: (id) => fetchJson(`/api/notifications/${id}/dismiss`, { method: 'POST' }),
    markAllNotificationsRead: () => fetchJson('/api/notifications/mark-all-read', { method: 'POST' }),

    getAuditLog: () => fetchJson('/api/audit'),
  }
}

// ---------------------------------------------------------------------------
// Adapter factory
// ---------------------------------------------------------------------------

type AdapterType = 'mock' | 'external'

function createAdapter(type: AdapterType, baseUrl?: string): BackendAdapter {
  switch (type) {
    case 'mock':
      return createMockAdapter()
    case 'external':
      if (!baseUrl) throw new Error('External adapter requires a baseUrl')
      return createExternalAdapter(baseUrl)
    default:
      throw new Error(`Unknown adapter type: ${type}`)
  }
}

// ---------------------------------------------------------------------------
// Exported singleton — switch adapter type here when real BE is ready
// ---------------------------------------------------------------------------

// Currently using mock adapter. Change to 'external' when the real backend is available.
const ADAPTER_TYPE: AdapterType = 'mock'
const EXTERNAL_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:8080/api'

export const externalApi: BackendAdapter = createAdapter(
  ADAPTER_TYPE,
  EXTERNAL_BASE_URL,
)
