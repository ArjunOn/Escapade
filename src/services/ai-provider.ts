import type { AIProvider, AIGenerateRequest, AIGenerateResponse, WeekendContext } from '@/lib/types/ai'
import { readBoundedJson } from '../lib/bounded-json.ts'

async function generateWithOllama(request: AIGenerateRequest): Promise<AIGenerateResponse> {
  if (process.env.ESCAPADE_LOCAL_AI_ENABLED !== 'true') throw new Error('Local planner provider is disabled')
  const baseUrl = new URL(process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434')
  if (baseUrl.protocol !== 'http:' || baseUrl.hostname !== '127.0.0.1' ||
      baseUrl.username || baseUrl.password || baseUrl.pathname !== '/' || baseUrl.search || baseUrl.hash) {
    throw new Error('Local planner provider must use an HTTP loopback origin')
  }
  const response = await fetch(new URL('/api/chat', baseUrl), {
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'llama3.1:latest',
      messages: request.messages,
      stream: false,
      options: { temperature: request.temperature || 0.7, num_predict: request.maxTokens || 1000 },
    }),
  })
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined)
    throw new Error('Local planner model request failed')
  }
  const payload = await readBoundedJson(response.body, 128 * 1024)
  if (payload.outcome !== 'ready') throw new Error('Invalid local planner response body')
  const content = payload.body?.message?.content
  if (typeof content !== 'string' || !content.trim() || content.length > 8000) throw new Error('Invalid local planner response')
  return { content, provider: 'ollama' }
}

