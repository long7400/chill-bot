'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { mockApi } from '@/lib/api/mock'
import { toast } from 'sonner'
import type {
  KnowledgeEntityItem,
  Document,
  MemoryStats,
  CreateEntityRequest,
  UpdateEntityRequest,
} from '@/lib/api/contracts'

// ---------------------------------------------------------------------------
// Query keys
// ---------------------------------------------------------------------------

export const queryKeys = {
  entities: ['knowledge', 'entities'] as const,
  entityDetail: (id: number) => ['knowledge', 'entities', id] as const,
  documents: ['knowledge', 'documents'] as const,
  memoryStats: ['knowledge', 'memory-stats'] as const,
}

// ---------------------------------------------------------------------------
// Query hooks
// ---------------------------------------------------------------------------

export function useKnowledgeEntities() {
  return useQuery<KnowledgeEntityItem[]>({
    queryKey: queryKeys.entities,
    queryFn: async () => {
      const res = await mockApi.getKnowledgeEntities()
      return res.data
    },
    staleTime: 60_000,
  })
}

export function useDocuments() {
  return useQuery<Document[]>({
    queryKey: queryKeys.documents,
    queryFn: () => mockApi.getDocuments(),
    staleTime: 60_000,
  })
}

export function useMemoryStats() {
  return useQuery<MemoryStats>({
    queryKey: queryKeys.memoryStats,
    queryFn: () => mockApi.getMemoryStats(),
    staleTime: 30_000,
  })
}

// ---------------------------------------------------------------------------
// Mutation hooks
// ---------------------------------------------------------------------------

export function useCreateEntity() {
  const queryClient = useQueryClient()

  return useMutation<KnowledgeEntityItem, Error, CreateEntityRequest, { previous: KnowledgeEntityItem[] | undefined }>({
    mutationFn: (data) => mockApi.createEntity(data),
    onMutate: async (newEntity) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.entities })
      const previous = queryClient.getQueryData<KnowledgeEntityItem[]>(queryKeys.entities)
      const tempEntity: KnowledgeEntityItem = {
        id: -Date.now(),
        name: newEntity.name,
        type: newEntity.type,
        content: newEntity.content,
        connections: newEntity.connections ?? 0,
        status: newEntity.status ?? 'pending',
      }
      queryClient.setQueryData<KnowledgeEntityItem[]>(queryKeys.entities, (old) => [
        ...(old ?? []),
        tempEntity,
      ])
      return { previous }
    },
    onError: (error, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.entities, context.previous)
      }
      toast.error(`Failed to create entity: ${error.message}`)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.entities })
    },
  })
}

export function useUpdateEntity() {
  const queryClient = useQueryClient()

  return useMutation<KnowledgeEntityItem, Error, { id: number; data: UpdateEntityRequest }, { previous: KnowledgeEntityItem[] | undefined }>({
    mutationFn: ({ id, data }) => mockApi.updateEntity(id, data),
    onMutate: async ({ id, data }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.entities })
      const previous = queryClient.getQueryData<KnowledgeEntityItem[]>(queryKeys.entities)
      queryClient.setQueryData<KnowledgeEntityItem[]>(queryKeys.entities, (old) =>
        old?.map((e) => (e.id === id ? { ...e, ...data } : e)),
      )
      return { previous }
    },
    onError: (error, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.entities, context.previous)
      }
      toast.error(`Failed to update entity: ${error.message}`)
    },
    onSettled: (_result, _error, { id }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.entities })
      queryClient.invalidateQueries({ queryKey: queryKeys.entityDetail(id) })
    },
  })
}

export function useDeleteEntity() {
  const queryClient = useQueryClient()

  return useMutation<void, Error, number, { previous: KnowledgeEntityItem[] | undefined }>({
    mutationFn: (id) => mockApi.deleteEntity(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.entities })
      const previous = queryClient.getQueryData<KnowledgeEntityItem[]>(queryKeys.entities)
      queryClient.setQueryData<KnowledgeEntityItem[]>(queryKeys.entities, (old) =>
        old?.filter((e) => e.id !== id),
      )
      return { previous }
    },
    onError: (error, _id, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.entities, context.previous)
      }
      toast.error(`Failed to delete entity: ${error.message}`)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.entities })
    },
  })
}
