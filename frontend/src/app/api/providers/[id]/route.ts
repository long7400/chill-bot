import { NextRequest, NextResponse } from 'next/server'
import { mockApi } from '@/lib/api/mock'
import { validateBody } from '@/lib/api/validate'
import { updateProviderSchema } from '@/lib/api/schemas'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const data = await mockApi.getProvider(Number(id))
    if (!data) {
      return NextResponse.json(
        { success: false, error: { code: 'NOT_FOUND', message: `Provider with id ${id} not found` } },
        { status: 404 }
      )
    }
    return NextResponse.json({ success: true, data })
  } catch (error) {
    return NextResponse.json(
      { success: false, error: { code: 'SERVER_ERROR', message: 'Failed to fetch provider' } },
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
    const { data, error } = validateBody(updateProviderSchema, body)
    if (error) return error
    const result = await mockApi.updateProvider(Number(id), data)
    return NextResponse.json({ success: true, data: result })
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json(
        { success: false, error: { code: 'BAD_REQUEST', message: 'Invalid JSON in request body' } },
        { status: 400 }
      )
    }
    return NextResponse.json(
      { success: false, error: { code: 'SERVER_ERROR', message: 'Failed to update provider' } },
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
    await mockApi.deleteProvider(Number(id))
    return NextResponse.json({ success: true, data: null })
  } catch (error) {
    return NextResponse.json(
      { success: false, error: { code: 'SERVER_ERROR', message: 'Failed to delete provider' } },
      { status: 500 }
    )
  }
}
