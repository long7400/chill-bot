'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { mockApi } from '@/lib/api/mock'
import { toast } from 'sonner'
import type {
  SearchTool,
  Skill,
  Account,
  McpServer,
  Plugin,
} from '@/lib/api/contracts'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ToolsData {
  searchTools: SearchTool[]
  skills: Skill[]
  accounts: Account[]
  mcpServers: McpServer[]
  plugins: Plugin[]
}

// ---------------------------------------------------------------------------
// Query keys
// ---------------------------------------------------------------------------

export const queryKeys = {
  all: ['tools'] as const,
  searchTools: ['tools', 'search-tools'] as const,
  skills: ['tools', 'skills'] as const,
  accounts: ['tools', 'accounts'] as const,
  mcpServers: ['tools', 'mcp-servers'] as const,
  plugins: ['tools', 'plugins'] as const,
}

// ---------------------------------------------------------------------------
// Query hooks
// ---------------------------------------------------------------------------

export function useTools() {
  return useQuery<ToolsData>({
    queryKey: queryKeys.all,
    queryFn: async () => {
      const [searchTools, skills, accounts, mcpServers, plugins] = await Promise.all([
        mockApi.getSearchTools(),
        mockApi.getSkills(),
        mockApi.getAccounts(),
        mockApi.getMcpServers(),
        mockApi.getPlugins(),
      ])
      return { searchTools, skills, accounts, mcpServers, plugins }
    },
    staleTime: 30_000,
  })
}

// ---------------------------------------------------------------------------
// Mutation hooks
// ---------------------------------------------------------------------------

export function useToggleSkill() {
  const queryClient = useQueryClient()

  return useMutation<Skill, Error, number, { previous: ToolsData | undefined }>({
    mutationFn: (id) => mockApi.toggleSkill(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.all })
      const previous = queryClient.getQueryData<ToolsData>(queryKeys.all)
      if (previous) {
        queryClient.setQueryData<ToolsData>(queryKeys.all, {
          ...previous,
          skills: previous.skills.map((s) =>
            s.id === id ? { ...s, enabled: !s.enabled } : s,
          ),
        })
      }
      return { previous }
    },
    onError: (error, _id, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.all, context.previous)
      }
      toast.error(`Failed to toggle skill: ${error.message}`)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.all })
    },
  })
}

export function useTogglePlugin() {
  const queryClient = useQueryClient()

  return useMutation<Plugin, Error, number, { previous: ToolsData | undefined }>({
    mutationFn: (id) => mockApi.togglePlugin(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.all })
      const previous = queryClient.getQueryData<ToolsData>(queryKeys.all)
      if (previous) {
        queryClient.setQueryData<ToolsData>(queryKeys.all, {
          ...previous,
          plugins: previous.plugins.map((p) =>
            p.id === id ? { ...p, installed: !p.installed } : p,
          ),
        })
      }
      return { previous }
    },
    onError: (error, _id, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.all, context.previous)
      }
      toast.error(`Failed to toggle plugin: ${error.message}`)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.all })
    },
  })
}
