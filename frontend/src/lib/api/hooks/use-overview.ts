'use client'

import { useQuery } from '@tanstack/react-query'
import { mockApi } from '@/lib/api/mock'
import type {
  KpiCard,
  PerformanceMetric,
  SystemHealth,
  ActivityChartPoint,
  ChannelUsagePoint,
  ModelUsagePoint,
  LiveEvent,
} from '@/lib/api/contracts'

// ---------------------------------------------------------------------------
// Query keys
// ---------------------------------------------------------------------------

export const queryKeys = {
  all: ['overview'] as const,
  metrics: ['overview', 'metrics'] as const,
  activityChart: ['overview', 'activity-chart'] as const,
  channelUsageChart: ['overview', 'channel-usage-chart'] as const,
  modelUsageChart: ['overview', 'model-usage-chart'] as const,
  recentEvents: ['overview', 'recent-events'] as const,
  kpiSparklines: ['overview', 'kpi-sparklines'] as const,
  activityHeatmap: ['overview', 'activity-heatmap'] as const,
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

export function useOverviewMetrics() {
  return useQuery<{
    kpiCards: KpiCard[]
    performanceMetrics: PerformanceMetric[]
    systemHealth: SystemHealth
  }>({
    queryKey: queryKeys.metrics,
    queryFn: () => mockApi.getOverviewMetrics(),
    staleTime: 30_000,
    refetchInterval: 60_000,
  })
}

export function useActivityChart() {
  return useQuery<ActivityChartPoint[]>({
    queryKey: queryKeys.activityChart,
    queryFn: () => mockApi.getActivityChart(),
    staleTime: 30_000,
  })
}

export function useChannelUsageChart() {
  return useQuery<ChannelUsagePoint[]>({
    queryKey: queryKeys.channelUsageChart,
    queryFn: () => mockApi.getChannelUsageChart(),
    staleTime: 30_000,
  })
}

export function useModelUsageChart() {
  return useQuery<ModelUsagePoint[]>({
    queryKey: queryKeys.modelUsageChart,
    queryFn: () => mockApi.getModelUsageChart(),
    staleTime: 30_000,
  })
}

export function useRecentEvents() {
  return useQuery<LiveEvent[]>({
    queryKey: queryKeys.recentEvents,
    queryFn: () => mockApi.getRecentEvents(),
    staleTime: 10_000,
    refetchInterval: 15_000,
  })
}

export function useKpiSparklines() {
  return useQuery<Record<string, number[]>>({
    queryKey: queryKeys.kpiSparklines,
    queryFn: () => mockApi.getKpiSparklines(),
    staleTime: 30_000,
  })
}

export function useActivityHeatmap() {
  return useQuery<number[][]>({
    queryKey: queryKeys.activityHeatmap,
    queryFn: () => mockApi.getActivityHeatmap(),
    staleTime: 30_000,
  })
}
