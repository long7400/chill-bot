'use client'

import { useState, useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  Globe,
  Code,
  FolderOpen,
  Terminal,
  Shield,
  Activity,
  Wrench,
  Clock,
  Bot,
  Brain,
  GraduationCap,
  MessageSquare,
  Link as LinkIcon,
  Copy,
  Check,
  Plus,
  X,
  Database,
  Eraser,
  FileDown,
  ShieldCheck,
  Bug,
  Info,
  AlertTriangle,
  AlertOctagon,
  AlertCircle,
  Turtle,
  Zap,
  Power,
  Save,
  RotateCcw,
  ExternalLink,
  Server,
  Loader2,
  Bell,
} from 'lucide-react'
import { useSystemSettings, useUpdateSystemSettings, useUtilityTools, useRunUtilityTool, usePreferences, useUpdatePreferences } from '@/lib/api/hooks/use-system'
import type { SystemSettings } from '@/lib/api/contracts'
import { Skeleton } from '@/components/ui/skeleton'
import { SystemNotificationsPanel } from '@/components/admin/system-notifications-panel'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from '@/components/ui/tooltip'

// ----- Core Tools config -----
const coreToolConfig = [
  { key: 'webSearch' as const, label: 'Web Search', icon: Globe, description: 'Enable web search capabilities' },
  { key: 'codeExecution' as const, label: 'Code Execution', icon: Code, description: 'Allow code execution in sandbox' },
  { key: 'fileAccess' as const, label: 'File Access', icon: FolderOpen, description: 'Read/write file system access' },
  { key: 'shellAccess' as const, label: 'Shell Access', icon: Terminal, description: 'Direct shell command access' },
  { key: 'browserAutomation' as const, label: 'Browser Automation', icon: Shield, description: 'Automated browser interactions' },
]

// ----- Utility tool accents -----
const utilityAccents = [
  {
    icon: Database,
    color: 'text-primary',
    bg: 'bg-primary/10 border-primary/20',
    hoverBorder: 'hover:border-primary/40',
    glow: 'hover:shadow-primary/10',
    runBtn: 'bg-primary/10 text-primary border-primary/30 hover:bg-primary/20 hover:text-primary',
  },
  {
    icon: Eraser,
    color: 'text-state-ok',
    bg: 'bg-state-ok/10 border-state-ok/20',
    hoverBorder: 'hover:border-state-ok/40',
    glow: 'hover:shadow-state-ok/10',
    runBtn: 'bg-state-ok/10 text-state-ok border-state-ok/30 hover:bg-state-ok/20 hover:text-state-ok',
  },
  {
    icon: FileDown,
    color: 'text-state-info',
    bg: 'bg-state-info/10 border-state-info/20',
    hoverBorder: 'hover:border-state-info/40',
    glow: 'hover:shadow-state-info/10',
    runBtn: 'bg-state-info/10 text-state-info border-state-info/30 hover:bg-state-info/20 hover:text-state-info',
  },
  {
    icon: ShieldCheck,
    color: 'text-chart-4',
    bg: 'bg-chart-4/10 border-chart-4/20',
    hoverBorder: 'hover:border-chart-4/40',
    glow: 'hover:shadow-chart-4/10',
    runBtn: 'bg-chart-4/10 text-chart-4 border-chart-4/30 hover:bg-chart-4/20 hover:text-chart-4',
  },
]

// ----- Log level config -----
const logLevelConfig = [
  { value: 'debug', icon: Bug, label: 'Debug' },
  { value: 'info', icon: Info, label: 'Info' },
  { value: 'warn', icon: AlertTriangle, label: 'Warn' },
  { value: 'error', icon: AlertOctagon, label: 'Error' },
]

// ----- Learning rate config -----
const learningRateConfig = [
  { value: 'slow', icon: Turtle, label: 'Slow' },
  { value: 'moderate', icon: Activity, label: 'Moderate' },
  { value: 'fast', icon: Zap, label: 'Fast' },
]

const containerVariants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.06 },
  },
}

const itemVariants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] as const } },
}

