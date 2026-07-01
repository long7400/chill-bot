// ---------------------------------------------------------------------------
// Row-Bot Admin Console — Zod Validation Schemas
// Runtime validation for API requests, forms, and imported data.
// Uses zod/v4 — all schemas must be exported.
// ---------------------------------------------------------------------------

import { z } from 'zod/v4'

// ─── Reusable primitives ──────────────────────────────────────────────────

const positiveInt = z.number().int().positive().describe('Số nguyên dương')

const idSchema = z.number().int().positive().describe('ID bản ghi')

const nonEmptyString = z.string().min(1).describe('Chuỗi không rỗng')

// ─── Enum Schemas ──────────────────────────────────────────────────────────

export const providerTypeSchema = z
  .enum(['cloud', 'local', 'custom'])
  .describe('Loại nhà cung cấp: cloud | local | custom')

export const providerStatusSchema = z
  .enum(['configured', 'running', 'not-configured'])
  .describe('Trạng thái nhà cung cấp')

export const modelStatusSchema = z
  .enum(['active', 'available'])
  .describe('Trạng thái mô hình')

export const channelTypeSchema = z
  .enum(['telegram', 'discord', 'slack', 'whatsapp', 'sms'])
  .describe('Loại kênh')

export const channelStatusSchema = z
  .enum(['connected', 'online', 'not-configured', 'offline'])
  .describe('Trạng thái kênh')

export const workflowTriggerSchema = z
  .enum(['scheduled', 'webhook', 'task'])
  .describe('Loại trigger của workflow')

export const workflowStatusSchema = z
  .enum(['success', 'failed', 'pending'])
  .describe('Trạng thái workflow')

export const knowledgeEntityTypeSchema = z
  .enum(['document', 'entity'])
  .describe('Loại thực thể kiến thức')

export const knowledgeEntityStatusSchema = z
  .enum(['indexed', 'pending', 'failed'])
  .describe('Trạng thái thực thể kiến thức')

export const searchToolStatusSchema = z
  .enum(['active', 'inactive'])
  .describe('Trạng thái công cụ tìm kiếm')

export const accountStatusSchema = z
  .enum(['connected', 'expired'])
  .describe('Trạng thái tài khoản')

export const mcpServerStatusSchema = z
  .enum(['active', 'error', 'inactive'])
  .describe('Trạng thái MCP server')

export const documentStatusSchema = z
  .enum(['indexed', 'pending', 'failed'])
  .describe('Trạng thái tài liệu')

export const trendDirectionSchema = z
  .enum(['up', 'down', 'neutral'])
  .describe('Hướng xu hướng')

export const systemOverallStatusSchema = z
  .enum(['healthy', 'degraded', 'critical'])
  .describe('Trạng thái tổng thể hệ thống')

export const performanceMetricStatusSchema = z
  .enum(['good', 'warn', 'critical'])
  .describe('Trạng thái hiệu suất')

export const areaKeySchema = z
  .enum(['overview', 'models', 'channels', 'tools', 'knowledge', 'workflows', 'system'])
  .describe('Khu vực hệ thống')

export const liveEventTypeSchema = z
  .enum(['error', 'warn', 'ok', 'info'])
  .describe('Loại sự kiện realtime')

export const notificationTypeSchema = z
  .enum(['error', 'warn', 'ok', 'info'])
  .describe('Loại thông báo')

export const auditActionSchema = z
  .enum(['create', 'update', 'delete', 'run', 'reorder', 'toggle', 'login', 'export', 'configure'])
  .describe('Hành động kiểm toán')

export const auditEntityTypeSchema = z
  .enum(['workflow', 'provider', 'channel', 'entity', 'plugin', 'skill', 'system', 'user'])
  .describe('Loại thực thể kiểm toán')

export const authTokenTypeSchema = z
  .enum(['api-key', 'jwt'])
  .describe('Loại token xác thực')

export const logLevelSchema = z
  .enum(['debug', 'info', 'warn', 'error'])
  .describe('Mức ghi log')

// ─── Domain Entity Schemas ─────────────────────────────────────────────────

export const providerSchema = z.object({
  id: idSchema,
  name: nonEmptyString.describe('Tên nhà cung cấp'),
  type: providerTypeSchema,
  apiKey: z.string().nullable().describe('Khóa API (có thể null)'),
  endpoint: z.string().optional().describe('Endpoint tùy chỉnh'),
  status: providerStatusSchema,
  models: z.array(z.string()).describe('Danh sách mô hình'),
})

