'use client'

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Workflow as WorkflowIcon,
  Cloud,
  Send,
  Database,
  KeyRound,
  Eye,
  EyeOff,
  Loader2,
  AlertTriangle,
  Plus,
  Save,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAdminStore } from '@/lib/admin-store'
import { useCreateWorkflow, useUpdateWorkflow } from '@/lib/api/hooks/use-workflows'
import {
  useCreateProvider,
  useUpdateProvider,
  useCreateChannel,
  useUpdateChannel,
  useCreateEntity,
  useUpdateEntity,
} from '@/lib/api/hooks'

// ---------------------------------------------------------------------------
// Reusable gradient-border dialog wrapper
// ---------------------------------------------------------------------------
function PremiumDialog({
  open,
  onOpenChange,
  children,
  maxWidth = 'sm:max-w-md',
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  children: React.ReactNode
  maxWidth?: string
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={`${maxWidth} p-0 overflow-hidden gap-0 border-border/60 bg-popover/95 backdrop-blur-xl`}
        showCloseButton
      >
        {/* Gradient top accent bar */}
        <div className="h-0.5 w-full bg-gradient-to-r from-primary/0 via-primary to-primary/0" />
        {children}
      </DialogContent>
    </Dialog>
  )
}

function ModalBody({
  icon: Icon,
  iconColor,
  iconBg,
  title,
  description,
  children,
}: {
  icon: React.ElementType
  iconColor: string
  iconBg: string
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <>
      <DialogHeader className="p-6 pb-3">
        <div className="flex items-center gap-3">
          <div
            className={`flex size-10 items-center justify-center rounded-xl border ${iconBg}`}
          >
            <Icon className={`size-5 ${iconColor}`} />
          </div>
          <div className="space-y-1">
            <DialogTitle className="text-base font-semibold tracking-tight">
              {title}
            </DialogTitle>
            <DialogDescription className="text-xs">{description}</DialogDescription>
          </div>
        </div>
      </DialogHeader>
      <div className="px-6 pb-4 space-y-4">{children}</div>
    </>
  )
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null
  return (
    <motion.p
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      className="text-[11px] text-state-error flex items-center gap-1 mt-1"
    >
      <AlertTriangle className="size-3" />
      {message}
    </motion.p>
  )
}

// ===========================================================================
// A. Add/Edit Workflow Modal
// ===========================================================================
interface WorkflowFormState {
  name: string
  trigger: 'scheduled' | 'webhook' | 'task'
  triggerDetail: string
  description: string
}

