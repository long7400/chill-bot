'use client'

import { useQuery } from '@tanstack/react-query'
import { mockApi } from '@/lib/api/mock'
import type { AuditEntry } from '@/lib/api/contracts'

// ---------------------------------------------------------------------------
// Query keys
// ---------------------------------------------------------------------------

export const queryKeys = {
  all: ['audit'] as const,
  log: ['audit', 'log'] as const,
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

export function useAuditLog() {
  return useQuery<AuditEntry[]>({
    queryKey: queryKeys.log,
    queryFn: async () => {
      const res = await mockApi.getAuditLog()
      return res.data
    },
    staleTime: 30_000,
    refetchInterval: 30_000,
  })
}
