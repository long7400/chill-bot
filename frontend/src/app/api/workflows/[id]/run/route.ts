import { NextRequest, NextResponse } from 'next/server'
import { mockApi } from '@/lib/api/mock'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const data = await mockApi.runWorkflow(Number(id))
    return NextResponse.json({ success: true, data })
  } catch (error) {
    return NextResponse.json(
      { success: false, error: { code: 'SERVER_ERROR', message: 'Failed to run workflow' } },
      { status: 500 }
    )
  }
}