export const createProviderSchema = z.object({
  name: nonEmptyString.describe('Tên nhà cung cấp'),
  type: providerTypeSchema,
  apiKey: z.string().nullable().optional().describe('Khóa API (có thể null)'),
  endpoint: z.string().optional().describe('Endpoint tùy chỉnh'),
  models: z.array(z.string()).optional().describe('Danh sách mô hình'),
})

export const updateProviderSchema = z.object({
  id: idSchema,
  name: nonEmptyString.optional().describe('Tên nhà cung cấp'),
  type: providerTypeSchema.optional(),
  apiKey: z.string().nullable().optional().describe('Khóa API (có thể null)'),
  endpoint: z.string().optional().describe('Endpoint tùy chỉnh'),
  status: providerStatusSchema.optional(),
  models: z.array(z.string()).optional().describe('Danh sách mô hình'),
})

export const modelSchema = z.object({
  id: idSchema,
  name: nonEmptyString.describe('Tên mô hình'),
  provider: nonEmptyString.describe('Nhà cung cấp'),
  context: nonEmptyString.describe('Cửa sổ ngữ cảnh'),
  isDefault: z.boolean().describe('Mặc định hay không'),
  status: modelStatusSchema,
})

export const channelSchema = z.object({
  id: idSchema,
  name: nonEmptyString.describe('Tên kênh'),
  type: channelTypeSchema,
  status: channelStatusSchema,
  isPrimary: z.boolean().describe('Kênh chính hay không'),
  details: z.string().describe('Chi tiết kênh'),
  messages24h: z.number().int().min(0).describe('Số tin nhắn 24h'),
})

export const createChannelSchema = z.object({
  name: nonEmptyString.describe('Tên kênh'),
  type: channelTypeSchema,
  isPrimary: z.boolean().optional().describe('Kênh chính hay không'),
  details: z.string().optional().describe('Chi tiết kênh'),
})

export const updateChannelSchema = z.object({
  id: idSchema,
  name: nonEmptyString.optional().describe('Tên kênh'),
  type: channelTypeSchema.optional(),
  status: channelStatusSchema.optional(),
  isPrimary: z.boolean().optional().describe('Kênh chính hay không'),
  details: z.string().optional().describe('Chi tiết kênh'),
  messages24h: z.number().int().min(0).optional().describe('Số tin nhắn 24h'),
})

export const workflowSchema = z.object({
  id: idSchema,
  name: nonEmptyString.describe('Tên workflow'),
  trigger: workflowTriggerSchema,
  triggerDetail: nonEmptyString.describe('Chi tiết trigger'),
  description: z.string().optional().describe('Mô tả workflow'),
  steps: positiveInt.describe('Số bước'),
  lastRun: z.string().describe('Lần chạy cuối'),
  status: workflowStatusSchema,
})

export const createWorkflowSchema = z.object({
  name: nonEmptyString.describe('Tên workflow'),
  trigger: workflowTriggerSchema,
  triggerDetail: nonEmptyString.describe('Chi tiết trigger'),
  description: z.string().optional().describe('Mô tả workflow'),
  steps: positiveInt.optional().describe('Số bước'),
  status: workflowStatusSchema.optional(),
})

export const updateWorkflowSchema = z.object({
  id: idSchema,
  name: nonEmptyString.optional().describe('Tên workflow'),
  trigger: workflowTriggerSchema.optional(),
  triggerDetail: nonEmptyString.optional().describe('Chi tiết trigger'),
  description: z.string().optional().describe('Mô tả workflow'),
  steps: positiveInt.optional().describe('Số bước'),
  lastRun: z.string().optional().describe('Lần chạy cuối'),
  status: workflowStatusSchema.optional(),
})

export const knowledgeEntitySchema = z.object({
  id: idSchema,
  name: nonEmptyString.describe('Tên thực thể'),
  type: knowledgeEntityTypeSchema,
  content: z.string().optional().describe('Nội dung thực thể'),
  connections: z.number().int().min(0).describe('Số kết nối'),
  status: knowledgeEntityStatusSchema,
})

export const createEntitySchema = z.object({
  name: nonEmptyString.describe('Tên thực thể'),
  type: knowledgeEntityTypeSchema,
  content: z.string().optional().describe('Nội dung thực thể'),
})

export const updateEntitySchema = z.object({
  id: idSchema,
  name: nonEmptyString.optional().describe('Tên thực thể'),
  type: knowledgeEntityTypeSchema.optional(),
  content: z.string().optional().describe('Nội dung thực thể'),
  connections: z.number().int().min(0).optional().describe('Số kết nối'),
  status: knowledgeEntityStatusSchema.optional(),
})

