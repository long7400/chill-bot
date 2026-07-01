'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { mockApi } from '@/lib/api/mock'
import { toast } from 'sonner'
import type { SystemSettings, UtilityTool, Preferences } from '@/lib/api/contracts'

// ---------------------------------------------------------------------------
// Query keys
// ---------------------------------------------------------------------------

export const queryKeys = {
  settings: ['system', 'settings'] as const,
  utilityTools: ['system', 'utility-tools'] as const,
  utilityToolDetail: (id: number) => ['system', 'utility-tools', id] as const,
  preferences: ['system', 'preferences'] as const,
}

// ---------------------------------------------------------------------------
// Query hooks
// ---------------------------------------------------------------------------

export function useSystemSettings() {
  return useQuery<SystemSettings>({
    queryKey: queryKeys.settings,
    queryFn: () => mockApi.getSystemSettings(),
    staleTime: 5 * 60_000,
  })
}

export function useUtilityTools() {
  return useQuery<UtilityTool[]>({
    queryKey: queryKeys.utilityTools,
    queryFn: () => mockApi.getUtilityTools(),
    staleTime: 60_000,
  })
}

export function usePreferences() {
  return useQuery<Preferences>({
    queryKey: queryKeys.preferences,
    queryFn: () => mockApi.getPreferences(),
    staleTime: 5 * 60_000,
  })
}

// ---------------------------------------------------------------------------
// Mutation hooks
// ---------------------------------------------------------------------------

export function useUpdateSystemSettings() {
  const queryClient = useQueryClient()

  return useMutation<SystemSettings, Error, Partial<SystemSettings>>({
    mutationFn: (data) => mockApi.updateSystemSettings(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.settings })
    },
    onError: (error) => {
      toast.error(`Failed to update system settings: ${error.message}`)
    },
  })
}

export function useRunUtilityTool() {
  const queryClient = useQueryClient()

  return useMutation<UtilityTool, Error, number>({
    mutationFn: (id) => mockApi.runUtilityTool(id),
    onSuccess: (result) => {
      // Update the lastRun field in the cache directly
      queryClient.setQueryData<UtilityTool[]>(queryKeys.utilityTools, (old) =>
        old?.map((t) =>
          t.id === result.id ? { ...t, lastRun: result.lastRun } : t,
        ),
      )
    },
    onError: (error) => {
      toast.error(`Failed to run utility tool: ${error.message}`)
    },
  })
}

export function useUpdatePreferences() {
  const queryClient = useQueryClient()

  return useMutation<Preferences, Error, Partial<Preferences>>({
    mutationFn: (data) => mockApi.updatePreferences(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.preferences })
    },
    onError: (error) => {
      toast.error(`Failed to update preferences: ${error.message}`)
    },
  })
}
