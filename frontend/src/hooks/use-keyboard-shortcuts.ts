'use client'

import { useEffect } from 'react'
import { useAdminStore, type AreaKey } from '@/lib/admin-store'
import { useTheme } from 'next-themes'
import { toast } from 'sonner'

export interface Shortcut {
  /** The KeyboardEvent.key value to match (case-insensitive). */
  key: string
  /** If true, requires either Meta (⌘) or Ctrl — cross-platform "command" key. */
  meta?: boolean
  /** If true, requires Ctrl specifically. */
  ctrl?: boolean
  /** If true, requires Shift. */
  shift?: boolean
  /** If true, requires Alt/Option. */
  alt?: boolean
  /** Human-readable description shown in the help modal. */
  description: string
  /** Category used to group shortcuts in the help modal. */
  category: 'Navigation' | 'Actions'
  /** The keys to render inside <kbd> elements, in display order. */
  display: string[]
  /** Optional action — when omitted the shortcut is informational only. */
  action?: () => void
}

/**
 * Static, declarative list of every keyboard shortcut in the admin console.
 * Shared between the global keydown listener and the help modal so they can
 * never drift out of sync.
 */
export function buildShortcuts(opts: {
  setActiveArea: (area: AreaKey) => void
  setCommandPaletteOpen: (open: boolean) => void
  setShortcutsModalOpen: (open: boolean) => void
  theme: string | undefined
  setTheme: (theme: string) => void
}): Shortcut[] {
  const { setActiveArea, setCommandPaletteOpen, setShortcutsModalOpen, theme, setTheme } = opts
  const modKey =
    typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform)
      ? '⌘'
      : 'Ctrl'

  return [
    // Navigation — number keys for the 7 areas
    { key: '1', description: 'Go to Overview', category: 'Navigation', display: ['1'], action: () => setActiveArea('overview') },
    { key: '2', description: 'Go to Models & Providers', category: 'Navigation', display: ['2'], action: () => setActiveArea('models') },
    { key: '3', description: 'Go to Channels', category: 'Navigation', display: ['3'], action: () => setActiveArea('channels') },
    { key: '4', description: 'Go to Tools & Integrations', category: 'Navigation', display: ['4'], action: () => setActiveArea('tools') },
    { key: '5', description: 'Go to Knowledge & Memory', category: 'Navigation', display: ['5'], action: () => setActiveArea('knowledge') },
    { key: '6', description: 'Go to Workflows', category: 'Navigation', display: ['6'], action: () => setActiveArea('workflows') },
    { key: '7', description: 'Go to System', category: 'Navigation', display: ['7'], action: () => setActiveArea('system') },

    // Actions
    { key: 'k', meta: true, description: 'Open command palette', category: 'Actions', display: [modKey, 'K'], action: () => setCommandPaletteOpen(true) },
    { key: '?', description: 'Show keyboard shortcuts', category: 'Actions', display: ['?'], action: () => setShortcutsModalOpen(true) },
    { key: '/', description: 'Show keyboard shortcuts', category: 'Actions', display: ['/'], action: () => setShortcutsModalOpen(true) },
    {
      key: 't',
      description: 'Toggle theme',
      category: 'Actions',
      display: ['T'],
      action: () => {
        const next = theme === 'dark' ? 'light' : 'dark'
        setTheme(next)
        toast.success(`Theme: ${next}`, { description: `Switched to ${next} mode` })
      },
    },
    { key: 'r', description: 'Refresh data', category: 'Actions', display: ['R'], action: () => toast.success('Data refreshed', { description: 'Latest snapshot pulled' }) },
    { key: 'n', description: 'New item (context-aware)', category: 'Actions', display: ['N'], action: () => toast.info('New item', { description: 'Creates a new entry for the current area' }) },
  ]
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  )
}

/**
 * Match a keydown event against the declared shortcut list.
 * Rules:
 *  - `meta: true` ⇒ either Meta (⌘) or Ctrl must be held.
 *  - `ctrl: true` ⇒ Ctrl specifically must be held.
 *  - `alt:  true` ⇒ Alt/Option must be held.
 *  - `shift: true` ⇒ Shift must be held.
 *  - Shortcuts that declare NO modifier are only matched when no
 *    meta/ctrl/alt modifier is held (Shift is fine because it changes
 *    the reported `key` value, e.g. shift+/ reports `?`).
 */
export function matchShortcut(s: Shortcut, e: KeyboardEvent): boolean {
  const wantsMod = Boolean(s.meta || s.ctrl || s.alt)
  if (s.meta && !(e.metaKey || e.ctrlKey)) return false
  if (s.ctrl && !e.ctrlKey) return false
  if (s.alt && !e.altKey) return false
  if (!wantsMod && (e.metaKey || e.ctrlKey || e.altKey)) return false
  if (s.shift && !e.shiftKey) return false
  return s.key.toLowerCase() === e.key.toLowerCase()
}

export function useKeyboardShortcuts() {
  const setActiveArea = useAdminStore((s) => s.setActiveArea)
  const setCommandPaletteOpen = useAdminStore((s) => s.setCommandPaletteOpen)
  const setShortcutsModalOpen = useAdminStore((s) => s.setShortcutsModalOpen)
  const { theme, setTheme } = useTheme()

  useEffect(() => {
    const shortcuts = buildShortcuts({
      setActiveArea,
      setCommandPaletteOpen,
      setShortcutsModalOpen,
      theme,
      setTheme,
    })

    const handler = (e: KeyboardEvent) => {
      // ⌘K / Ctrl+K always works, even inside inputs/textareas.
      if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault()
        setCommandPaletteOpen(true)
        return
      }

      // All other shortcuts are suppressed while typing in form fields.
      if (isTypingTarget(e.target)) return

      const shortcut = shortcuts.find((s) => matchShortcut(s, e))
      if (shortcut?.action) {
        e.preventDefault()
        shortcut.action()
      }
    }

    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [setActiveArea, setCommandPaletteOpen, setShortcutsModalOpen, theme, setTheme])
}
