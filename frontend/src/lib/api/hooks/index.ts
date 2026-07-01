// Barrel export — re-exports all hooks for convenient importing

// Overview hooks
export {
  queryKeys as overviewQueryKeys,
  useOverviewMetrics,
  useActivityChart,
  useChannelUsageChart,
  useModelUsageChart,
  useRecentEvents,
  useKpiSparklines,
  useActivityHeatmap,
} from './use-overview'

// Model / Provider hooks
export {
  queryKeys as modelQueryKeys,
  useProviders,
  useModels,
  useCreateProvider,
  useUpdateProvider,
  useDeleteProvider,
} from './use-models'

// Channel hooks
export {
  queryKeys as channelQueryKeys,
  useChannels,
  useCreateChannel,
  useUpdateChannel,
  useDeleteChannel,
} from './use-channels'

// Workflow hooks
export {
  queryKeys as workflowQueryKeys,
  useWorkflows,
  useCreateWorkflow,
  useUpdateWorkflow,
  useDeleteWorkflow,
  useReorderWorkflows,
  useRunWorkflow,
} from './use-workflows'

// Knowledge hooks
export {
  queryKeys as knowledgeQueryKeys,
  useKnowledgeEntities,
  useDocuments,
  useMemoryStats,
  useCreateEntity,
  useUpdateEntity,
  useDeleteEntity,
} from './use-knowledge'

// Tools hooks
export {
  queryKeys as toolsQueryKeys,
  useTools,
  useToggleSkill,
  useTogglePlugin,
} from './use-tools'

// System hooks
export {
  queryKeys as systemQueryKeys,
  useSystemSettings,
  useUpdateSystemSettings,
  useUtilityTools,
  useRunUtilityTool,
  usePreferences,
  useUpdatePreferences,
} from './use-system'

// Audit hooks
export {
  queryKeys as auditQueryKeys,
  useAuditLog,
} from './use-audit'

// Notification hooks
export {
  queryKeys as notificationQueryKeys,
  useNotifications,
  useDismissNotification,
  useMarkAllRead,
} from './use-notifications'

// Live / SSE hooks
export {
  useSSEMetrics,
} from './use-live'

// Auth hooks
export {
  queryKeys as authQueryKeys,
  useAuthToken,
  useSetToken,
  useRemoveToken,
} from './use-auth'

// WebSocket hooks
export {
  useWebSocket,
} from './use-websocket'

export type {
  WorkflowStepUpdate,
  WorkflowExecutionEnded,
  NotificationPush,
  ChannelStatusUpdate,
} from './use-websocket'

// Re-export the ToolsData type from use-tools
export type { ToolsData } from './use-tools'
