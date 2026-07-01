'use client'

import { useState, useEffect, lazy, Suspense, useMemo } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useAdminStore, type AreaKey } from '@/lib/admin-store'
import { SidebarProvider, SidebarInset } from '@/components/ui/sidebar'
import { AdminSidebar } from '@/components/admin/admin-sidebar'
import { AdminHeader } from '@/components/admin/admin-header'
import { AdminCommandPalette } from '@/components/admin/admin-command-palette'
import { KeyboardShortcutsModal } from '@/components/admin/keyboard-shortcuts-modal'
import { LiveDataProvider } from '@/components/admin/live-data-provider'
import { CrudModals } from '@/components/admin/crud-modals'
import { AuditLogPanel } from '@/components/admin/audit-log-panel'
import { ChangelogModal } from '@/components/admin/changelog-modal'
import { AreaSkeleton } from '@/components/admin/skeleton-loader'
import { QuickActionsFab } from '@/components/admin/quick-actions-fab'
import { useKeyboardShortcuts } from '@/hooks/use-keyboard-shortcuts'

// ---------------------------------------------------------------------------
// Lazy-loaded area components — code splitting for performance
// Only the active area's code is loaded, reducing initial bundle size.
// ---------------------------------------------------------------------------
const AreaOverview = lazy(() =>
  import('@/components/admin/area-overview').then((m) => ({ default: m.AreaOverview }))
)
const AreaModels = lazy(() =>
  import('@/components/admin/area-models').then((m) => ({ default: m.AreaModels }))
)
const AreaChannels = lazy(() =>
  import('@/components/admin/area-channels').then((m) => ({ default: m.AreaChannels }))
)
const AreaTools = lazy(() =>
  import('@/components/admin/area-tools').then((m) => ({ default: m.AreaTools }))
)
const AreaKnowledge = lazy(() =>
  import('@/components/admin/area-knowledge').then((m) => ({ default: m.AreaKnowledge }))
)
const AreaWorkflows = lazy(() =>
  import('@/components/admin/area-workflows').then((m) => ({ default: m.AreaWorkflows }))
)
const AreaSystem = lazy(() =>
  import('@/components/admin/area-system').then((m) => ({ default: m.AreaSystem }))
)

const areaComponents: Record<AreaKey, React.ComponentType> = {
  overview: AreaOverview,
  models: AreaModels,
  channels: AreaChannels,
  tools: AreaTools,
  knowledge: AreaKnowledge,
  workflows: AreaWorkflows,
  system: AreaSystem,
}

const areaMeta: Record<AreaKey, { title: string; description: string }> = {
  overview: { title: 'Dashboard', description: 'Monitor system health, activity, and key metrics at a glance' },
  models: { title: 'Models & Providers', description: 'Configure LLM providers and manage available models' },
  channels: { title: 'Channels', description: 'Connect and manage messaging platforms' },
  tools: { title: 'Tools & Integrations', description: 'Skills, search, accounts, MCP servers, and plugins' },
  knowledge: { title: 'Knowledge & Memory', description: 'Manage knowledge base, documents, and embeddings' },
  workflows: { title: 'Workflows', description: 'Automate tasks with scheduled and triggered workflows' },
  system: { title: 'System', description: 'Core configuration, utilities, and bot preferences' },
}

export default function AdminPage() {
  const activeArea = useAdminStore((s) => s.activeArea)
  const ActiveComponent = useMemo(() => areaComponents[activeArea], [activeArea])
  const meta = areaMeta[activeArea]
  const [loadedArea, setLoadedArea] = useState<AreaKey>(activeArea)
  const loading = loadedArea !== activeArea

  // Simulate initial data load transition
  useEffect(() => {
    const timer = setTimeout(() => setLoadedArea(activeArea), 300)
    return () => clearTimeout(timer)
  }, [activeArea])

  // Register the global keyboard shortcut listener (⌘K, ?, /, 1-7, t, r, n).
  useKeyboardShortcuts()

  return (
    <LiveDataProvider>
      <SidebarProvider>
        <AdminSidebar />
        <SidebarInset>
          <AdminHeader />
          <main className="flex-1 overflow-auto bg-grid">
            <div className="p-4 md:p-6 max-w-[1400px] mx-auto">
              <div className="mb-5">
                <h1 className="text-xl font-semibold tracking-tight">
                  {meta.title}
                </h1>
                <p className="text-xs text-muted-foreground mt-0.5">{meta.description}</p>
              </div>
              <AnimatePresence mode="wait">
                {loading ? (
                  <motion.div
                    key={`skeleton-${activeArea}`}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <AreaSkeleton areaKey={activeArea} />
                  </motion.div>
                ) : (
                  <motion.div
                    key={`content-${activeArea}`}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <Suspense fallback={<AreaSkeleton areaKey={activeArea} />}>
                      <ActiveComponent />
                    </Suspense>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </main>
        </SidebarInset>
        <AdminCommandPalette />
        <KeyboardShortcutsModal />
        <CrudModals />
        <AuditLogPanel />
        <ChangelogModal />
        <QuickActionsFab />
      </SidebarProvider>
    </LiveDataProvider>
  )
}
