/**
 * Admin UI Store — Zustand store for UI-only state.
 *
 * All data state (entities, collections, live metrics) is managed via
 * TanStack Query hooks.  This store exclusively handles:
 *   - Navigation (active area, sidebar, recent areas)
 *   - Modal / drawer open/close state
 *   - Starred / favorites
 *   - Live toggle
 *   - CRUD modal form state (modalType, editingItem, deleteTarget)
 */

import { create } from 'zustand'
import { toast } from 'sonner'
import { mockApi } from '@/lib/api/mock'

// ---------------------------------------------------------------------------
// Re-export domain types from contracts for backward compatibility
// Components that previously imported these from admin-store still work.
// ---------------------------------------------------------------------------

export type { AreaKey } from '@/lib/api/contracts'
export type {
  ProviderItem,
  Model,
  ChannelItem,
  WorkflowItem,
  KnowledgeEntityItem,
  Document,
  SearchTool,
  Skill,
  Account,
  McpServer,
  Plugin,
  LiveEvent,
  NotificationItem,
  AuditEntry,
  LiveMetrics,
} from '@/lib/api/contracts'

// ---------------------------------------------------------------------------
// UI-only types
// ---------------------------------------------------------------------------

export type ModalType =
  | 'workflow'
  | 'provider'
  | 'channel'
  | 'entity'
  | 'delete'
  | null

export interface StarredItem {
  key: string
  label: string
  area: import('@/lib/api/contracts').AreaKey
  icon: string
}

interface DeleteTarget {
  type: string
  name: string
  onConfirm: () => void
}

interface RecentAreaEntry {
  area: import('@/lib/api/contracts').AreaKey
  timestamp: number
}

// ---------------------------------------------------------------------------
// Store interface
// ---------------------------------------------------------------------------

interface AdminUiState {
  // ── Navigation ──────────────────────────────────────────────────────────
  activeArea: import('@/lib/api/contracts').AreaKey
  sidebarCollapsed: boolean
  recentAreas: RecentAreaEntry[]
  setActiveArea: (area: import('@/lib/api/contracts').AreaKey) => void
  pushRecentArea: (area: import('@/lib/api/contracts').AreaKey) => void
  toggleSidebar: () => void
  setSidebarCollapsed: (collapsed: boolean) => void

  // ── Command palette & modals ────────────────────────────────────────────
  commandPaletteOpen: boolean
  setCommandPaletteOpen: (open: boolean) => void
  shortcutsModalOpen: boolean
  setShortcutsModalOpen: (open: boolean) => void
  changelogOpen: boolean
  setChangelogOpen: (open: boolean) => void

  // ── CRUD modal form state ───────────────────────────────────────────────
  modalType: ModalType
  editingItem: any | null
  deleteTarget: DeleteTarget | null
  openModal: (type: ModalType, item?: any | null) => void
  closeModal: () => void
  openDelete: (type: string, name: string, onConfirm: () => void) => void

  // ── Workflow execution detail drawer ────────────────────────────────────
  executionDetailOpen: boolean
  executionDetailWorkflowId: string | null
  executionDetailHistoryId: string | null
  setExecutionDetail: (workflowId: string, historyId?: string | null) => void
  setExecutionDetailOpen: (open: boolean) => void

  // ── Channel health detail drawer ────────────────────────────────────────
  channelDetailOpen: boolean
  channelDetailId: string | null
  setChannelDetail: (id: string | null) => void

  // ── Model comparison drawer ─────────────────────────────────────────────
  modelCompareOpen: boolean
  modelCompareIds: number[]
  toggleModelCompare: (id: number) => void
  setModelCompareOpen: (open: boolean) => void
  clearModelCompare: () => void

  // ── Knowledge entity detail drawer ──────────────────────────────────────
  entityDetailOpen: boolean
  entityDetailId: number | null
  setEntityDetail: (id: number | null) => void

  // ── Audit panel ─────────────────────────────────────────────────────────
  auditPanelOpen: boolean
  setAuditPanelOpen: (open: boolean) => void

  // ── Live toggle ─────────────────────────────────────────────────────────
  isLive: boolean
  setLive: (live: boolean) => void

  // ── Bulk import actions ─────────────────────────────────────────────────
  importProviders: (items: Record<string, any>[]) => void
  importChannels: (items: Record<string, any>[]) => void

  // ── Starred / Favorites ─────────────────────────────────────────────────
  starredItems: StarredItem[]
  toggleStarred: (item: StarredItem) => void
  isStarred: (key: string) => boolean
}

// ---------------------------------------------------------------------------
// Store implementation
// ---------------------------------------------------------------------------