export const searchToolSchema = z.object({
  id: idSchema,
  name: nonEmptyString.describe('Tên công cụ tìm kiếm'),
  engine: nonEmptyString.describe('Công cụ tìm kiếm'),
  status: searchToolStatusSchema,
  queries24h: z.number().int().min(0).describe('Số truy vấn 24h'),
})

export const skillSchema = z.object({
  id: idSchema,
  name: nonEmptyString.describe('Tên kỹ năng'),
  description: nonEmptyString.describe('Mô tả kỹ năng'),
  category: nonEmptyString.describe('Danh mục'),
  enabled: z.boolean().describe('Bật hay không'),
})

export const accountSchema = z.object({
  id: idSchema,
  service: nonEmptyString.describe('Dịch vụ'),
  handle: nonEmptyString.describe('Tài khoản'),
  status: accountStatusSchema,
})

export const mcpServerSchema = z.object({
  id: idSchema,
  name: nonEmptyString.describe('Tên MCP server'),
  url: z.string().url().describe('Địa chỉ URL'),
  status: mcpServerStatusSchema,
  tools: z.number().int().min(0).describe('Số công cụ'),
  lastSeen: z.string().describe('Lần thấy cuối'),
})

export const pluginSchema = z.object({
  id: idSchema,
  name: nonEmptyString.describe('Tên plugin'),
  version: nonEmptyString.describe('Phiên bản'),
  author: nonEmptyString.describe('Tác giả'),
  installed: z.boolean().describe('Đã cài đặt hay chưa'),
})

export const documentSchema = z.object({
  id: idSchema,
  name: nonEmptyString.describe('Tên tài liệu'),
  chunks: z.number().int().min(0).describe('Số đoạn đã chia'),
  status: documentStatusSchema,
  size: z.string().describe('Kích thước'),
  date: z.string().describe('Ngày'),
})

export const utilityToolSchema = z.object({
  id: idSchema,
  name: nonEmptyString.describe('Tên công cụ'),
  description: nonEmptyString.describe('Mô tả công cụ'),
  lastRun: z.string().describe('Lần chạy cuối'),
})

// ─── System Schemas ────────────────────────────────────────────────────────

export const coreToolsSchema = z.object({
  webSearch: z.boolean().describe('Bật tìm kiếm web'),
  codeExecution: z.boolean().describe('Bật thực thi mã'),
  fileAccess: z.boolean().describe('Bật truy cập tệp'),
  shellAccess: z.boolean().describe('Bật truy cập shell'),
  browserAutomation: z.boolean().describe('Bật tự động hóa trình duyệt'),
})

export const systemSettingsSchema = z.object({
  coreTools: coreToolsSchema.describe('Công cụ chính'),
  workspace: nonEmptyString.describe('Đường dẫn workspace'),
  shellBlocklist: z.array(z.string()).describe('Danh sách lệnh bị chặn'),
  tunnel: z.string().describe('Trạng thái tunnel'),
  tunnelUrl: z.string().describe('Địa chỉ URL tunnel'),
  logLevel: logLevelSchema,
})

export const preferencesSchema = z.object({
  botName: nonEmptyString.describe('Tên bot'),
  botIdentity: nonEmptyString.describe('Định danh bot'),
  selfImprovement: z.boolean().describe('Bật tự cải thiện'),
  learningRate: nonEmptyString.describe('Tốc độ học'),
  feedbackCollection: z.boolean().describe('Bật thu thập phản hồi'),
})

export const memoryStatsSchema = z.object({
  totalEntities: z.number().int().min(0).describe('Tổng số thực thể'),
  totalConnections: z.number().int().min(0).describe('Tổng số kết nối'),
  documentsIndexed: z.number().int().min(0).describe('Số tài liệu đã đánh chỉ mục'),
  documentsFailed: z.number().int().min(0).describe('Số tài liệu thất bại'),
  embeddingProvider: nonEmptyString.describe('Nhà cung cấp embedding'),
  embeddingModel: nonEmptyString.describe('Mô hình embedding'),
  vectorDimensions: positiveInt.describe('Số chiều vector'),
})

// ─── Live / Real-time Schemas ──────────────────────────────────────────────

export const liveMetricsSchema = z.object({
  messages: z.number().int().min(0).describe('Số tin nhắn'),
  queries: z.number().int().min(0).describe('Số truy vấn'),
  activeWorkflows: z.number().int().min(0).describe('Số workflow đang chạy'),
  pulse: z.number().min(0).max(100).describe('Mức hoạt động (0-100)'),
})