// Helper: copy-to-clipboard hook
function useCopyToClipboard() {
  const [copied, setCopied] = useState<string | null>(null)
  const copy = (text: string, key: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {})
    }
    setCopied(key)
    window.setTimeout(() => setCopied(null), 1500)
    toast.success('Copied to clipboard', {
      description: text.length > 60 ? `${text.slice(0, 60)}…` : text,
    })
  }
  return { copied, copy }
}

export function AreaSystem() {
  const { data: systemSettings, isLoading: isLoadingSettings } = useSystemSettings()
  const { data: utilityTools = [], isLoading: isLoadingTools } = useUtilityTools()
  const { data: preferences, isLoading: isLoadingPrefs } = usePreferences()
  const updateSystemSettingsMutation = useUpdateSystemSettings()
  const runUtilityToolMutation = useRunUtilityTool()
  const updatePreferencesMutation = useUpdatePreferences()

  const [coreTools, setCoreTools] = useState(systemSettings?.coreTools ?? { webSearch: true, codeExecution: true, fileAccess: true, shellAccess: true, browserAutomation: true })
  const [shellBlocklist, setShellBlocklist] = useState<string[]>(systemSettings?.shellBlocklist ?? [])
  const [newBlockEntry, setNewBlockEntry] = useState('')
  const [logLevel, setLogLevel] = useState<string>(systemSettings?.logLevel ?? 'info')
  const [learningRate, setLearningRate] = useState<string>(preferences?.learningRate ?? 'moderate')
  const [selfImprovement, setSelfImprovement] = useState(preferences?.selfImprovement ?? true)
  const [feedbackCollection, setFeedbackCollection] = useState(preferences?.feedbackCollection ?? true)
  const [botName, setBotName] = useState(preferences?.botName ?? 'Row-Bot')
  const [botIdentity, setBotIdentity] = useState(preferences?.botIdentity ?? '')
  const [runningUtil, setRunningUtil] = useState<number | null>(null)
  const [errors, setErrors] = useState<{ botName?: string; botIdentity?: string }>({})
  const { copied, copy } = useCopyToClipboard()

  // Sync local state from query data on first load.
  // This is the standard pattern for initializing form state from async data.
  const settingsSynced = useRef(false)
  useEffect(() => {
    if (systemSettings && !settingsSynced.current) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCoreTools(systemSettings.coreTools)
      setShellBlocklist(systemSettings.shellBlocklist)
      setLogLevel(systemSettings.logLevel)
      settingsSynced.current = true
    }
  }, [systemSettings])

  const prefsSynced = useRef(false)
  useEffect(() => {
    if (preferences && !prefsSynced.current) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLearningRate(preferences.learningRate)
      setSelfImprovement(preferences.selfImprovement)
      setFeedbackCollection(preferences.feedbackCollection)
      setBotName(preferences.botName)
      setBotIdentity(preferences.botIdentity)
      prefsSynced.current = true
    }
  }, [preferences])

  const toggleTool = (key: keyof typeof coreTools) => {
    setCoreTools((prev) => {
      const next = { ...prev, [key]: !prev[key] }
      const tool = coreToolConfig.find((t) => t.key === key)
      if (tool) {
        toast.success(`${tool.label} ${next[key] ? 'enabled' : 'disabled'}`, {
          description: tool.description,
        })
      }
      updateSystemSettingsMutation.mutate({ coreTools: next })
      return next
    })
  }

  const handleToggleSelfImprovement = () => {
    setSelfImprovement((prev) => {
      const next = !prev
      toast.success(`Self-improvement ${next ? 'enabled' : 'disabled'}`, {
        description: next
          ? 'The bot will learn from interactions.'
          : 'The bot will stop learning from new interactions.',
      })
      return next
    })
  }

  const handleToggleFeedback = () => {
    setFeedbackCollection((prev) => {
      const next = !prev
      toast.success(`Feedback collection ${next ? 'enabled' : 'disabled'}`, {
        description: next
          ? 'User feedback will be collected.'
          : 'User feedback collection stopped.',
      })
      return next
    })
  }

  const handleRunUtility = (tool: (typeof utilityTools)[number]) => {
    setRunningUtil(tool.id)
    toast.info(`Starting "${tool.name}"…`, {
      description: tool.description,
    })
    runUtilityToolMutation.mutate(tool.id, {
      onSettled: () => setRunningUtil(null),
      onSuccess: () => {
        toast.success(`"${tool.name}" completed`, {
          description: 'Operation finished successfully.',
        })
      },
    })
  }

  const handleSavePreferences = () => {
    // Validate
    const newErrors: { botName?: string; botIdentity?: string } = {}
    if (!botName.trim()) {
      newErrors.botName = 'Bot name is required'
    } else if (botName.trim().length < 2) {
      newErrors.botName = 'Bot name must be at least 2 characters'
    } else if (botName.trim().length > 32) {
      newErrors.botName = 'Bot name must be 32 characters or less'
    }
    if (!botIdentity.trim()) {
      newErrors.botIdentity = 'Identity description is required'
    } else if (botIdentity.trim().length < 10) {
      newErrors.botIdentity = 'Identity must be at least 10 characters'
    } else if (botIdentity.trim().length > 500) {
      newErrors.botIdentity = 'Identity must be 500 characters or less'
    }
    setErrors(newErrors)

    if (Object.keys(newErrors).length > 0) {
      toast.error('Validation failed', {
        description: 'Please fix the highlighted fields.',
      })
      return
    }

    updatePreferencesMutation.mutate(
      {
        botName: botName.trim(),
        botIdentity: botIdentity.trim(),
        selfImprovement,
        feedbackCollection,
        learningRate: learningRate as 'slow' | 'moderate' | 'fast',
      },
      {
        onSuccess: () => {
          toast.success('Preferences saved', {
            description: 'Bot identity and behavior updated.',
          })
        },
      },
    )
  }

  const handleReset = () => {
    if (preferences) {
      setBotName(preferences.botName)
      setBotIdentity(preferences.botIdentity)
      setSelfImprovement(preferences.selfImprovement)
      setFeedbackCollection(preferences.feedbackCollection)
      setLearningRate(preferences.learningRate)
    }
    setErrors({})
    toast.info('Preferences reset', {
      description: 'All values restored to defaults.',
    })
  }

  const handleDisconnectTunnel = () => {
    toast.warning('Tunnel disconnected', {
      description: 'Public endpoint is no longer accessible.',
    })
  }

  const addBlockEntry = () => {
    const trimmed = newBlockEntry.trim()
    if (!trimmed) return
    const next = shellBlocklist.includes(trimmed) ? shellBlocklist : [...shellBlocklist, trimmed]
    setShellBlocklist(next)
    setNewBlockEntry('')
    updateSystemSettingsMutation.mutate({ shellBlocklist: next })
    toast.success(`Added to blocklist`, {
      description: `"${trimmed}" is now blocked.`,
    })
  }

  const removeBlockEntry = (entry: string) => {
    const next = shellBlocklist.filter((e) => e !== entry)
    setShellBlocklist(next)
    updateSystemSettingsMutation.mutate({ shellBlocklist: next })
    toast.info(`Removed "${entry}" from blocklist`)
  }

  const botInitials = botName
    .split(/[\s-]+/)
    .map((s) => s[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase()

  const isLoading = isLoadingSettings || isLoadingTools || isLoadingPrefs

  if (isLoading) {
    return (
      <motion.div
        variants={containerVariants}
        initial="hidden"
        animate="show"
      >
        <div className="space-y-4">
          <div className="flex gap-2">
            <Skeleton className="h-9 w-24 rounded-md" />
            <Skeleton className="h-9 w-24 rounded-md" />
            <Skeleton className="h-9 w-28 rounded-md" />
            <Skeleton className="h-9 w-32 rounded-md" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <motion.div key={i} variants={itemVariants}>
                <Skeleton className="h-[100px] rounded-lg" />
              </motion.div>
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Skeleton className="h-[180px] rounded-lg" />
            <Skeleton className="h-[180px] rounded-lg" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Skeleton className="h-[160px] rounded-lg" />
            <Skeleton className="h-[160px] rounded-lg" />
          </div>
        </div>
      </motion.div>
    )
  }

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="show"
    >
      <Tabs defaultValue="system">
        <TabsList>
          <TabsTrigger value="system" className="gap-1.5">
            <Server className="size-3.5" />
            System
          </TabsTrigger>
          <TabsTrigger value="utilities" className="gap-1.5">
            <Wrench className="size-3.5" />
            Utilities
          </TabsTrigger>
          <TabsTrigger value="preferences" className="gap-1.5">
            <Bot className="size-3.5" />
            Preferences
          </TabsTrigger>
          <TabsTrigger value="notifications" className="gap-1.5">
            <Bell className="size-3.5" />
            Notifications
          </TabsTrigger>
        </TabsList>

        {/* ============ System Tab ============ */}
        <TabsContent value="system" className="mt-4 space-y-4">
          {/* Core Tools Grid */}
          <motion.div variants={itemVariants}>
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <Wrench className="size-4 text-primary" />
                  Core Tools
                </CardTitle>
                <CardDescription className="text-xs">
                  Toggle core tool availability for the bot
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {coreToolConfig.map((tool) => {
                    const enabled = coreTools[tool.key]
                    return (
                      <div
                        key={tool.key}
                        className={`group relative rounded-lg border p-3 transition-all duration-200 hover:-translate-y-0.5 ${
                          enabled
                            ? 'border-primary/30 bg-primary/[0.03] hover:border-primary/40'
                            : 'border-border bg-muted/30 hover:border-muted-foreground/30'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div
                            className={`flex size-9 items-center justify-center rounded-lg border transition-colors ${
                              enabled
                                ? 'bg-primary/10 border-primary/20'
                                : 'bg-muted border-border'
                            }`}
                          >
                            <tool.icon
                              className={`size-4 ${enabled ? 'text-primary' : 'text-muted-foreground'}`}
                            />
                          </div>
                          <Switch
                            checked={enabled}
                            onCheckedChange={() => toggleTool(tool.key)}
                          />
                        </div>
                        <p className="text-sm font-medium mt-2.5">{tool.label}</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                          {tool.description}
                        </p>
                      </div>
                    )
                  })}
                </div>
              </CardContent>
            </Card>
          </motion.div>

          {/* Workspace + Shell Blocklist */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Workspace Path */}
            <motion.div variants={itemVariants}>
              <Card className="h-full">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <FolderOpen className="size-4 text-primary" />
                    Workspace Path
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Root directory for bot file operations
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="group flex items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2.5 transition-colors hover:border-primary/30">
                    <FolderOpen className="size-4 text-muted-foreground shrink-0" />
                    <code className="text-xs font-mono flex-1 truncate">
                      {systemSettings?.workspace ?? ''}
                    </code>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7 shrink-0 hover:bg-primary/10 hover:text-primary"
                          onClick={() => copy(systemSettings?.workspace ?? '', 'workspace')}
                        >
                          {copied === 'workspace' ? (
                            <Check className="size-3.5 text-state-ok" />
                          ) : (
                            <Copy className="size-3.5" />
                          )}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>
                        {copied === 'workspace' ? 'Copied!' : 'Copy path'}
                      </TooltipContent>
                    </Tooltip>
                  </div>
                </CardContent>
              </Card>
            </motion.div>

            {/* Shell Blocklist */}
            <motion.div variants={itemVariants}>
              <Card className="h-full">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <Terminal className="size-4 text-primary" />
                    Shell Blocklist
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Commands the bot is not allowed to execute
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {shellBlocklist.map((cmd) => (
                      <span
                        key={cmd}
                        className="group inline-flex items-center gap-1 rounded-md border border-state-error/20 bg-state-error/10 px-2 py-1 text-[10px] font-mono text-state-error"
                      >
                        <span className="truncate max-w-[140px]">{cmd}</span>
                        <button
                          onClick={() => removeBlockEntry(cmd)}
                          className="ml-0.5 inline-flex size-3.5 items-center justify-center rounded-sm hover:bg-state-error/20 transition-colors"
                          aria-label={`Remove ${cmd}`}
                        >
                          <X className="size-2.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      value={newBlockEntry}
                      onChange={(e) => setNewBlockEntry(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          addBlockEntry()
                        }
                      }}
                      placeholder="Add command to block…"
                      className="h-8 text-xs font-mono"
                    />
                    <Button
                      variant="outline"
                      size="icon"
                      className="size-8 shrink-0 hover:border-primary/40 hover:text-primary"
                      onClick={addBlockEntry}
                      aria-label="Add to blocklist"
                    >
                      <Plus className="size-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          </div>

          {/* Tunnel Status + Log Level */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Tunnel Status */}
            <motion.div variants={itemVariants}>
              <Card className="h-full">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <LinkIcon className="size-4 text-primary" />
                    Tunnel Status
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Secure public endpoint for your bot
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex items-center justify-between rounded-lg border border-state-ok/20 bg-state-ok/[0.04] px-3 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <span className="relative flex size-2.5">
                        <span className="absolute inline-flex size-full animate-ping rounded-full bg-state-ok opacity-60" />
                        <span className="relative inline-flex size-2.5 rounded-full bg-state-ok" />
                      </span>
                      <span className="text-sm font-medium text-state-ok capitalize">
                        {systemSettings?.tunnel ?? 'disconnected'}
                      </span>
                      <Badge variant="secondary" className="text-[9px] bg-state-ok/10 text-state-ok border border-state-ok/20 hover:bg-state-ok/10">
                        Live
                      </Badge>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 gap-1.5 text-[11px] text-state-error hover:text-state-error hover:border-state-error/40 hover:bg-state-error/10"
                      onClick={handleDisconnectTunnel}
                    >
                      <Power className="size-3" />
                      Disconnect
                    </Button>
                  </div>
                  <div className="group flex items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2.5 transition-colors hover:border-primary/30">
                    <ExternalLink className="size-3.5 text-muted-foreground shrink-0" />
                    <code className="text-xs font-mono flex-1 truncate text-primary">
                      {systemSettings?.tunnelUrl ?? ''}
                    </code>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7 shrink-0 hover:bg-primary/10 hover:text-primary"
                          onClick={() => copy(systemSettings?.tunnelUrl ?? '', 'tunnel')}
                        >
                          {copied === 'tunnel' ? (
                            <Check className="size-3.5 text-state-ok" />
                          ) : (
                            <Copy className="size-3.5" />
                          )}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>
                        {copied === 'tunnel' ? 'Copied!' : 'Copy URL'}
                      </TooltipContent>
                    </Tooltip>
                  </div>
                </CardContent>
              </Card>
            </motion.div>

            {/* Log Level */}
            <motion.div variants={itemVariants}>
              <Card className="h-full">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <Activity className="size-4 text-primary" />
                    Log Level
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Verbosity of system log output
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ToggleGroup
                    type="single"
                    value={logLevel}
                    onValueChange={(v) => {
                      if (v) {
                        setLogLevel(v)
                        updateSystemSettingsMutation.mutate({ logLevel: v as SystemSettings['logLevel'] })
                      }
                    }}
                    variant="outline"
                    className="grid grid-cols-4 w-full h-9"
                  >
                    {logLevelConfig.map((lvl) => {
                      const Icon = lvl.icon
                      const active = logLevel === lvl.value
                      return (
                        <ToggleGroupItem
                          key={lvl.value}
                          value={lvl.value}
                          aria-label={lvl.label}
                          className={`flex-col gap-0.5 h-9 py-1.5 text-[10px] font-medium transition-all ${
                            active
                              ? 'border-primary/40 bg-primary/10 text-primary data-[state=on]:bg-primary/10 data-[state=on]:text-primary'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          <Icon className="size-3.5" />
                          <span>{lvl.label}</span>
                        </ToggleGroupItem>
                      )
                    })}
                  </ToggleGroup>
                  <p className="text-[11px] text-muted-foreground mt-3 leading-relaxed">
                    {logLevel === 'debug' && 'All log messages including detailed debug output.'}
                    {logLevel === 'info' && 'General informational messages and above.'}
                    {logLevel === 'warn' && 'Warning messages and errors only.'}
                    {logLevel === 'error' && 'Only error messages will be logged.'}
                  </p>
                </CardContent>
              </Card>
            </motion.div>
          </div>
        </TabsContent>

        {/* ============ Utilities Tab ============ */}
        <TabsContent value="utilities" className="mt-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {utilityTools.map((tool, idx) => {
              const accent = utilityAccents[idx % utilityAccents.length]
              const Icon = accent.icon
              return (
                <motion.div key={tool.id} variants={itemVariants}>
                  <Card
                    className={`group gradient-border h-full transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg ${accent.hoverBorder} ${accent.glow}`}
                  >
                    <CardContent className="p-5">
                      <div className="flex items-start gap-3">
                        <div
                          className={`flex size-10 items-center justify-center rounded-lg border shrink-0 transition-colors ${accent.bg}`}
                        >
                          <Icon className={`size-5 ${accent.color}`} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-semibold">{tool.name}</p>
                            <Wrench className="size-3.5 text-muted-foreground/60 shrink-0 mt-0.5" />
                          </div>
                          <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
                            {tool.description}
                          </p>
                          <div className="flex items-center justify-between mt-4 pt-3 border-t border-border">
                            <div className="flex items-center gap-1.5 text-muted-foreground">
                              <Clock className="size-3" />
                              <span className="text-[10px] tabular-nums">
                                Last run: {tool.lastRun}
                              </span>
                            </div>
                            <Button
                              size="sm"
                              variant="outline"
                              className={`h-7 gap-1.5 text-[11px] border ${accent.runBtn}`}
                              onClick={() => handleRunUtility(tool)}
                              disabled={runningUtil === tool.id}
                            >
                              {runningUtil === tool.id ? (
                                <Loader2 className="size-3 animate-spin" />
                              ) : (
                                <Zap className="size-3" />
                              )}
                              {runningUtil === tool.id ? 'Running…' : 'Run Now'}
                            </Button>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              )
            })}
          </div>
        </TabsContent>

        {/* ============ Preferences Tab ============ */}
        <TabsContent value="preferences" className="mt-4 space-y-4">
          {/* Bot Identity */}
          <motion.div variants={itemVariants}>
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <Bot className="size-4 text-primary" />
                  Bot Identity
                </CardTitle>
                <CardDescription className="text-xs">
                  How your bot presents itself to users
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center gap-4 pb-4 border-b border-border">
                  <div className="relative">
                    <div className="flex size-16 items-center justify-center rounded-full bg-gradient-to-br from-primary/20 to-primary/5 border border-primary/30 text-primary font-bold text-lg tabular-nums">
                      {botInitials || 'RB'}
                    </div>
                    <span className="absolute bottom-0 right-0 size-4 rounded-full bg-state-ok border-2 border-card" />
                  </div>
                  <div>
                    <p className="text-sm font-medium">{botName || 'Row-Bot'}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Identity configured</p>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="bot-name" className="text-xs font-medium flex items-center gap-1.5">
                    <Bot className="size-3.5 text-muted-foreground" />
                    Bot Name
                  </Label>
                  <Input
                    id="bot-name"
                    value={botName}
                    onChange={(e) => {
                      setBotName(e.target.value)
                      if (errors.botName) setErrors((prev) => ({ ...prev, botName: undefined }))
                    }}
                    className={`h-9 text-sm ${errors.botName ? 'border-state-error ring-1 ring-state-error/30' : ''}`}
                    placeholder="Enter bot name…"
                  />
                  {errors.botName && (
                    <p className="text-[11px] text-state-error flex items-center gap-1">
                      <AlertCircle className="size-3" />
                      {errors.botName}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="bot-identity" className="text-xs font-medium flex items-center gap-1.5">
                    <Brain className="size-3.5 text-muted-foreground" />
                    Identity
                  </Label>
                  <Textarea
                    id="bot-identity"
                    value={botIdentity}
                    onChange={(e) => {
                      setBotIdentity(e.target.value)
                      if (errors.botIdentity) setErrors((prev) => ({ ...prev, botIdentity: undefined }))
                    }}
                    className={`min-h-20 text-sm ${errors.botIdentity ? 'border-state-error ring-1 ring-state-error/30' : ''}`}
                    placeholder="Describe the bot's identity and purpose…"
                  />
                  <div className="flex items-center justify-between">
                    {errors.botIdentity ? (
                      <p className="text-[11px] text-state-error flex items-center gap-1">
                        <AlertCircle className="size-3" />
                        {errors.botIdentity}
                      </p>
                    ) : (
                      <span />
                    )}
                    <p className={`text-[10px] tabular-nums ${
                      botIdentity.length > 500 ? 'text-state-error' : botIdentity.length > 400 ? 'text-state-warn' : 'text-muted-foreground'
                    }`}>
                      {botIdentity.length}/500
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </motion.div>

          {/* Self-Improvement */}
          <motion.div variants={itemVariants}>
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <GraduationCap className="size-4 text-primary" />
                  Self-Improvement
                </CardTitle>
                <CardDescription className="text-xs">
                  Configure how the bot learns and improves over time
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between gap-4 pb-4 border-b border-border">
                  <div className="flex items-center gap-3">
                    <div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 border border-primary/20">
                      <GraduationCap className="size-4 text-primary" />
                    </div>
                    <div>
                      <p className="text-sm font-medium">Self-Improvement</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Allow the bot to learn from interactions
                      </p>
                    </div>
                  </div>
                  <Switch
                    checked={selfImprovement}
                    onCheckedChange={handleToggleSelfImprovement}
                  />
                </div>
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex size-9 items-center justify-center rounded-lg border transition-colors ${
                          selfImprovement
                            ? 'bg-chart-4/10 border-chart-4/20'
                            : 'bg-muted border-border'
                        }`}
                      >
                        <LinkIcon
                          className={`size-4 ${selfImprovement ? 'text-chart-4' : 'text-muted-foreground'}`}
                        />
                      </div>
                      <div>
                        <p className="text-sm font-medium">Learning Rate</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          How aggressively the bot adapts
                        </p>
                      </div>
                    </div>
                  </div>
                  <ToggleGroup
                    type="single"
                    value={learningRate}
                    onValueChange={(v) => v && setLearningRate(v)}
                    variant="outline"
                    className="grid grid-cols-3 w-full h-9 disabled:opacity-50"
                    disabled={!selfImprovement}
                  >
                    {learningRateConfig.map((rate) => {
                      const Icon = rate.icon
                      const active = learningRate === rate.value
                      return (
                        <ToggleGroupItem
                          key={rate.value}
                          value={rate.value}
                          aria-label={rate.label}
                          className={`flex-col gap-0.5 h-9 py-1.5 text-[10px] font-medium transition-all ${
                            active
                              ? 'border-chart-4/40 bg-chart-4/10 text-chart-4 data-[state=on]:bg-chart-4/10 data-[state=on]:text-chart-4'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          <Icon className="size-3.5" />
                          <span>{rate.label}</span>
                        </ToggleGroupItem>
                      )
                    })}
                  </ToggleGroup>
                </div>
              </CardContent>
            </Card>
          </motion.div>

          {/* Feedback Collection */}
          <motion.div variants={itemVariants}>
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <MessageSquare className="size-4 text-primary" />
                  Feedback Collection
                </CardTitle>
                <CardDescription className="text-xs">
                  Manage how the bot collects and uses user feedback
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex size-9 items-center justify-center rounded-lg border transition-colors ${
                        feedbackCollection
                          ? 'bg-state-ok/10 border-state-ok/20'
                          : 'bg-muted border-border'
                      }`}
                    >
                      <MessageSquare
                        className={`size-4 ${feedbackCollection ? 'text-state-ok' : 'text-muted-foreground'}`}
                      />
                    </div>
                    <div>
                      <p className="text-sm font-medium">Feedback Collection</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Collect user feedback to improve response quality
                      </p>
                    </div>
                  </div>
                  <Switch
                    checked={feedbackCollection}
                    onCheckedChange={handleToggleFeedback}
                  />
                </div>
              </CardContent>
            </Card>
          </motion.div>

          {/* Action Buttons */}
          <motion.div
            variants={itemVariants}
            className="flex items-center justify-end gap-2 pt-2"
          >
            <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-xs" onClick={handleReset}>
              <RotateCcw className="size-3.5" />
              Reset
            </Button>
            <Button size="sm" className="h-8 gap-1.5 glow-primary" onClick={handleSavePreferences}>
              <Save className="size-3.5" />
              Save Changes
            </Button>
          </motion.div>
        </TabsContent>

        {/* ============ Notifications Tab ============ */}
        <TabsContent value="notifications" className="mt-4">
          <SystemNotificationsPanel />
        </TabsContent>
      </Tabs>
    </motion.div>
  )
}