// ── Contextual mock provider ──────────────────────────────────────────────────
export function parseMockUsdCents(amount: string): bigint | null {
  const match = /^\$(-?)(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(amount.trim());
  if (!match) return null;
  const cents = BigInt(match[2]) * BigInt(100) + BigInt((match[3] ?? "").padEnd(2, "0") || "0");
  return match[1] === "-" ? BigInt(0) - cents : cents;
}

function formatMockUsdCents(amount: bigint): string {
  const sign = amount < BigInt(0) ? "-" : "";
  const absolute = amount < BigInt(0) ? BigInt(0) - amount : amount;
  return `${sign}$${absolute / BigInt(100)}.${String(absolute % BigInt(100)).padStart(2, "0")}`;
}

async function generateWithMock(request: AIGenerateRequest): Promise<AIGenerateResponse> {
  await new Promise(resolve => setTimeout(resolve, 900))

  const systemMsg = request.messages.find(m => m.role === 'system')?.content || ''
  const userMsg   = request.messages.filter(m => m.role === 'user').at(-1)?.content || ''

  const intentMatch  = systemMsg.match(/Detected query intent: (\w+)/)
  const intent       = intentMatch?.[1] || 'general_chat'
  const budgetMatch  = systemMsg.match(/Remaining: (\$-?\d+(?:\.\d{1,2})?)/)
  const budgetLeftCents = budgetMatch ? parseMockUsdCents(budgetMatch[1]) : BigInt(5000)
  const safeBudgetLeftCents = budgetLeftCents ?? BigInt(0)
  const budgetLeft   = formatMockUsdCents(safeBudgetLeftCents)
  const weeklyMatch  = systemMsg.match(/Weekly budget: (\$-?\d+(?:\.\d{1,2})?)/)
  const weeklyBudgetCents = weeklyMatch ? parseMockUsdCents(weeklyMatch[1]) : BigInt(10000)
  const weeklyBudget = formatMockUsdCents(weeklyBudgetCents ?? BigInt(0))

  type ParsedEvent = { title: string; cost: string; location: string; date: string; isFree: boolean }
  const eventsSection = systemMsg.split('Catalog listings')[1] || ''
  const eventLines    = eventsSection.split('\n').filter((l: string) => l.startsWith('- **'))
  const events: ParsedEvent[] = eventLines.slice(0, 6).map((line: string) => {
    const parts = line.replace(/^- \*\*/, '').split(/\*\*\s*\|\s*|\s*\|\s*/)
    const title = parts[0] || 'Local Event'
    const cost  = parts[1] || 'Free'
    const loc   = parts[2] || 'Local venue'
    const date  = parts[3] || 'This weekend'
    return { title, cost, location: loc, date, isFree: cost === 'Free' }
  })

  const hasEvents = events.length > 0
  let content = ''

  if (intent === 'planning') {
    if (hasEvents) {
      const half      = Math.ceil(events.length / 2)
      const satEvents = events.slice(0, half)
      const sunEvents = events.slice(half)
      const eventCosts = events.map(e => {
        if (e.isFree) return BigInt(0);
        const amount = parseMockUsdCents(e.cost);
        return amount !== null && amount >= BigInt(0) ? amount : null;
      })
      const totalCost = eventCosts.every((amount): amount is bigint => amount !== null)
        ? eventCosts.reduce((sum, amount) => sum + amount, BigInt(0))
        : null
      const satTimes = ['10:00 AM', '2:00 PM', '7:00 PM']
      const sunTimes = ['11:00 AM', '3:00 PM', '6:00 PM']
      content = `Here is a plan using catalog listings:\n\n## Saturday\n`
      satEvents.forEach((e, i) => {
        content += `- **${e.title}** — ${e.cost} | ${e.location} *(${satTimes[i] || 'Evening'})*\n`
      })
      content += `\n## Sunday\n`
      sunEvents.forEach((e, i) => {
        content += `- **${e.title}** — ${e.cost} | ${e.location} *(${sunTimes[i] || 'Afternoon'})*\n`
      })
      content += totalCost === null
        ? `\n**USD total unavailable:** one or more listing prices are unknown or use another currency. Your remaining budget is ${budgetLeft}.`
        : `\n**Estimated catalog total: ${formatMockUsdCents(totalCost)}** out of your ${budgetLeft} remaining.`
    } else {
      content = `The catalog has no matching listings in this region. Here are general ideas, not catalog listings:\n\n## Saturday\n- **Morning**: Take a walk or work on a personal project\n- **Afternoon**: Visit a public library or community space\n- **Evening**: Cook a meal at home\n\n## Sunday\n- **Morning**: Explore a hobby\n- **Afternoon**: Plan a low-cost activity with friends`
    }
  } else if (intent === 'free_events') {
    const free = events.filter(e => e.isFree)
    if (free.length > 0) {
      content = `Here are free catalog listings for this region:\n\n`
      free.forEach(e => { content += `- **${e.title}** | ${e.location} | ${e.date}\n` })
      content += `\nThese catalog listings are marked free.`
    } else {
      content = `No free catalog listings matched this request. General ideas, not catalog listings:\n\n- Check public parks or trails in your area\n- Check your local library's event calendar\n- Look for free community programs from a source you trust`
    }
  } else if (intent === 'budget_check') {
    const spentMatch = systemMsg.match(/Spent: (\$-?\d+(?:\.\d{1,2})?)/)
    const spentCents = (spentMatch && parseMockUsdCents(spentMatch[1])) ?? BigInt(0)
    const spent = formatMockUsdCents(spentCents)
    const weeklyCents = weeklyBudgetCents ?? BigInt(0)
    content = weeklyCents <= BigInt(0)
      ? `You haven't set a weekly budget yet. You've spent **${spent}** this week. Set a budget on the Budget page and I'll keep track of what's left.`
      : spentCents > weeklyCents
        ? `You're **${formatMockUsdCents(spentCents - weeklyCents)} over** your ${weeklyBudget} budget this week (${spent} spent).`
        : `You have **${budgetLeft} left** this week: ${spent} spent of your ${weeklyBudget} budget.`
    // Listings only when the question is about what to do with the money, and only ones with a known price that fits.
    if (/afford|cheap|what can|fit|spend on|events?|things to do/i.test(userMsg)) {
      const fits = events.filter(e => {
        const price = e.isFree ? BigInt(0) : parseMockUsdCents(e.cost)
        return price !== null && price >= BigInt(0) && price <= safeBudgetLeftCents
      }).sort((x, y) => Number(x.isFree ? 0 : parseMockUsdCents(x.cost)!) - Number(y.isFree ? 0 : parseMockUsdCents(y.cost)!)).slice(0, 3)
      content += fits.length
        ? `\n\n**Fits your budget:**\n` + fits.map(e => `- **${e.title}** — ${e.cost} | ${e.date}`).join('\n')
        : `\n\nNo listings with a known price fit what's left. Ask for free events to see options.`
    }
  } else if (intent === 'recommendations') {
    if (hasEvents) {
      content = `Here are my top picks for you this weekend:\n\n`
      events.slice(0, 5).forEach((e, i) => {
        content += `**${i + 1}. ${e.title}** — ${e.cost}\n${e.location} | ${e.date}\n\n`
      })
      content += `Review listing details and prices before deciding. Want a full day plan?`
    } else {
      content = `No matching listings are available in this catalog region. You can browse the catalog or ask for general activity ideas.`
    }
  } else if (intent === 'category_search') {
    const q       = userMsg.toLowerCase()
    const catHint = ['music', 'food', 'art', 'outdoor', 'sport', 'wellness', 'tech', 'family', 'social'].find(c => q.includes(c)) || 'local'
    if (hasEvents) {
      content = `Here are **${catHint}** catalog listings for this region:\n\n`
      events.slice(0, 5).forEach(e => { content += `- **${e.title}** — ${e.cost} | ${e.location} | ${e.date}\n` })
    } else {
      content = `No ${catHint} catalog listings matched this request in the selected region.`
    }
  } else {
    content = hasEvents
      ? `Happy to help! A couple of catalog listings:\n\n- **${events[0]?.title}** — ${events[0]?.cost} | ${events[0]?.date}\n${events[1] ? `- **${events[1].title}** — ${events[1].cost}\n` : ''}\nAsk me to plan your weekend, find free listings, or check your budget!`
      : `Happy to help plan your weekend! Ask me to build a plan, find free listings, check your budget, or find something specific. I can use catalog listings when they are available; general ideas are not event listings.`
  }

  return { content, provider: 'mock' }
}

export async function generateAIResponse(
  request: AIGenerateRequest,
  provider: AIProvider = 'mock',
): Promise<AIGenerateResponse> {
  console.log(`[AI Provider] Using: ${provider}`)
  try {
    switch (provider) {
      case 'openai':
      case 'groq':
      case 'claude':
      case 'gemini':
        throw new Error('Cloud AI providers are disabled for this build')
      case 'ollama':  return await generateWithOllama(request)
      case 'mock':
      default:        return await generateWithMock(request)
    }
  } catch (error) {
    console.error(`[AI Provider] Error with ${provider}:`, error instanceof Error ? error.name : 'Unknown error')
    if (provider !== 'mock') {
      console.log('[AI Provider] Falling back to mock')
      return await generateWithMock(request)
    }
    throw error
  }
}

export async function generateWeekendPlan(context: WeekendContext): Promise<string> {
  const systemPrompt = `You are a friendly weekend planning assistant. Help users plan enjoyable weekends that match their interests, stay within budget, and are realistic.`
  const userPrompt = `Help me plan my weekend!\n\nAbout me:\n- Name: ${context.userName}\n- Preferences: ${context.preferences.join(', ') || 'open to anything'}\n- Mood/Vibes: ${context.vibes.join(', ') || 'relaxed'}\n\nBudget:\n- Weekly: $${context.weeklyBudget} | Spent: $${context.totalSpentThisWeek} | Remaining: $${context.weeklyBudget - context.totalSpentThisWeek}\n\n${context.currentWeekendActivities.length > 0 ? `Already planned:\n${context.currentWeekendActivities.map(a => `- ${a.title} (${a.category})`).join('\n')}` : 'Nothing planned yet!'}`
  const response = await generateAIResponse({
    messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userPrompt }],
    temperature: 0.8, maxTokens: 1500,
  })
  return response.content
}