export const liveEventSchema = z.object({
  id: idSchema,
  time: nonEmptyString.describe('Thời gian xảy ra'),
  type: liveEventTypeSchema,
  message: nonEmptyString.describe('Nội dung sự kiện'),
  area: areaKeySchema,
  live: z.boolean().optional().describe('Sự kiện trực tiếp hay không'),
})

export const notificationSchema = z.object({
  id: idSchema,
  type: notificationTypeSchema,
  title: nonEmptyString.describe('Tiêu đề thông báo'),
  message: nonEmptyString.describe('Nội dung thông báo'),
  time: nonEmptyString.describe('Thời gian'),
  area: areaKeySchema,
  read: z.boolean().describe('Đã đọc hay chưa'),
})

// ─── Overview Schemas ──────────────────────────────────────────────────────

export const kpiCardSchema = z.object({
  title: nonEmptyString.describe('Tiêu đề KPI'),
  value: nonEmptyString.describe('Giá trị KPI'),
  change: z.string().describe('Thay đổi so với trước'),
  trend: trendDirectionSchema,
  description: nonEmptyString.describe('Mô tả KPI'),
})

export const systemHealthAreaSchema = z.object({
  key: nonEmptyString.describe('Khóa khu vực'),
  label: nonEmptyString.describe('Nhãn hiển thị'),
  ready: z.number().int().min(0).describe('Số sẵn sàng'),
  total: z.number().int().min(0).describe('Tổng số'),
  status: nonEmptyString.describe('Trạng thái khu vực'),
})

export const systemHealthSchema = z.object({
  overall: systemOverallStatusSchema,
  areas: z.array(systemHealthAreaSchema).describe('Danh sách khu vực hệ thống'),
})

export const performanceMetricSchema = z.object({
  label: nonEmptyString.describe('Nhãn chỉ số'),
  value: nonEmptyString.describe('Giá trị chỉ số'),
  trend: z.number().describe('Xu hướng thay đổi'),
  unit: nonEmptyString.describe('Đơn vị đo'),
  status: performanceMetricStatusSchema,
})

export const activityChartPointSchema = z.object({
  time: nonEmptyString.describe('Thời điểm'),
  messages: z.number().int().min(0).describe('Số tin nhắn'),
  queries: z.number().int().min(0).describe('Số truy vấn'),
  workflows: z.number().int().min(0).describe('Số workflow'),
})

export const channelUsagePointSchema = z.object({
  name: nonEmptyString.describe('Tên kênh'),
  value: z.number().min(0).describe('Giá trị sử dụng'),
  color: z.string().describe('Màu sắc biểu đồ'),
})

export const modelUsagePointSchema = z.object({
  name: nonEmptyString.describe('Tên mô hình'),
  value: z.number().min(0).describe('Giá trị sử dụng'),
  color: z.string().describe('Màu sắc biểu đồ'),
})

// ─── Audit Schema ──────────────────────────────────────────────────────────

export const auditEntrySchema = z.object({
  id: idSchema,
  timestamp: z.number().int().positive().describe('Dấu thời gian (Date.now())'),
  action: auditActionSchema,
  entityType: auditEntityTypeSchema,
  entityName: nonEmptyString.describe('Tên thực thể'),
  description: nonEmptyString.describe('Mô tả hành động'),
  user: nonEmptyString.describe('Người thực hiện'),
})

// ─── Starred / Onboarding ──────────────────────────────────────────────────

export const starredItemSchema = z.object({
  key: nonEmptyString.describe('Khóa mục yêu thích'),
  label: nonEmptyString.describe('Nhãn hiển thị'),
  area: areaKeySchema,
  icon: nonEmptyString.describe('Tên icon lucide-react'),
})

export const onboardingStepSchema = z.object({
  id: idSchema,
  label: nonEmptyString.describe('Nhãn bước'),
  done: z.boolean().describe('Hoàn thành hay chưa'),
})

// ─── API Response Schemas ──────────────────────────────────────────────────

export const apiErrorSchema = z.object({
  code: nonEmptyString.describe('Mã lỗi'),
  message: nonEmptyString.describe('Thông điệp lỗi'),
  details: z.unknown().optional().describe('Chi tiết bổ sung'),
})

