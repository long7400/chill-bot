'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import type { AuthToken } from '@/lib/api/contracts'

// ---------------------------------------------------------------------------
// Storage keys
// ---------------------------------------------------------------------------

const TOKEN_KEY = 'rowbot-auth-token'

// ---------------------------------------------------------------------------
// Query keys
// ---------------------------------------------------------------------------

export const queryKeys = {
  token: ['auth', 'token'] as const,
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getStoredToken(): AuthToken | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(TOKEN_KEY)
    if (!raw) return null
    const token: AuthToken = JSON.parse(raw)
    // Validate token: check expiration (0 means never expires)
    if (token.expiresAt > 0 && token.expiresAt < Date.now()) {
      localStorage.removeItem(TOKEN_KEY)
      return null
    }
    return token
  } catch {
    return null
  }
}

function storeToken(token: AuthToken): void {
  if (typeof window === 'undefined') return
  localStorage.setItem(TOKEN_KEY, JSON.stringify(token))
}

function removeToken(): void {
  if (typeof window === 'undefined') return
  localStorage.removeItem(TOKEN_KEY)
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

export function useAuthToken() {
  return useQuery<AuthToken | null>({
    queryKey: queryKeys.token,
    queryFn: () => getStoredToken(),
    staleTime: 5 * 60_000,
  })
}

export function useSetToken() {
  const queryClient = useQueryClient()

  return useMutation<void, Error, AuthToken>({
    mutationFn: async (token) => {
      storeToken(token)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.token })
    },
  })
}

export function useRemoveToken() {
  const queryClient = useQueryClient()

  return useMutation<void, Error, void>({
    mutationFn: async () => {
      removeToken()
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.token })
    },
  })
}
