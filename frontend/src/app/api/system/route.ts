import { NextRequest, NextResponse } from 'next/server'
import { mockApi } from '@/lib/api/mock'
import { validateBody } from '@/lib/api/validate'
import { updateSystemSettingsSchema } from '@/lib/api/schemas'

export async function GET(request: NextRequest) {
  try {
    const data = await mockApi.getSystemSettings()
    return NextResponse.json({ success: true, data })
  } catch (error) {
    return NextResponse.json(
      { success: false, error: { code: 'SERVER_ERROR', message: 'Failed to fetch system settings' } },
      { status: 500 }
    )
  }
}

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json()
    const { data, error } = validateBody(updateSystemSettingsSchema, body)
    if (error) return error
    const result = await mockApi.updateSystemSettings(data)
    return NextResponse.json({ success: true, data: result })
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json(
        { success: false, error: { code: 'BAD_REQUEST', message: 'Invalid JSON in request body' } },
        { status: 400 }
      )
    }
    return NextResponse.json(
      { success: false, error: { code: 'SERVER_ERROR', message: 'Failed to update system settings' } },
      { status: 500 }
    )
  }
}