export const useAdminStore = create<AdminUiState>((set, get) => ({
  // ── Navigation ──────────────────────────────────────────────────────────
  activeArea: 'overview',
  sidebarCollapsed: false,
  recentAreas: [],

  pushRecentArea: (area) =>
    set((state) => {
      const entry: RecentAreaEntry = { area, timestamp: Date.now() }
      const deduped = state.recentAreas.filter((r) => r.area !== area)
      return { recentAreas: [entry, ...deduped].slice(0, 5) }
    }),

  setActiveArea: (area) => {
    if (get().activeArea !== area) {
      get().pushRecentArea(area)
    }
    set({ activeArea: area })
  },

  toggleSidebar: () =>
    set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),

  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),

  // ── Command palette & modals ────────────────────────────────────────────
  commandPaletteOpen: false,
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),

  shortcutsModalOpen: false,
  setShortcutsModalOpen: (open) => set({ shortcutsModalOpen: open }),

  changelogOpen: false,
  setChangelogOpen: (open) => set({ changelogOpen: open }),

  // ── CRUD modal form state ───────────────────────────────────────────────
  modalType: null,
  editingItem: null,
  deleteTarget: null,

  openModal: (type, item = null) =>
    set({ modalType: type, editingItem: item }),

  closeModal: () => set({ modalType: null, editingItem: null }),

  openDelete: (type, name, onConfirm) =>
    set({ modalType: 'delete', deleteTarget: { type, name, onConfirm } }),

  // ── Workflow execution detail drawer ────────────────────────────────────
  executionDetailOpen: false,
  executionDetailWorkflowId: null,
  executionDetailHistoryId: null,

  setExecutionDetail: (workflowId, historyId = null) =>
    set({
      executionDetailOpen: true,
      executionDetailWorkflowId: workflowId,
      executionDetailHistoryId: historyId,
    }),

  setExecutionDetailOpen: (open) =>
    set((state) => ({
      executionDetailOpen: open,
      executionDetailWorkflowId: open ? state.executionDetailWorkflowId : null,
      executionDetailHistoryId: open ? state.executionDetailHistoryId : null,
    })),

  // ── Channel health detail drawer ────────────────────────────────────────
  channelDetailOpen: false,
  channelDetailId: null,
  setChannelDetail: (id) =>
    set({ channelDetailOpen: id !== null, channelDetailId: id }),

  // ── Model comparison drawer ─────────────────────────────────────────────
  modelCompareOpen: false,
  modelCompareIds: [],

  toggleModelCompare: (id) =>
    set((state) => {
      if (state.modelCompareIds.includes(id)) {
        return { modelCompareIds: state.modelCompareIds.filter((x) => x !== id) }
      }
      if (state.modelCompareIds.length >= 4) {
        toast.warning('Maximum 4 models can be compared at once')
        return {}
      }
      return { modelCompareIds: [...state.modelCompareIds, id] }
    }),

  setModelCompareOpen: (open) => set({ modelCompareOpen: open }),
  clearModelCompare: () => set({ modelCompareIds: [] }),

  // ── Knowledge entity detail drawer ──────────────────────────────────────
  entityDetailOpen: false,
  entityDetailId: null,
  setEntityDetail: (id) =>
    set({ entityDetailOpen: id !== null, entityDetailId: id }),

  // ── Audit panel ─────────────────────────────────────────────────────────
  auditPanelOpen: false,
  setAuditPanelOpen: (open) => set({ auditPanelOpen: open }),

  // ── Live toggle ─────────────────────────────────────────────────────────
  isLive: true,
  setLive: (live) => set({ isLive: live }),

  // ── Bulk import actions ─────────────────────────────────────────────────
  importProviders: (items) => {
    toast.promise(mockApi.importProviders(items), {
      loading: 'Importing providers...',
      success: (created) => `Imported ${created.length} provider${created.length === 1 ? '' : 's'}`,
      error: 'Failed to import providers',
    })
  },

  importChannels: (items) => {
    toast.promise(mockApi.importChannels(items), {
      loading: 'Importing channels...',
      success: (created) => `Imported ${created.length} channel${created.length === 1 ? '' : 's'}`,
      error: 'Failed to import channels',
    })
  },

  // ── Starred / Favorites ─────────────────────────────────────────────────
  starredItems: [],

  toggleStarred: (item) =>
    set((state) => {
      const exists = state.starredItems.some((s) => s.key === item.key)
      return {
        starredItems: exists
          ? state.starredItems.filter((s) => s.key !== item.key)
          : [{ ...item }, ...state.starredItems],
      }
    }),

  isStarred: (key) => get().starredItems.some((s) => s.key === key),
}))
