'use client'

import { useEffect } from 'react'
import { AlertTriangle, RotateCcw, Home } from 'lucide-react'
import { Button } from '@/components/ui/button'

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('[ErrorBoundary]', error)
  }, [error])

  return (
    <div className="flex min-h-[400px] w-full items-center justify-center p-8">
      <div className="flex flex-col items-center gap-4 text-center max-w-md">
        <div className="flex size-14 items-center justify-center rounded-full bg-state-error/10 border border-state-error/20">
          <AlertTriangle className="size-7 text-state-error" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-lg font-semibold">Something went wrong</h2>
          <p className="text-sm text-muted-foreground">
            {error.message || 'An unexpected error occurred. Please try again.'}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.location.href = '/'}
            className="gap-1.5"
          >
            <Home className="size-3.5" />
            Home
          </Button>
          <Button
            size="sm"
            onClick={reset}
            className="gap-1.5"
          >
            <RotateCcw className="size-3.5" />
            Try again
          </Button>
        </div>
      </div>
    </div>
  )
}
