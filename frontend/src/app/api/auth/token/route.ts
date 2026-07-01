import { NextRequest, NextResponse } from 'next/server'

// In-memory token store for the mock API
let storedToken: {
  accessToken: string
  expiresAt: number
  type: 'jwt' | 'api-key'
} | null = null

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { accessToken, expiresAt, type } = body as {
      accessToken: string
      expiresAt: number
      type: 'jwt' | 'api-key'
    }

    if (!accessToken || !type) {
      return NextResponse.json(
        { success: false, error: { code: 'VALIDATION_ERROR', message: 'accessToken and type are required' } },
        { status: 422 }
      )
    }

    // Store the token in memory
    storedToken = { accessToken, expiresAt: expiresAt || 0, type }

    return NextResponse.json({
      success: true,
      data: {
        valid: true,
        token: {
          accessToken: storedToken.accessToken,
          expiresAt: storedToken.expiresAt,
          type: storedToken.type,
        },
      },
    })
  } catch (error) {
    return NextResponse.json(
      { success: false, error: { code: 'SERVER_ERROR', message: 'Failed to store token' } },
      { status: 500 }
    )
  }
}

export async function GET(request: NextRequest) {
  try {
    if (!storedToken) {
      return NextResponse.json({
        success: true,
        data: {
          valid: false,
          user: null,
        },
      })
    }

    // Check if token is expired (expiresAt === 0 means never expires)
    const isExpired = storedToken.expiresAt !== 0 && Date.now() >= storedToken.expiresAt

    if (isExpired) {
      return NextResponse.json({
        success: true,
        data: {
          valid: false,
          user: null,
        },
      })
    }

    return NextResponse.json({
      success: true,
      data: {
        valid: true,
        user: {
          email: 'admin@rowbot.local',
          role: 'admin',
        },
      },
    })
  } catch (error) {
    return NextResponse.json(
      { success: false, error: { code: 'SERVER_ERROR', message: 'Failed to validate token' } },
      { status: 500 }
    )
  }
}