export const apiMetaSchema = z.object({
  page: z.number().int().positive().optional().describe('Trang hiện tại'),
  pageSize: z.number().int().positive().optional().describe('Số mục mỗi trang'),
  total: z.number().int().min(0).optional().describe('Tổng số mục'),
})

export function apiResponseSchema<T extends z.ZodType>(dataSchema: T) {
  return z.object({
    success: z.boolean().describe('Yêu cầu thành công hay không'),
    data: dataSchema.optional().describe('Dữ liệu trả về'),
    error: apiErrorSchema.optional().describe('Thông tin lỗi'),
    meta: apiMetaSchema.optional().describe('Thông tin phân trang'),
  })
}

export function paginatedResponseSchema<T extends z.ZodType>(itemSchema: T) {
  return z.object({
    success: z.boolean().describe('Yêu cầu thành công hay không'),
    data: z.array(itemSchema).describe('Danh sách dữ liệu'),
    error: apiErrorSchema.optional().describe('Thông tin lỗi'),
    meta: z.object({
      page: z.number().int().positive().describe('Trang hiện tại'),
      pageSize: z.number().int().positive().describe('Số mục mỗi trang'),
      total: z.number().int().min(0).describe('Tổng số mục'),
    }),
  })
}

// ─── Auth Schemas ──────────────────────────────────────────────────────────

export const authTokenSchema = z.object({
  accessToken: nonEmptyString.describe('Token truy cập'),
  refreshToken: z.string().optional().describe('Token làm mới'),
  expiresAt: z.number().int().positive().describe('Thời gian hết hạn (epoch)'),
  type: authTokenTypeSchema,
})

export const validateTokenSchema = z.object({
  valid: z.boolean().describe('Token hợp lệ hay không'),
  user: z
    .object({
      email: z.string().email().describe('Email người dùng'),
      role: nonEmptyString.describe('Vai trò người dùng'),
    })
    .optional()
    .describe('Thông tin người dùng nếu token hợp lệ'),
})

export const loginRequestSchema = z.object({
  email: z.string().email({ message: 'Email không hợp lệ' }).describe('Email đăng nhập'),
  password: z.string().min(6, { message: 'Mật khẩu phải có ít nhất 6 ký tự' }).describe('Mật khẩu'),
})

export const loginResponseSchema = z.object({
  token: authTokenSchema.describe('Token xác thực'),
})

// ─── Update System / Preferences Schemas ───────────────────────────────────

export const updateSystemSettingsSchema = z.object({
  coreTools: coreToolsSchema.partial().optional().describe('Cập nhật công cụ chính'),
  workspace: z.string().optional().describe('Đường dẫn workspace'),
  shellBlocklist: z.array(z.string()).optional().describe('Danh sách lệnh bị chặn'),
  tunnel: z.string().optional().describe('Trạng thái tunnel'),
  tunnelUrl: z.string().optional().describe('Địa chỉ URL tunnel'),
  logLevel: logLevelSchema.optional(),
})

export const updatePreferencesSchema = z.object({
  botName: nonEmptyString.optional().describe('Tên bot'),
  botIdentity: z.string().optional().describe('Định danh bot'),
  selfImprovement: z.boolean().optional().describe('Bật tự cải thiện'),
  learningRate: z.string().optional().describe('Tốc độ học'),
  feedbackCollection: z.boolean().optional().describe('Bật thu thập phản hồi'),
})

// ─── Additional Create/Update Schemas ──────────────────────────────────────

export const createModelSchema = z.object({
  name: nonEmptyString.describe('Tên mô hình'),
  provider: nonEmptyString.describe('Nhà cung cấp'),
  context: nonEmptyString.describe('Cửa sổ ngữ cảnh'),
  isDefault: z.boolean().optional().describe('Mặc định hay không'),
  status: modelStatusSchema.optional(),
})

export const updateModelSchema = z.object({
  id: idSchema,
  name: nonEmptyString.optional().describe('Tên mô hình'),
  provider: nonEmptyString.optional().describe('Nhà cung cấp'),
  context: z.string().optional().describe('Cửa sổ ngữ cảnh'),
  isDefault: z.boolean().optional().describe('Mặc định hay không'),
  status: modelStatusSchema.optional(),
})

export const createSearchToolSchema = z.object({
  name: nonEmptyString.describe('Tên công cụ tìm kiếm'),
  engine: nonEmptyString.describe('Công cụ tìm kiếm'),
  status: searchToolStatusSchema.optional(),
})

