import { privateJson } from '@/lib/private-response'
import { NextRequest } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { Prisma } from "@prisma/client"
import { parseProfilePatch } from "@/lib/api-mutation-input"
import { readBoundedJson } from "@/lib/bounded-json"
import prisma from '@/lib/db-utils'

export async function GET() {
  try {
    const supabase = await createServerSupabaseClient()
    const { data: { user }, error } = await supabase.auth.getUser()

    if (error || !user) {
      return privateJson({ error: 'Unauthorized' }, { status: 401 })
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
      return privateJson({ error: 'Profile not found' }, { status: 404 })
    }

    return privateJson({ profile })
  } catch (error) {
    console.error('[API] Profile fetch error:', error)
    return privateJson(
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
      return privateJson({ error: 'Unauthorized' }, { status: 401 })
    }

    const payload = await readBoundedJson(request.body, 4096)
    if (payload.outcome === "too_large") return privateJson({ code: "request_too_large" }, { status: 413 })
    const input = parseProfilePatch(payload.outcome === "ready" ? payload.body : null)
    if (!input) return privateJson({ error: "Invalid profile changes" }, { status: 400 })

    const updated = await prisma.user.update({
      where: { authUserId: user.id },
      omit: { authUserId: true, marketplaceReservationAllowed: true, privatePlanningGroupAllowed: true, adultEligibilityVerified: true },
      data: input,
    })

    return privateJson({ profile: updated })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      return privateJson({ error: 'Profile not found' }, { status: 404 })
    }
    console.error('[API] Profile update error:', error)
    return privateJson(
      { error: 'Failed to update profile' },
      { status: 500 }
    )
  }
}
