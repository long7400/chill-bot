import { NextRequest, NextResponse } from 'next/server'
import { mockApi } from '@/lib/api/mock'
import { validateBody } from '@/lib/api/validate'
import { reorderSchema } from '@/lib/api/schemas'
import { z } from 'zod/v4'

const reorderArraySchema = z.array(reorderSchema)

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json()
    const { data, error } = validateBody(reorderArraySchema, body)
    if (error) return error
    const ids = data.map((item) => item.id)
    await mockApi.reorderWorkflows(ids)
    return NextResponse.json({ success: true, data: null })
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json(
        { success: false, error: { code: 'BAD_REQUEST', message: 'Invalid JSON in request body' } },
        { status: 400 }
      )
    }
    return NextResponse.json(
      { success: false, error: { code: 'SERVER_ERROR', message: 'Failed to reorder workflows' } },
      { status: 500 }
    )
  }
}
