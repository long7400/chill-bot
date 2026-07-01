/**
 * API contract types for the Row-Bot Admin Console.
 *
 * These types define the shape of all data exchanged between the frontend
 * and the (mock) backend.  They mirror the runtime data in `admin-data.ts`
 * but with strict union types instead of loose string inferences.
 */

// ---------------------------------------------------------------------------
// Area key
// ---------------------------------------------------------------------------

export type AreaKey = 'overview' | 'models' | 'channels' | 'tools' | 'knowledge' | 'workflows' | 'system'

// ---------------------------------------------------------------------------
// Core entity types
// ---------------------------------------------------------------------------

export interface ProviderItem {
  id: number
  name: string
  type: 'cloud' | 'local' | 'custom'
  apiKey: string | null
  endpoint?: string
  status: 'configured' | 'running' | 'not-configured'
  models: string[]
}

export interface Model {
  id: number
  name: string
  provider: string
  context: string
  isDefault: boolean
  status: 'active' | 'available' | 'deprecated'
}

export interface ChannelItem {
  id: number
  name: string
  type: 'telegram' | 'discord' | 'slack' | 'whatsapp' | 'sms'
  status: 'connected' | 'online' | 'not-configured' | 'offline'
  isPrimary: boolean
  details: string
  messages24h: number
}

export interface WorkflowItem {
  id: number
  name: string
  trigger: 'scheduled' | 'webhook' | 'task'
  triggerDetail: string
  description?: string
  steps: number
  lastRun: string
  status: 'success' | 'failed' | 'pending'
}

export interface KnowledgeEntityItem {
  id: number
  name: string
  type: 'document' | 'entity'
  content?: string
  connections: number
  status: 'indexed' | 'pending' | 'failed'
}

export interface Document {
  id: number
  name: string
  chunks: number
  status: 'indexed' | 'pending' | 'failed'
  size: string
  date: string
}

export interface SearchTool {
  id: number
  name: string
  engine: string
  status: 'active' | 'inactive'
  queries24h: number
}

export interface Skill {
  id: number
  name: string
  description: string
  category: string
  enabled: boolean
}

export interface Account {
  id: number
  service: string
  handle: string
  status: 'connected' | 'expired' | 'pending'
}

export interface McpServer {
  id: number
  name: string
  url: string
  status: 'active' | 'error' | 'offline'
  tools: number
  lastSeen: string
}

export interface Plugin {
  id: number
  name: string
  version: string
  author: string
  installed: boolean
}

// ---------------------------------------------------------------------------
// System types
// ---------------------------------------------------------------------------

export interface SystemSettings {
  coreTools: {
    webSearch: boolean
    codeExecution: boolean
    fileAccess: boolean
    shellAccess: boolean
    browserAutomation: boolean
  }
  workspace: string
  shellBlocklist: string[]
  tunnel: string
  tunnelUrl: string
  logLevel: 'debug' | 'info' | 'warn' | 'error'
}

export interface UtilityTool {
  id: number
  name: string
  description: string
  lastRun: string
}

export interface Preferences {
  botName: string
  botIdentity: string
  selfImprovement: boolean
  learningRate: 'slow' | 'moderate' | 'fast'
  feedbackCollection: boolean
}

export interface MemoryStats {
  totalEntities: number
  totalConnections: number
  documentsIndexed: number
  documentsFailed: number
  embeddingProvider: string
  embeddingModel: string
  vectorDimensions: number
}

// ---------------------------------------------------------------------------
// Overview / dashboard types
// ---------------------------------------------------------------------------

export interface KpiCard {
  title: string
  value: string
  change: string
  trend: 'up' | 'down' | 'neutral'
  description: string
}

export interface SystemHealthArea {
  key: string
  label: string
  ready: number
  total: number
  status: 'ok' | 'warn' | 'error'
}

export interface SystemHealth {
  overall: 'healthy' | 'degraded' | 'down'
  areas: SystemHealthArea[]
}

export interface PerformanceMetric {
  label: string
  value: string
  trend: number
  unit: string
  status: 'good' | 'warn' | 'error'
}

export interface ActivityChartPoint {
  time: string
  messages: number
  queries: number
  workflows: number
}

export interface ChannelUsagePoint {
  name: string
  value: number
  color: string
}

export interface ModelUsagePoint {
  name: string
  value: number
  color: string
}

// ---------------------------------------------------------------------------
// Live / event types
// ---------------------------------------------------------------------------

export interface LiveEvent {
  id: number
  time: string
  type: 'error' | 'warn' | 'ok' | 'info'
  message: string
  area: AreaKey
  live?: boolean
}

export interface NotificationItem {
  id: number
  type: 'error' | 'warn' | 'ok' | 'info'
  title: string
  message: string
  time: string
  area: AreaKey
  read: boolean
}

export interface OnboardingStep {
  id: number
  label: string
  done: boolean
}

export interface AuditEntry {
  id: number
  timestamp: number
  action: 'create' | 'update' | 'delete' | 'run' | 'reorder' | 'toggle' | 'login' | 'export' | 'configure'
  entityType: 'workflow' | 'provider' | 'channel' | 'entity' | 'plugin' | 'skill' | 'system' | 'user'
  entityName: string
  description: string
  user: string
}

export interface LiveMetrics {
  messages: number
  queries: number
  activeWorkflows: number
  pulse: number
}

// ---------------------------------------------------------------------------
// Auth types
// ---------------------------------------------------------------------------

export type AuthTokenType = 'jwt' | 'api-key'

export interface AuthToken {
  accessToken: string
  expiresAt: number // Unix timestamp in ms; 0 = never expires
  type: AuthTokenType
}

// ---------------------------------------------------------------------------
// Request types (no `id` — server assigns)
// ---------------------------------------------------------------------------

export type CreateProviderRequest = Pick<ProviderItem, 'name' | 'type'> &
  Partial<Pick<ProviderItem, 'apiKey' | 'endpoint' | 'status' | 'models'>>
export type UpdateProviderRequest = Partial<Omit<ProviderItem, 'id'>>
export type CreateChannelRequest = Pick<ChannelItem, 'name' | 'type'> &
  Partial<Pick<ChannelItem, 'status' | 'isPrimary' | 'details' | 'messages24h'>>
export type UpdateChannelRequest = Partial<Omit<ChannelItem, 'id'>>
export type CreateWorkflowRequest = Pick<WorkflowItem, 'name' | 'trigger' | 'triggerDetail'> &
  Partial<Pick<WorkflowItem, 'description' | 'steps' | 'lastRun' | 'status'>>
export type UpdateWorkflowRequest = Partial<Omit<WorkflowItem, 'id'>>
export type CreateEntityRequest = Pick<KnowledgeEntityItem, 'name' | 'type'> &
  Partial<Pick<KnowledgeEntityItem, 'content' | 'connections' | 'status'>>
export type UpdateEntityRequest = Partial<Omit<KnowledgeEntityItem, 'id'>>
export type UpdateSystemSettingsRequest = Omit<Partial<SystemSettings>, 'coreTools'> & {
  coreTools?: Partial<SystemSettings['coreTools']>
}

// ---------------------------------------------------------------------------
// Pagination types
// ---------------------------------------------------------------------------

export interface PaginationMeta {
  page: number
  pageSize: number
  total: number
}

export interface PaginatedResponse<T> {
  data: T[]
  meta: PaginationMeta
}
