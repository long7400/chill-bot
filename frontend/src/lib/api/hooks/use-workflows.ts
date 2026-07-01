'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { mockApi } from '@/lib/api/mock'
import { toast } from 'sonner'
import type {
  WorkflowItem,
  CreateWorkflowRequest,
  UpdateWorkflowRequest,
} from '@/lib/api/contracts'

// ---------------------------------------------------------------------------
// Query keys
// ---------------------------------------------------------------------------

export const queryKeys = {
  all: ['workflows'] as const,
  detail: (id: number) => ['workflows', id] as const,
}

// ---------------------------------------------------------------------------
// Query hooks
// ---------------------------------------------------------------------------

export function useWorkflows() {
  return useQuery<WorkflowItem[]>({
    queryKey: queryKeys.all,
    queryFn: async () => {
      const res = await mockApi.getWorkflows()
      return res.data
    },
    staleTime: 30_000,
  })
}

// ---------------------------------------------------------------------------
// Mutation hooks
// ---------------------------------------------------------------------------

export function useCreateWorkflow() {
  const queryClient = useQueryClient()

  return useMutation<WorkflowItem, Error, CreateWorkflowRequest, { previous: WorkflowItem[] | undefined }>({
    mutationFn: (data) => mockApi.createWorkflow(data),
    onMutate: async (newWorkflow) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.all })
      const previous = queryClient.getQueryData<WorkflowItem[]>(queryKeys.all)
      const tempWorkflow: WorkflowItem = {
        id: -Date.now(),
        name: newWorkflow.name,
        trigger: newWorkflow.trigger,
        triggerDetail: newWorkflow.triggerDetail,
        description: newWorkflow.description ?? '',
        steps: newWorkflow.steps ?? 1,
        lastRun: newWorkflow.lastRun ?? 'Never',
        status: newWorkflow.status ?? 'pending',
      }
      queryClient.setQueryData<WorkflowItem[]>(queryKeys.all, (old) => [
        ...(old ?? []),
        tempWorkflow,
      ])
      return { previous }
    },
    onError: (error, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.all, context.previous)
      }
      toast.error(`Failed to create workflow: ${error.message}`)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.all })
    },
  })
}

export function useUpdateWorkflow() {
  const queryClient = useQueryClient()

  return useMutation<WorkflowItem, Error, { id: number; data: UpdateWorkflowRequest }, { previous: WorkflowItem[] | undefined }>({
    mutationFn: ({ id, data }) => mockApi.updateWorkflow(id, data),
    onMutate: async ({ id, data }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.all })
      const previous = queryClient.getQueryData<WorkflowItem[]>(queryKeys.all)
      queryClient.setQueryData<WorkflowItem[]>(queryKeys.all, (old) =>
        old?.map((w) => (w.id === id ? { ...w, ...data } : w)),
      )
      return { previous }
    },
    onError: (error, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.all, context.previous)
      }
      toast.error(`Failed to update workflow: ${error.message}`)
    },
    onSettled: (_result, _error, { id }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.all })
      queryClient.invalidateQueries({ queryKey: queryKeys.detail(id) })
    },
  })
}

export function useDeleteWorkflow() {
  const queryClient = useQueryClient()

  return useMutation<void, Error, number, { previous: WorkflowItem[] | undefined }>({
    mutationFn: (id) => mockApi.deleteWorkflow(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.all })
      const previous = queryClient.getQueryData<WorkflowItem[]>(queryKeys.all)
      queryClient.setQueryData<WorkflowItem[]>(queryKeys.all, (old) =>
        old?.filter((w) => w.id !== id),
      )
      return { previous }
    },
    onError: (error, _id, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.all, context.previous)
      }
      toast.error(`Failed to delete workflow: ${error.message}`)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.all })
    },
  })
}

export function useReorderWorkflows() {
  const queryClient = useQueryClient()

  return useMutation<void, Error, number[], { previous: WorkflowItem[] | undefined }>({
    mutationFn: (ids) => mockApi.reorderWorkflows(ids),
    onMutate: async (ids) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.all })
      const previous = queryClient.getQueryData<WorkflowItem[]>(queryKeys.all)
      if (previous) {
        const reordered: WorkflowItem[] = []
        for (const id of ids) {
          const found = previous.find((w) => w.id === id)
          if (found) reordered.push(found)
        }
        for (const w of previous) {
          if (!ids.includes(w.id)) reordered.push(w)
        }
        queryClient.setQueryData<WorkflowItem[]>(queryKeys.all, reordered)
      }
      return { previous }
    },
    onError: (error, _ids, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.all, context.previous)
      }
      toast.error(`Failed to reorder workflows: ${error.message}`)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.all })
    },
  })
}

export function useRunWorkflow() {
  const queryClient = useQueryClient()

  return useMutation<WorkflowItem, Error, number>({
    mutationFn: (id) => mockApi.runWorkflow(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.all })
    },
    onError: (error) => {
      toast.error(`Failed to run workflow: ${error.message}`)
    },
  })
}
