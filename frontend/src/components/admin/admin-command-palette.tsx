'use client'

import { useEffect } from 'react'
import { motion } from 'framer-motion'
import {
  LayoutDashboard,
  Brain,
  Radio,
  Wrench,
  BookOpen,
  GitBranch,
  Settings,
  Clock,
} from 'lucide-react'
import { useAdminStore, type AreaKey } from '@/lib/admin-store'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command'
import { formatRelativeTime } from '@/components/admin/audit-log-panel'

const navItems: { key: AreaKey; label: string; icon: React.ElementType; keywords: string[] }[] = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard, keywords: ['dashboard', 'home'] },
  { key: 'models', label: 'Models & Providers', icon: Brain, keywords: ['llm', 'ai', 'gpt', 'claude', 'ollama'] },
  { key: 'channels', label: 'Channels', icon: Radio, keywords: ['telegram', 'discord', 'slack', 'whatsapp', 'messaging'] },
  { key: 'tools', label: 'Tools & Integrations', icon: Wrench, keywords: ['skills', 'mcp', 'plugins', 'search', 'integrations'] },
  { key: 'knowledge', label: 'Knowledge & Memory', icon: BookOpen, keywords: ['documents', 'memory', 'embeddings', 'vectors'] },
  { key: 'workflows', label: 'Workflows', icon: GitBranch, keywords: ['automation', 'triggers', 'pipelines'] },
  { key: 'system', label: 'System', icon: Settings, keywords: ['preferences', 'utilities', 'config', 'tools'] },
]

const navByKey: Record<AreaKey, { label: string; icon: React.ElementType }> = {
  overview: { label: 'Overview', icon: LayoutDashboard },
  models: { label: 'Models & Providers', icon: Brain },
  channels: { label: 'Channels', icon: Radio },
  tools: { label: 'Tools & Integrations', icon: Wrench },
  knowledge: { label: 'Knowledge & Memory', icon: BookOpen },
  workflows: { label: 'Workflows', icon: GitBranch },
  system: { label: 'System', icon: Settings },
}

export function AdminCommandPalette() {
  const commandPaletteOpen = useAdminStore((s) => s.commandPaletteOpen)
  const setCommandPaletteOpen = useAdminStore((s) => s.setCommandPaletteOpen)
  const setActiveArea = useAdminStore((s) => s.setActiveArea)
  const recentAreas = useAdminStore((s) => s.recentAreas)

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setCommandPaletteOpen(!commandPaletteOpen)
      }
    }
    document.addEventListener('keydown', down)
    return () => document.removeEventListener('keydown', down)
  }, [commandPaletteOpen, setCommandPaletteOpen])

  const runCommand = (command: () => void) => {
    setCommandPaletteOpen(false)
    command()
  }

  return (
    <CommandDialog open={commandPaletteOpen} onOpenChange={setCommandPaletteOpen}>
      <CommandInput placeholder="Type a command or search..." />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>

        {recentAreas.length > 0 && (
          <CommandGroup
            heading={
              <span className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                <Clock className="size-3" />
                Recent
              </span>
            }
          >
            {recentAreas.map((entry, index) => {
              const meta = navByKey[entry.area]
              if (!meta) return null
              const Icon = meta.icon
              return (
                <motion.div
                  key={`recent-${entry.area}`}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{
                    duration: 0.22,
                    delay: index * 0.05,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                >
                  <CommandItem
                    value={`${meta.label} recent ${entry.area}`}
                    onSelect={() => runCommand(() => setActiveArea(entry.area))}
                  >
                    <Icon className="size-4 mr-2 text-primary" />
                    <span className="flex-1">{meta.label}</span>
                    <span className="text-[10px] text-muted-foreground tabular-nums ml-auto">
                      {formatRelativeTime(entry.timestamp)}
                    </span>
                  </CommandItem>
                </motion.div>
              )
            })}
          </CommandGroup>
        )}

        {recentAreas.length > 0 && <CommandSeparator />}

        <CommandGroup heading="Navigation">
          {navItems.map((item) => (
            <CommandItem
              key={item.key}
              value={`${item.label} ${item.keywords.join(' ')}`}
              onSelect={() => runCommand(() => setActiveArea(item.key))}
            >
              <item.icon className="size-4 mr-2" />
              <span>{item.label}</span>
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Quick Actions">
          <CommandItem value="Toggle theme" onSelect={() => runCommand(() => {})}>
            <Settings className="size-4 mr-2" />
            <span>Toggle Theme</span>
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
