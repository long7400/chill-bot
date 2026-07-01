import { NextRequest, NextResponse } from 'next/server'
import { mockApi } from '@/lib/api/mock'

export async function GET(request: NextRequest) {
  try {
    const data = await mockApi.getOverviewMetrics()
    return NextResponse.json({ success: true, data })
  } catch (error) {
    return NextResponse.json(
      { success: false, error: { code: 'SERVER_ERROR', message: 'Failed to fetch overview metrics' } },
      { status: 500 }
    )
  }
}
