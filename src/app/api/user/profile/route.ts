import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { Prisma } from "@prisma/client"
import { parseProfilePatch } from "@/lib/api-mutation-input"
import prisma from '@/lib/db-utils'

export async function GET() {
  try {
    const supabase = await createServerSupabaseClient()
    const { data: { user }, error } = await supabase.auth.getUser()

    if (error || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const profile = await prisma.user.findUnique({
      where: { authUserId: user.id },
      omit: { authUserId: true, marketplaceReservationAllowed: true, privatePlanningGroupAllowed: true, adultEligibilityVerified: true },
      include: {
        weekends: {
          orderBy: { startDate: 'desc' },
          take: 5,
        },
        engagement: {
          orderBy: { date: 'desc' },
          take: 1,
        },
      },
    })

    if (!profile) {
      return NextResponse.json({ error: 'Profile not found' }, { status: 404 })
    }

    return NextResponse.json({ profile })
  } catch (error) {
    console.error('[API] Profile fetch error:', error)
    return NextResponse.json(
      { error: 'Failed to fetch profile' },
      { status: 500 }
    )
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient()
    const { data: { user }, error } = await supabase.auth.getUser()

    if (error || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const input = parseProfilePatch(await request.json().catch(() => null))
    if (!input) return NextResponse.json({ error: "Invalid profile changes" }, { status: 400 })

    const updated = await prisma.user.update({
      where: { authUserId: user.id },
      omit: { authUserId: true, marketplaceReservationAllowed: true, privatePlanningGroupAllowed: true, adultEligibilityVerified: true },
      data: input,
    })

    return NextResponse.json({ profile: updated })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      return NextResponse.json({ error: 'Profile not found' }, { status: 404 })
    }
    console.error('[API] Profile update error:', error)
    return NextResponse.json(
      { error: 'Failed to update profile' },
      { status: 500 }
    )
  }
}
