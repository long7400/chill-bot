import { NextRequest, NextResponse } from 'next/server'
import { mockApi } from '@/lib/api/mock'

export async function GET(request: NextRequest) {
  try {
    const [searchTools, skills, accounts, mcpServers, plugins] = await Promise.all([
      mockApi.getSearchTools(),
      mockApi.getSkills(),
      mockApi.getAccounts(),
      mockApi.getMcpServers(),
      mockApi.getPlugins(),
    ])

    const data = {
      searchTools,
      skills,
      accounts,
      mcpServers,
      plugins,
    }

    return NextResponse.json({ success: true, data })
  } catch (error) {
    return NextResponse.json(
      { success: false, error: { code: 'SERVER_ERROR', message: 'Failed to fetch tools data' } },
      { status: 500 }
    )
  }
}
