import { NextRequest, NextResponse } from 'next/server'
import { mockApi } from '@/lib/api/mock'

export async function GET(request: NextRequest) {
  try {
    const data = await mockApi.getNotifications()
    return NextResponse.json({ success: true, data })
  } catch (error) {
    return NextResponse.json(
      { success: false, error: { code: 'SERVER_ERROR', message: 'Failed to fetch notifications' } },
      { status: 500 }
    )
  }
}