export const updateSearchToolSchema = z.object({
  id: idSchema,
  name: nonEmptyString.optional().describe('Tên công cụ tìm kiếm'),
  engine: z.string().optional().describe('Công cụ tìm kiếm'),
  status: searchToolStatusSchema.optional(),
  queries24h: z.number().int().min(0).optional().describe('Số truy vấn 24h'),
})

export const createSkillSchema = z.object({
  name: nonEmptyString.describe('Tên kỹ năng'),
  description: nonEmptyString.describe('Mô tả kỹ năng'),
  category: nonEmptyString.describe('Danh mục'),
  enabled: z.boolean().optional().describe('Bật hay không'),
})

export const updateSkillSchema = z.object({
  id: idSchema,
  name: nonEmptyString.optional().describe('Tên kỹ năng'),
  description: z.string().optional().describe('Mô tả kỹ năng'),
  category: z.string().optional().describe('Danh mục'),
  enabled: z.boolean().optional().describe('Bật hay không'),
})

export const createAccountSchema = z.object({
  service: nonEmptyString.describe('Dịch vụ'),
  handle: nonEmptyString.describe('Tài khoản'),
})

export const updateAccountSchema = z.object({
  id: idSchema,
  service: z.string().optional().describe('Dịch vụ'),
  handle: z.string().optional().describe('Tài khoản'),
  status: accountStatusSchema.optional(),
})

export const createMcpServerSchema = z.object({
  name: nonEmptyString.describe('Tên MCP server'),
  url: z.string().url({ message: 'URL không hợp lệ' }).describe('Địa chỉ URL'),
})

export const updateMcpServerSchema = z.object({
  id: idSchema,
  name: nonEmptyString.optional().describe('Tên MCP server'),
  url: z.string().url().optional().describe('Địa chỉ URL'),
  status: mcpServerStatusSchema.optional(),
  tools: z.number().int().min(0).optional().describe('Số công cụ'),
  lastSeen: z.string().optional().describe('Lần thấy cuối'),
})

export const createPluginSchema = z.object({
  name: nonEmptyString.describe('Tên plugin'),
  version: nonEmptyString.describe('Phiên bản'),
  author: nonEmptyString.describe('Tác giả'),
})

export const updatePluginSchema = z.object({
  id: idSchema,
  name: nonEmptyString.optional().describe('Tên plugin'),
  version: z.string().optional().describe('Phiên bản'),
  author: z.string().optional().describe('Tác giả'),
  installed: z.boolean().optional().describe('Đã cài đặt hay chưa'),
})

export const createDocumentSchema = z.object({
  name: nonEmptyString.describe('Tên tài liệu'),
})

export const updateDocumentSchema = z.object({
  id: idSchema,
  name: nonEmptyString.optional().describe('Tên tài liệu'),
  chunks: z.number().int().min(0).optional().describe('Số đoạn đã chia'),
  status: documentStatusSchema.optional(),
  size: z.string().optional().describe('Kích thước'),
  date: z.string().optional().describe('Ngày'),
})

export const createUtilityToolSchema = z.object({
  name: nonEmptyString.describe('Tên công cụ'),
  description: nonEmptyString.describe('Mô tả công cụ'),
})

export const updateUtilityToolSchema = z.object({
  id: idSchema,
  name: nonEmptyString.optional().describe('Tên công cụ'),
  description: z.string().optional().describe('Mô tả công cụ'),
  lastRun: z.string().optional().describe('Lần chạy cuối'),
})

// ─── Reorder / Bulk Schemas ────────────────────────────────────────────────

export const reorderSchema = z.object({
  id: idSchema,
  newIndex: z.number().int().min(0).describe('Vị trí mới'),
})

export const bulkToggleSchema = z.object({
  ids: z.array(idSchema).min(1, { message: 'Phải chọn ít nhất 1 mục' }).describe('Danh sách ID'),
  enabled: z.boolean().describe('Bật hay tắt'),
})

// ─── Import / Export Schemas ───────────────────────────────────────────────

export const exportOptionsSchema = z.object({
  entities: z.array(auditEntityTypeSchema).optional().describe('Các loại thực thể cần xuất'),
  format: z.enum(['json', 'csv']).optional().describe('Định dạng xuất'),
  dateFrom: z.number().int().optional().describe('Từ thời điểm (epoch)'),
  dateTo: z.number().int().optional().describe('Đến thời điểm (epoch)'),
})

export const importPayloadSchema = z.object({
  data: z.record(z.string(), z.unknown()).describe('Dữ liệu nhập vào'),
  overwrite: z.boolean().optional().describe('Ghi đè dữ liệu hiện có'),
})
