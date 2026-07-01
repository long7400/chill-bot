/**
 * Seed data for the mock API.
 *
 * All data is imported from the existing `admin-data.ts` module and
 * re-organised into a single structured object so the MockApiService can
 * deep-clone it on instantiation.  No data is duplicated — this file is
 * purely a re-export adapter.
 *
 * Type assertions are applied so the seed data conforms to the strict union
 * types expected by the API contracts.  The actual runtime values are
 * identical to admin-data.ts.
 */

import type {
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
} from '@/lib/api/contracts'

import {
  providers as _providers,
  models as _models,
  channels as _channels,
  workflows as _workflows,
  knowledgeEntities as _knowledgeEntities,
  documents as _documents,
  searchTools as _searchTools,
  skills as _skills,
  accounts as _accounts,
  mcpServers as _mcpServers,
  plugins as _plugins,
  systemSettings as _systemSettings,
  utilityTools as _utilityTools,
  preferences as _preferences,
  memoryStats as _memoryStats,
  kpiCards as _kpiCards,
  systemHealth as _systemHealth,
  activityChart as _activityChart,
  channelUsageChart as _channelUsageChart,
  modelUsageChart as _modelUsageChart,
  performanceMetrics as _performanceMetrics,
  notifications as _notifications,
  recentEvents as _recentEvents,
  onboardingSteps as _onboardingSteps,
  activityHeatmap as _activityHeatmap,
  kpiSparklines as _kpiSparklines,
} from '@/lib/admin-data'

export const seedData = {
  providers: _providers as ProviderItem[],
  models: _models as Model[],
  channels: _channels as ChannelItem[],
  workflows: _workflows as WorkflowItem[],
  knowledgeEntities: _knowledgeEntities as KnowledgeEntityItem[],
  documents: _documents as Document[],
  searchTools: _searchTools as SearchTool[],
  skills: _skills as Skill[],
  accounts: _accounts as Account[],
  mcpServers: _mcpServers as McpServer[],
  plugins: _plugins as Plugin[],
  systemSettings: _systemSettings as SystemSettings,
  utilityTools: _utilityTools as UtilityTool[],
  preferences: _preferences as Preferences,
  memoryStats: _memoryStats as MemoryStats,
  kpiCards: _kpiCards as KpiCard[],
  systemHealth: _systemHealth as SystemHealth,
  activityChart: _activityChart as ActivityChartPoint[],
  channelUsageChart: _channelUsageChart as ChannelUsagePoint[],
  modelUsageChart: _modelUsageChart as ModelUsagePoint[],
  performanceMetrics: _performanceMetrics as PerformanceMetric[],
  notifications: _notifications as NotificationItem[],
  recentEvents: _recentEvents as LiveEvent[],
  onboardingSteps: _onboardingSteps as OnboardingStep[],
  activityHeatmap: _activityHeatmap as number[][],
  kpiSparklines: _kpiSparklines as Record<string, number[]>,
}
