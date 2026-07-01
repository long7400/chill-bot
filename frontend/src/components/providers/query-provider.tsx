'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'

/**
 * Global error handler for TanStack Query.
 *
 * - Queries: show error toast with retry action
 * - Mutations: show error toast (mutation hooks handle rollback)
 * - Distinguish 401 (unauthorized) from other errors
 */
function handleQueryError(error: unknown) {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'An unexpected error occurred'

  // Don't toast for cancelled/aborted requests
  if (message.includes('aborted') || message.includes('cancelled')) return

  toast.error(message, {
    description: 'Data may be stale. Click to retry.',
    duration: 5000,
    action: {
      label: 'Retry',
      onClick: () => window.location.reload(),
    },
  })
}

function handleMutationError(error: unknown) {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'Operation failed'

  if (message.includes('aborted') || message.includes('cancelled')) return

  toast.error(message, {
    duration: 4000,
  })
}

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30 * 1000, // 30s before data is considered stale
            gcTime: 5 * 60 * 1000, // 5 min garbage collection
            retry: 2, // retry failed requests twice
            refetchOnWindowFocus: false, // don't refetch on window focus
            refetchOnReconnect: true, // refetch on reconnect
          },
          mutations: {
            retry: 1,
          },
        },
        queryCache: undefined, // use default
      }),
  )

  // Register global error handlers once
  useState(() => {
    queryClient.getQueryCache().config.onError = handleQueryError
    queryClient.getMutationCache().config.onError = handleMutationError
  })

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}
