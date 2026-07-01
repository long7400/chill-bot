import { NextRequest, NextResponse } from 'next/server'
import { mockApi } from '@/lib/api/mock'
import { validateBody } from '@/lib/api/validate'
import { createEntitySchema } from '@/lib/api/schemas'

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined
    const pageSize = searchParams.get('pageSize') ? Number(searchParams.get('pageSize')) : undefined
    const result = await mockApi.getKnowledgeEntities({ page, pageSize })
    return NextResponse.json({ success: true, ...result })
  } catch (error) {
    return NextResponse.json(
      { success: false, error: { code: 'SERVER_ERROR', message: 'Failed to fetch knowledge entities' } },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { data, error } = validateBody(createEntitySchema, body)
    if (error) return error
    const result = await mockApi.createEntity(data)
    return NextResponse.json({ success: true, data: result }, { status: 201 })
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json(
        { success: false, error: { code: 'BAD_REQUEST', message: 'Invalid JSON in request body' } },
        { status: 400 }
      )
    }
    return NextResponse.json(
      { success: false, error: { code: 'SERVER_ERROR', message: 'Failed to create knowledge entity' } },
      { status: 500 }
    )
  }
}
