'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { mockApi } from '@/lib/api/mock'
import { toast } from 'sonner'
import type {
  ProviderItem,
  Model,
  CreateProviderRequest,
  UpdateProviderRequest,
} from '@/lib/api/contracts'

// ---------------------------------------------------------------------------
// Query keys
// ---------------------------------------------------------------------------

export const queryKeys = {
  all: ['providers'] as const,
  detail: (id: number) => ['providers', id] as const,
  models: ['models'] as const,
  modelDetail: (id: number) => ['models', id] as const,
}

// ---------------------------------------------------------------------------
// Query hooks
// ---------------------------------------------------------------------------

export function useProviders() {
  return useQuery<ProviderItem[]>({
    queryKey: queryKeys.all,
    queryFn: async () => {
      const res = await mockApi.getProviders()
      return res.data
    },
    staleTime: 60_000,
  })
}

export function useModels() {
  return useQuery<Model[]>({
    queryKey: queryKeys.models,
    queryFn: () => mockApi.getModels(),
    staleTime: 60_000,
  })
}

// ---------------------------------------------------------------------------
// Mutation hooks
// ---------------------------------------------------------------------------

export function useCreateProvider() {
  const queryClient = useQueryClient()

  return useMutation<ProviderItem, Error, CreateProviderRequest, { previous: ProviderItem[] | undefined }>({
    mutationFn: (data) => mockApi.createProvider(data),
    onMutate: async (newProvider) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.all })
      const previous = queryClient.getQueryData<ProviderItem[]>(queryKeys.all)
      const tempProvider: ProviderItem = {
        id: -Date.now(),
        name: newProvider.name,
        type: newProvider.type,
        apiKey: newProvider.apiKey ?? null,
        endpoint: newProvider.endpoint,
        status: newProvider.status ?? 'not-configured',
        models: newProvider.models ?? [],
      }
      queryClient.setQueryData<ProviderItem[]>(queryKeys.all, (old) => [
        ...(old ?? []),
        tempProvider,
      ])
      return { previous }
    },
    onError: (error, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.all, context.previous)
      }
      toast.error(`Failed to create provider: ${error.message}`)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.all })
    },
  })
}

export function useUpdateProvider() {
  const queryClient = useQueryClient()

  return useMutation<ProviderItem, Error, { id: number; data: UpdateProviderRequest }, { previous: ProviderItem[] | undefined }>({
    mutationFn: ({ id, data }) => mockApi.updateProvider(id, data),
    onMutate: async ({ id, data }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.all })
      const previous = queryClient.getQueryData<ProviderItem[]>(queryKeys.all)
      queryClient.setQueryData<ProviderItem[]>(queryKeys.all, (old) =>
        old?.map((p) => (p.id === id ? { ...p, ...data } : p)),
      )
      return { previous }
    },
    onError: (error, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.all, context.previous)
      }
      toast.error(`Failed to update provider: ${error.message}`)
    },
    onSettled: (_result, _error, { id }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.all })
      queryClient.invalidateQueries({ queryKey: queryKeys.detail(id) })
    },
  })
}

export function useDeleteProvider() {
  const queryClient = useQueryClient()

  return useMutation<void, Error, number, { previous: ProviderItem[] | undefined }>({
    mutationFn: (id) => mockApi.deleteProvider(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.all })
      const previous = queryClient.getQueryData<ProviderItem[]>(queryKeys.all)
      queryClient.setQueryData<ProviderItem[]>(queryKeys.all, (old) =>
        old?.filter((p) => p.id !== id),
      )
      return { previous }
    },
    onError: (error, _id, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.all, context.previous)
      }
      toast.error(`Failed to delete provider: ${error.message}`)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.all })
    },
  })
}
