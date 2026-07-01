'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { mockApi } from '@/lib/api/mock'
import { toast } from 'sonner'
import type {
  ChannelItem,
  CreateChannelRequest,
  UpdateChannelRequest,
} from '@/lib/api/contracts'

// ---------------------------------------------------------------------------
// Query keys
// ---------------------------------------------------------------------------

export const queryKeys = {
  all: ['channels'] as const,
  detail: (id: number) => ['channels', id] as const,
}

// ---------------------------------------------------------------------------
// Query hooks
// ---------------------------------------------------------------------------

export function useChannels() {
  return useQuery<ChannelItem[]>({
    queryKey: queryKeys.all,
    queryFn: async () => {
      const res = await mockApi.getChannels()
      return res.data
    },
    staleTime: 30_000,
    refetchInterval: 30_000,
  })
}

// ---------------------------------------------------------------------------
// Mutation hooks
// ---------------------------------------------------------------------------

export function useCreateChannel() {
  const queryClient = useQueryClient()

  return useMutation<ChannelItem, Error, CreateChannelRequest, { previous: ChannelItem[] | undefined }>({
    mutationFn: (data) => mockApi.createChannel(data),
    onMutate: async (newChannel) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.all })
      const previous = queryClient.getQueryData<ChannelItem[]>(queryKeys.all)
      const tempChannel: ChannelItem = {
        id: -Date.now(),
        name: newChannel.name,
        type: newChannel.type,
        status: newChannel.status ?? 'not-configured',
        isPrimary: newChannel.isPrimary ?? false,
        details: newChannel.details ?? '',
        messages24h: newChannel.messages24h ?? 0,
      }
      queryClient.setQueryData<ChannelItem[]>(queryKeys.all, (old) => [
        ...(old ?? []),
        tempChannel,
      ])
      return { previous }
    },
    onError: (error, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.all, context.previous)
      }
      toast.error(`Failed to create channel: ${error.message}`)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.all })
    },
  })
}

export function useUpdateChannel() {
  const queryClient = useQueryClient()

  return useMutation<ChannelItem, Error, { id: number; data: UpdateChannelRequest }, { previous: ChannelItem[] | undefined }>({
    mutationFn: ({ id, data }) => mockApi.updateChannel(id, data),
    onMutate: async ({ id, data }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.all })
      const previous = queryClient.getQueryData<ChannelItem[]>(queryKeys.all)
      queryClient.setQueryData<ChannelItem[]>(queryKeys.all, (old) =>
        old?.map((c) => (c.id === id ? { ...c, ...data } : c)),
      )
      return { previous }
    },
    onError: (error, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.all, context.previous)
      }
      toast.error(`Failed to update channel: ${error.message}`)
    },
    onSettled: (_result, _error, { id }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.all })
      queryClient.invalidateQueries({ queryKey: queryKeys.detail(id) })
    },
  })
}

export function useDeleteChannel() {
  const queryClient = useQueryClient()

  return useMutation<void, Error, number, { previous: ChannelItem[] | undefined }>({
    mutationFn: (id) => mockApi.deleteChannel(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.all })
      const previous = queryClient.getQueryData<ChannelItem[]>(queryKeys.all)
      queryClient.setQueryData<ChannelItem[]>(queryKeys.all, (old) =>
        old?.filter((c) => c.id !== id),
      )
      return { previous }
    },
    onError: (error, _id, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.all, context.previous)
      }
      toast.error(`Failed to delete channel: ${error.message}`)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.all })
    },
  })
}
