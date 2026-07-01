'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { mockApi } from '@/lib/api/mock'
import { toast } from 'sonner'
import type { NotificationItem } from '@/lib/api/contracts'

// ---------------------------------------------------------------------------
// Query keys
// ---------------------------------------------------------------------------

export const queryKeys = {
  all: ['notifications'] as const,
}

// ---------------------------------------------------------------------------
// Query hooks
// ---------------------------------------------------------------------------

export function useNotifications() {
  return useQuery<NotificationItem[]>({
    queryKey: queryKeys.all,
    queryFn: () => mockApi.getNotifications(),
    staleTime: 15_000,
    refetchInterval: 30_000,
  })
}

// ---------------------------------------------------------------------------
// Mutation hooks
// ---------------------------------------------------------------------------

export function useDismissNotification() {
  const queryClient = useQueryClient()

  return useMutation<void, Error, number, { previous: NotificationItem[] | undefined }>({
    mutationFn: (id) => mockApi.dismissNotification(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.all })
      const previous = queryClient.getQueryData<NotificationItem[]>(queryKeys.all)
      if (previous) {
        // Optimistically mark as read (remove from list or mark read)
        queryClient.setQueryData<NotificationItem[]>(queryKeys.all, (old) =>
          old?.map((n) => (n.id === id ? { ...n, read: true } : n)),
        )
      }
      return { previous }
    },
    onError: (error, _id, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.all, context.previous)
      }
      toast.error(`Failed to dismiss notification: ${error.message}`)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.all })
    },
  })
}

export function useMarkAllRead() {
  const queryClient = useQueryClient()

  return useMutation<void, Error, void, { previous: NotificationItem[] | undefined }>({
    mutationFn: () => mockApi.markAllNotificationsRead(),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: queryKeys.all })
      const previous = queryClient.getQueryData<NotificationItem[]>(queryKeys.all)
      if (previous) {
        queryClient.setQueryData<NotificationItem[]>(queryKeys.all, (old) =>
          old?.map((n) => ({ ...n, read: true })),
        )
      }
      return { previous }
    },
    onError: (error, _void, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.all, context.previous)
      }
      toast.error(`Failed to mark all notifications as read: ${error.message}`)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.all })
    },
  })
}
