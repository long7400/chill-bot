import { NextRequest, NextResponse } from 'next/server'
import { mockApi } from '@/lib/api/mock'
import { validateBody } from '@/lib/api/validate'
import { updateEntitySchema } from '@/lib/api/schemas'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const result = await mockApi.getKnowledgeEntities()
    const data = result.data.find((e) => e.id === Number(id)) ?? null
    if (!data) {
      return NextResponse.json(
        { success: false, error: { code: 'NOT_FOUND', message: `Knowledge entity with id ${id} not found` } },
        { status: 404 }
      )
    }
    return NextResponse.json({ success: true, data })
  } catch (error) {
    return NextResponse.json(
      { success: false, error: { code: 'SERVER_ERROR', message: 'Failed to fetch knowledge entity' } },
      { status: 500 }
    )
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const body = await request.json()
    const { data, error } = validateBody(updateEntitySchema, body)
    if (error) return error
    const result = await mockApi.updateEntity(Number(id), data)
    return NextResponse.json({ success: true, data: result })
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json(
        { success: false, error: { code: 'BAD_REQUEST', message: 'Invalid JSON in request body' } },
        { status: 400 }
      )
    }
    return NextResponse.json(
      { success: false, error: { code: 'SERVER_ERROR', message: 'Failed to update knowledge entity' } },
      { status: 500 }
    )
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    await mockApi.deleteEntity(Number(id))
    return NextResponse.json({ success: true, data: null })
  } catch (error) {
    return NextResponse.json(
      { success: false, error: { code: 'SERVER_ERROR', message: 'Failed to delete knowledge entity' } },
      { status: 500 }
    )
  }
}