function WorkflowModal({
  open,
  onOpenChange,
  editing,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  editing: any
}) {
  const createWorkflowMutation = useCreateWorkflow()
  const updateWorkflowMutation = useUpdateWorkflow()
  // Treat prefilled-but-idless items (e.g. from a template) as "new" so the
  // modal shows the create copy while still pre-filling the form fields.
  const isEditing = !!editing?.id
  // Form is initialized directly from `editing` — the parent CrudModals
  // component remounts this modal (via a key) whenever the editing target
  // changes, so this initializer is sufficient.
  const [form, setForm] = useState<WorkflowFormState>(() => ({
    name: editing?.name ?? '',
    trigger: (editing?.trigger as WorkflowFormState['trigger']) ?? 'scheduled',
    triggerDetail: editing?.triggerDetail ?? '',
    description: editing?.description ?? '',
  }))
  const [errors, setErrors] = useState<{ name?: string; triggerDetail?: string }>({})
  const [saving, setSaving] = useState(false)

  const validate = () => {
    const next: typeof errors = {}
    if (!form.name.trim()) next.name = 'Name is required'
    else if (form.name.trim().length < 3) next.name = 'Name must be at least 3 characters'
    if (!form.triggerDetail.trim()) next.triggerDetail = 'Trigger detail is required'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSave = () => {
    if (!validate()) return
    setSaving(true)
    if (isEditing && editing?.id) {
      updateWorkflowMutation.mutate(
        {
          id: editing.id,
          data: {
            name: form.name.trim(),
            trigger: form.trigger,
            triggerDetail: form.triggerDetail.trim(),
            description: form.description.trim() || undefined,
          },
        },
        {
          onSettled: () => setSaving(false),
          onSuccess: () => {
            onOpenChange(false)
            toast.success('Workflow updated successfully', {
              description: `"${form.name.trim()}" has been updated.`,
            })
          },
        },
      )
    } else {
      createWorkflowMutation.mutate(
        {
          name: form.name.trim(),
          trigger: form.trigger,
          triggerDetail: form.triggerDetail.trim(),
          description: form.description.trim() || undefined,
          steps: editing?.steps ?? 3,
          lastRun: editing?.lastRun ?? 'Never',
          status: editing?.status ?? 'pending',
        },
        {
          onSettled: () => setSaving(false),
          onSuccess: () => {
            onOpenChange(false)
            toast.success('Workflow created successfully', {
              description: `"${form.name.trim()}" has been created.`,
            })
          },
        },
      )
    }
  }

  return (
    <PremiumDialog open={open} onOpenChange={onOpenChange}>
      <ModalBody
        icon={WorkflowIcon}
        iconColor="text-primary"
        iconBg="bg-primary/10 border-primary/20"
        title={isEditing ? 'Edit Workflow' : 'New Workflow'}
        description={
          isEditing
            ? 'Update the workflow configuration below.'
            : 'Define a trigger and details for your new automation.'
        }
      >
        <div className="space-y-2">
          <Label htmlFor="wf-name" className="text-xs font-medium">
            Name <span className="text-state-error">*</span>
          </Label>
          <Input
            id="wf-name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="e.g. Daily Report"
            className="h-9 text-sm"
            autoFocus
          />
          <FieldError message={errors.name} />
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-medium">Trigger Type</Label>
          <Select
            value={form.trigger}
            onValueChange={(v) =>
              setForm({ ...form, trigger: v as WorkflowFormState['trigger'] })
            }
          >
            <SelectTrigger className="w-full h-9 text-sm">
              <SelectValue placeholder="Select trigger type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="scheduled" className="text-xs">Scheduled (cron)</SelectItem>
              <SelectItem value="webhook" className="text-xs">Webhook (HTTP)</SelectItem>
              <SelectItem value="task" className="text-xs">Task (event-based)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="wf-detail" className="text-xs font-medium">
            Trigger Detail <span className="text-state-error">*</span>
          </Label>
          <Input
            id="wf-detail"
            value={form.triggerDetail}
            onChange={(e) => setForm({ ...form, triggerDetail: e.target.value })}
            placeholder={
              form.trigger === 'scheduled'
                ? 'Every day 09:00'
                : form.trigger === 'webhook'
                  ? 'POST /webhook'
                  : 'User created event'
            }
            className="h-9 text-sm font-mono"
          />
          <FieldError message={errors.triggerDetail} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="wf-desc" className="text-xs font-medium">
            Description <span className="text-muted-foreground/60">(optional)</span>
          </Label>
          <Textarea
            id="wf-desc"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Briefly describe what this workflow does…"
            className="min-h-[72px] text-sm resize-none"
          />
        </div>

        <DialogFooter className="px-6 pb-6 pt-2 gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="h-9"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            size="sm"
            className="h-9 gap-1.5 glow-primary"
            onClick={handleSave}
            disabled={saving}
          >
            {saving ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : isEditing ? (
              <Save className="size-3.5" />
            ) : (
              <Plus className="size-3.5" />
            )}
            {saving ? 'Saving…' : isEditing ? 'Save Changes' : 'Create Workflow'}
          </Button>
        </DialogFooter>
      </ModalBody>
    </PremiumDialog>
  )
}

// ===========================================================================
// B. Add/Edit Provider Modal
// ===========================================================================
interface ProviderFormState {
  name: string
  type: 'cloud' | 'local' | 'custom'
  apiKey: string
  endpoint: string
}

function ProviderModal({
  open,
  onOpenChange,
  editing,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  editing: any
}) {
  const createProviderMutation = useCreateProvider()
  const updateProviderMutation = useUpdateProvider()
  const isEditing = !!editing?.id
  const [form, setForm] = useState<ProviderFormState>(() => ({
    name: editing?.name ?? '',
    type: (editing?.type as ProviderFormState['type']) ?? 'cloud',
    apiKey: editing?.apiKey && editing.apiKey.startsWith('sk-') ? '' : (editing?.apiKey ?? ''),
    endpoint: editing?.endpoint ?? '',
  }))
  const [showKey, setShowKey] = useState(false)
  const [errors, setErrors] = useState<{ name?: string }>({})
  const [saving, setSaving] = useState(false)

  const validate = () => {
    const next: typeof errors = {}
    if (!form.name.trim()) next.name = 'Provider name is required'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSave = () => {
    if (!validate()) return
    setSaving(true)
    const maskedKey = form.apiKey
      ? `${form.apiKey.slice(0, 6)}…${form.apiKey.slice(-4)}`
      : null
    if (isEditing && editing?.id) {
      updateProviderMutation.mutate(
        {
          id: editing.id,
          data: {
            name: form.name.trim(),
            type: form.type,
            apiKey: maskedKey,
            endpoint: form.endpoint.trim() || undefined,
            status: 'configured',
            models: editing.models ?? [],
          },
        },
        {
          onSettled: () => setSaving(false),
          onSuccess: () => {
            onOpenChange(false)
            toast.success('Provider updated successfully', {
              description: `"${form.name.trim()}" is now configured.`,
            })
          },
        },
      )
    } else {
      createProviderMutation.mutate(
        {
          name: form.name.trim(),
          type: form.type,
          apiKey: maskedKey,
          endpoint: form.endpoint.trim() || undefined,
          status: 'configured',
          models: editing?.models ?? [],
        },
        {
          onSettled: () => setSaving(false),
          onSuccess: () => {
            onOpenChange(false)
            toast.success('Provider added successfully', {
              description: `"${form.name.trim()}" is now configured.`,
            })
          },
        },
      )
    }
  }

  return (
    <PremiumDialog open={open} onOpenChange={onOpenChange}>
      <ModalBody
        icon={Cloud}
        iconColor="text-state-info"
        iconBg="bg-state-info/10 border-state-info/20"
        title={isEditing ? 'Edit Provider' : 'Add Provider'}
        description={
          isEditing
            ? 'Update LLM provider credentials.'
            : 'Connect a new LLM provider to Row-Bot.'
        }
      >
        <div className="space-y-2">
          <Label htmlFor="pr-name" className="text-xs font-medium">
            Name <span className="text-state-error">*</span>
          </Label>
          <Input
            id="pr-name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="e.g. OpenAI, Anthropic, Ollama"
            className="h-9 text-sm"
            autoFocus
          />
          <FieldError message={errors.name} />
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-medium">Type</Label>
          <Select
            value={form.type}
            onValueChange={(v) => setForm({ ...form, type: v as ProviderFormState['type'] })}
          >
            <SelectTrigger className="w-full h-9 text-sm">
              <SelectValue placeholder="Select type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="cloud" className="text-xs">Cloud (API)</SelectItem>
              <SelectItem value="local" className="text-xs">Local (self-hosted)</SelectItem>
              <SelectItem value="custom" className="text-xs">Custom endpoint</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="pr-key" className="text-xs font-medium">API Key</Label>
          <div className="relative">
            <KeyRound className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
            <Input
              id="pr-key"
              type={showKey ? 'text' : 'password'}
              value={form.apiKey}
              onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
              placeholder={form.type === 'local' ? 'Not required for local' : 'sk-…'}
              className="h-9 text-sm pl-8 pr-9 font-mono"
            />
            <button
              type="button"
              onClick={() => setShowKey((s) => !s)}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
              aria-label={showKey ? 'Hide API key' : 'Show API key'}
            >
              {showKey ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="pr-endpoint" className="text-xs font-medium">
            Endpoint URL <span className="text-muted-foreground/60">(optional)</span>
          </Label>
          <Input
            id="pr-endpoint"
            value={form.endpoint}
            onChange={(e) => setForm({ ...form, endpoint: e.target.value })}
            placeholder="https://api.example.com/v1"
            className="h-9 text-sm font-mono"
          />
        </div>

        <DialogFooter className="px-6 pb-6 pt-2 gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="h-9"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            size="sm"
            className="h-9 gap-1.5 glow-primary"
            onClick={handleSave}
            disabled={saving}
          >
            {saving ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : isEditing ? (
              <Save className="size-3.5" />
            ) : (
              <Plus className="size-3.5" />
            )}
            {saving ? 'Saving…' : isEditing ? 'Save Changes' : 'Add Provider'}
          </Button>
        </DialogFooter>
      </ModalBody>
    </PremiumDialog>
  )
}

// ===========================================================================
// C. Add Channel Modal
// ===========================================================================
interface ChannelFormState {
  name: string
  type: 'telegram' | 'discord' | 'slack' | 'whatsapp' | 'sms'
  details: string
}

function ChannelModal({
  open,
  onOpenChange,
  editing,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  editing: any
}) {
  const createChannelMutation = useCreateChannel()
  const updateChannelMutation = useUpdateChannel()
  const isEditing = !!editing?.id
  const [form, setForm] = useState<ChannelFormState>(() => ({
    name: editing?.name ?? '',
    type: (editing?.type as ChannelFormState['type']) ?? 'telegram',
    details: editing?.details ?? '',
  }))
  const [errors, setErrors] = useState<{ name?: string; details?: string }>({})
  const [saving, setSaving] = useState(false)

  const validate = () => {
    const next: typeof errors = {}
    if (!form.name.trim()) next.name = 'Channel name is required'
    if (!form.details.trim()) next.details = 'Webhook URL or bot token is required'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSave = () => {
    if (!validate()) return
    setSaving(true)
    if (isEditing && editing?.id) {
      updateChannelMutation.mutate(
        {
          id: editing.id,
          data: {
            name: form.name.trim(),
            type: form.type,
            status: 'connected',
            isPrimary: editing.isPrimary ?? false,
            details: form.details.trim(),
            messages24h: editing.messages24h ?? 0,
          },
        },
        {
          onSettled: () => setSaving(false),
          onSuccess: () => {
            onOpenChange(false)
            toast.success('Channel updated successfully', {
              description: `"${form.name.trim()}" is now connected.`,
            })
          },
        },
      )
    } else {
      createChannelMutation.mutate(
        {
          name: form.name.trim(),
          type: form.type,
          status: 'connected',
          isPrimary: editing?.isPrimary ?? false,
          details: form.details.trim(),
          messages24h: editing?.messages24h ?? 0,
        },
        {
          onSettled: () => setSaving(false),
          onSuccess: () => {
            onOpenChange(false)
            toast.success('Channel added successfully', {
              description: `"${form.name.trim()}" is now connected.`,
            })
          },
        },
      )
    }
  }

  return (
    <PremiumDialog open={open} onOpenChange={onOpenChange}>
      <ModalBody
        icon={Send}
        iconColor="text-state-ok"
        iconBg="bg-state-ok/10 border-state-ok/20"
        title={isEditing ? 'Edit Channel' : 'Add Channel'}
        description={
          isEditing
            ? 'Update channel configuration.'
            : 'Connect a new messaging platform to Row-Bot.'
        }
      >
        <div className="space-y-2">
          <Label htmlFor="ch-name" className="text-xs font-medium">
            Name <span className="text-state-error">*</span>
          </Label>
          <Input
            id="ch-name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="e.g. Support Telegram"
            className="h-9 text-sm"
            autoFocus
          />
          <FieldError message={errors.name} />
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-medium">Type</Label>
          <Select
            value={form.type}
            onValueChange={(v) => setForm({ ...form, type: v as ChannelFormState['type'] })}
          >
            <SelectTrigger className="w-full h-9 text-sm">
              <SelectValue placeholder="Select channel type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="telegram" className="text-xs">Telegram</SelectItem>
              <SelectItem value="discord" className="text-xs">Discord</SelectItem>
              <SelectItem value="slack" className="text-xs">Slack</SelectItem>
              <SelectItem value="whatsapp" className="text-xs">WhatsApp</SelectItem>
              <SelectItem value="sms" className="text-xs">SMS</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="ch-details" className="text-xs font-medium">
            Details <span className="text-state-error">*</span>
          </Label>
          <Input
            id="ch-details"
            value={form.details}
            onChange={(e) => setForm({ ...form, details: e.target.value })}
            placeholder="Webhook URL or bot token"
            className="h-9 text-sm font-mono"
          />
          <FieldError message={errors.details} />
        </div>

        <DialogFooter className="px-6 pb-6 pt-2 gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="h-9"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            size="sm"
            className="h-9 gap-1.5 glow-primary"
            onClick={handleSave}
            disabled={saving}
          >
            {saving ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : isEditing ? (
              <Save className="size-3.5" />
            ) : (
              <Plus className="size-3.5" />
            )}
            {saving ? 'Saving…' : isEditing ? 'Save Changes' : 'Add Channel'}
          </Button>
        </DialogFooter>
      </ModalBody>
    </PremiumDialog>
  )
}

// ===========================================================================
// D. Add Knowledge Entity Modal
// ===========================================================================
interface EntityFormState {
  name: string
  type: 'document' | 'entity'
  content: string
}

function EntityModal({
  open,
  onOpenChange,
  editing,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  editing: any
}) {
  const createEntityMutation = useCreateEntity()
  const updateEntityMutation = useUpdateEntity()
  const isEditing = !!editing?.id
  const [form, setForm] = useState<EntityFormState>(() => ({
    name: editing?.name ?? '',
    type: (editing?.type as EntityFormState['type']) ?? 'document',
    content: editing?.content ?? '',
  }))
  const [errors, setErrors] = useState<{ name?: string }>({})
  const [saving, setSaving] = useState(false)

  const validate = () => {
    const next: typeof errors = {}
    if (!form.name.trim()) next.name = 'Entity name is required'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSave = () => {
    if (!validate()) return
    setSaving(true)
    if (isEditing && editing?.id) {
      updateEntityMutation.mutate(
        {
          id: editing.id,
          data: {
            name: form.name.trim(),
            type: form.type,
            content: form.content.trim() || undefined,
            connections: editing.connections ?? 0,
            status: 'pending',
          },
        },
        {
          onSettled: () => setSaving(false),
          onSuccess: () => {
            onOpenChange(false)
            toast.success('Entity updated successfully', {
              description: `"${form.name.trim()}" is queued for indexing.`,
            })
          },
        },
      )
    } else {
      createEntityMutation.mutate(
        {
          name: form.name.trim(),
          type: form.type,
          content: form.content.trim() || undefined,
          connections: editing?.connections ?? 0,
          status: 'pending',
        },
        {
          onSettled: () => setSaving(false),
          onSuccess: () => {
            onOpenChange(false)
            toast.success('Entity added successfully', {
              description: `"${form.name.trim()}" is queued for indexing.`,
            })
          },
        },
      )
    }
  }

  return (
    <PremiumDialog open={open} onOpenChange={onOpenChange}>
      <ModalBody
        icon={Database}
        iconColor="text-primary"
        iconBg="bg-primary/10 border-primary/20"
        title={isEditing ? 'Edit Entity' : 'Add Knowledge Entity'}
        description={
          isEditing
            ? 'Update the knowledge entity.'
            : 'Add a new document or entity to the knowledge base.'
        }
      >
        <div className="space-y-2">
          <Label htmlFor="en-name" className="text-xs font-medium">
            Name <span className="text-state-error">*</span>
          </Label>
          <Input
            id="en-name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="e.g. Product FAQ"
            className="h-9 text-sm"
            autoFocus
          />
          <FieldError message={errors.name} />
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-medium">Type</Label>
          <Select
            value={form.type}
            onValueChange={(v) => setForm({ ...form, type: v as EntityFormState['type'] })}
          >
            <SelectTrigger className="w-full h-9 text-sm">
              <SelectValue placeholder="Select entity type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="document" className="text-xs">Document (file)</SelectItem>
              <SelectItem value="entity" className="text-xs">Entity (record)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="en-content" className="text-xs font-medium">
            Content <span className="text-muted-foreground/60">(optional)</span>
          </Label>
          <Textarea
            id="en-content"
            value={form.content}
            onChange={(e) => setForm({ ...form, content: e.target.value })}
            placeholder="Paste raw content or notes…"
            className="min-h-[96px] text-sm resize-none"
          />
        </div>

        <DialogFooter className="px-6 pb-6 pt-2 gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="h-9"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            size="sm"
            className="h-9 gap-1.5 glow-primary"
            onClick={handleSave}
            disabled={saving}
          >
            {saving ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : isEditing ? (
              <Save className="size-3.5" />
            ) : (
              <Plus className="size-3.5" />
            )}
            {saving ? 'Saving…' : isEditing ? 'Save Changes' : 'Add Entity'}
          </Button>
        </DialogFooter>
      </ModalBody>
    </PremiumDialog>
  )
}

// ===========================================================================
// E. Confirm Delete Dialog
// ===========================================================================
function DeleteDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
}) {
  const { deleteTarget, closeModal } = useAdminStore()
  // `deleting` resets to false automatically every time this dialog is
  // remounted by the parent CrudModals (keyed by modalType + editing id).
  const [deleting, setDeleting] = useState(false)

  const handleConfirm = () => {
    if (!deleteTarget) return
    setDeleting(true)
    setTimeout(() => {
      deleteTarget.onConfirm()
      setDeleting(false)
      const t = deleteTarget.type
      const n = deleteTarget.name
      closeModal()
      toast.success(`${t} deleted`, {
        description: `"${n}" has been removed.`,
      })
    }, 400)
  }

  return (
    <PremiumDialog open={open} onOpenChange={onOpenChange} maxWidth="sm:max-w-sm">
      <div className="p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl border bg-state-error/10 border-state-error/20 shrink-0">
            <AlertTriangle className="size-5 text-state-error" />
          </div>
          <div className="space-y-1">
            <DialogTitle className="text-base font-semibold tracking-tight">
              Delete {deleteTarget?.type ?? 'item'}?
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              You are about to delete{' '}
              <span className="font-semibold text-foreground">"{deleteTarget?.name ?? ''}"</span>.{' '}
              This action cannot be undone.
            </DialogDescription>
          </div>
        </div>
        <DialogFooter className="gap-2 pt-2">
          <Button
            variant="ghost"
            size="sm"
            className="h-9"
            onClick={() => onOpenChange(false)}
            disabled={deleting}
          >
            Cancel
          </Button>
          <Button
            size="sm"
            variant="destructive"
            className="h-9 gap-1.5"
            onClick={handleConfirm}
            disabled={deleting}
          >
            {deleting ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Trash2 className="size-3.5" />
            )}
            {deleting ? 'Deleting…' : 'Delete'}
          </Button>
        </DialogFooter>
      </div>
    </PremiumDialog>
  )
}

// ===========================================================================
// Root: CrudModals — renders the active modal based on store state
// ===========================================================================
export function CrudModals() {
  const { modalType, editingItem, closeModal } = useAdminStore()

  const isOpen = modalType !== null
  const close = () => closeModal()

  // Build a stable key so each modal remounts fresh whenever the target
  // editing item changes — this lets us initialize form state directly from
  // props in useState (no useEffect) and satisfies the
  // react-hooks/set-state-in-effect rule.
  const editingKey = editingItem?.id ?? 'new'

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key={`${modalType}-${editingKey}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          {modalType === 'workflow' && (
            <WorkflowModal open={isOpen} onOpenChange={close} editing={editingItem} />
          )}
          {modalType === 'provider' && (
            <ProviderModal open={isOpen} onOpenChange={close} editing={editingItem} />
          )}
          {modalType === 'channel' && (
            <ChannelModal open={isOpen} onOpenChange={close} editing={editingItem} />
          )}
          {modalType === 'entity' && (
            <EntityModal open={isOpen} onOpenChange={close} editing={editingItem} />
          )}
          {modalType === 'delete' && (
            <DeleteDialog open={isOpen} onOpenChange={close} />
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
