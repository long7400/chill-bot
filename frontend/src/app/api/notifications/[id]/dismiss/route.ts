import { NextRequest, NextResponse } from 'next/server'
import { mockApi } from '@/lib/api/mock'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    await mockApi.dismissNotification(Number(id))
    return NextResponse.json({ success: true, data: null })
  } catch (error) {
    return NextResponse.json(
      { success: false, error: { code: 'SERVER_ERROR', message: 'Failed to dismiss notification' } },
      { status: 500 }
    )
  }
}
