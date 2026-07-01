'use client'

import {
  LayoutDashboard,
  Brain,
  Radio,
  Wrench,
  BookOpen,
  GitBranch,
  Settings,
  HelpCircle,
  Bot,
  Circle,
  Sparkles,
} from 'lucide-react'
import { useAdminStore, type AreaKey } from '@/lib/admin-store'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
} from '@/components/ui/sidebar'

// ---------------------------------------------------------------------------
// Nav items — `iconName` is the lucide icon name (string) so we can persist
// it on StarredItem without holding a React element reference.
// ---------------------------------------------------------------------------
const navItems: {
  key: AreaKey
  label: string
  icon: React.ElementType
  iconName: string
}[] = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard, iconName: 'LayoutDashboard' },
  { key: 'models', label: 'Models & Providers', icon: Brain, iconName: 'Brain' },
  { key: 'channels', label: 'Channels', icon: Radio, iconName: 'Radio' },
  { key: 'tools', label: 'Tools & Integrations', icon: Wrench, iconName: 'Wrench' },
  { key: 'knowledge', label: 'Knowledge & Memory', icon: BookOpen, iconName: 'BookOpen' },
  { key: 'workflows', label: 'Workflows', icon: GitBranch, iconName: 'GitBranch' },
  { key: 'system', label: 'System', icon: Settings, iconName: 'Settings' },
]

const bottomItems = [
  { label: 'Help & Docs', icon: HelpCircle },
]

export function AdminSidebar() {
  const activeArea = useAdminStore((s) => s.activeArea)
  const setActiveArea = useAdminStore((s) => s.setActiveArea)
  const isLive = useAdminStore((s) => s.isLive)
  const setChangelogOpen = useAdminStore((s) => s.setChangelogOpen)

  return (
    <Sidebar collapsible="icon" className="border-r border-border">
      <SidebarHeader className="px-3 py-4">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" className="gap-3">
              <div className="relative flex aspect-square size-8 items-center justify-center rounded-lg bg-gradient-to-br from-primary to-primary/80 text-primary-foreground shadow-lg shadow-primary/20">
                <Bot className="size-4" />
                {isLive && (
                  <span className="absolute -bottom-0.5 -right-0.5 flex size-3">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-state-ok opacity-60" />
                    <span className="relative inline-flex size-2.5 rounded-full bg-state-ok border border-sidebar" />
                  </span>
                )}
              </div>
              <div className="flex flex-col gap-0.5 leading-none group-data-[collapsible=icon]:hidden">
                <span className="font-semibold text-sm">Row-Bot</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">Console</span>
                  {isLive && (
                    <span className="flex items-center gap-1 text-[9px] text-state-ok font-medium">
                      <Circle className="size-1.5 fill-state-ok" />
                      Live
                    </span>
                  )}
                </div>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarSeparator />
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel className="text-[10px] uppercase tracking-wider">Navigation</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItems.map((item) => {
                const isActive = activeArea === item.key
                return (
                  <SidebarMenuItem key={item.key}>
                    <SidebarMenuButton
                      isActive={isActive}
                      onClick={() => setActiveArea(item.key)}
                      tooltip={item.label}
                      className={`group/nav relative pl-3 transition-all duration-200 ${
                        isActive
                          ? 'bg-sidebar-accent text-sidebar-accent-foreground font-medium'
                          : 'text-sidebar-foreground/70 hover:text-sidebar-foreground'
                      }`}
                    >
                      {/* Active indicator bar — always rendered (transparent
                          when inactive) so the icon's visual X position is
                          identical across active/inactive states. The bar
                          sits in the 3px gutter reserved by `pl-3`. */}
                      <div
                        className={`absolute left-0 top-1/2 -translate-y-1/2 h-5 w-[3px] rounded-r-full transition-colors duration-200 ${
                          isActive
                            ? 'bg-primary shadow-[0_0_8px_oklch(0.7_0.24_41/0.4)]'
                            : 'bg-transparent'
                        }`}
                        aria-hidden
                      />
                      <item.icon className={`size-4 shrink-0 transition-colors ${isActive ? 'text-primary' : ''}`} />
                      <span className="min-w-0 flex-1 truncate group-data-[collapsible=icon]:hidden">{item.label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarSeparator />
        {/* Version info */}
        <div className="px-3 py-1 group-data-[collapsible=icon]:hidden">
          <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
            <Sparkles className="size-3 text-primary/60" />
            <span>v2.4.1 · <span className="text-primary/70">Pro</span></span>
          </div>
        </div>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip="What's New"
              className="text-muted-foreground pl-3"
              onClick={() => setChangelogOpen(true)}
            >
              <Sparkles className="size-4" />
              <span>What&apos;s New</span>
              <span className="ml-auto inline-flex items-center rounded bg-primary px-1.5 py-0.5 text-[9px] font-bold text-primary-foreground uppercase tracking-wider group-data-[collapsible=icon]:hidden">
                NEW
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          {bottomItems.map((item) => (
            <SidebarMenuItem key={item.label}>
              <SidebarMenuButton tooltip={item.label} className="text-muted-foreground pl-3">
                <item.icon className="size-4" />
                <span>{item.label}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
