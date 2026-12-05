import type { AIProvider, AIGenerateRequest, AIGenerateResponse, WeekendContext } from '@/lib/types/ai'
import { readBoundedJson } from '../lib/bounded-json.ts'

async function generateWithOpenAI(request: AIGenerateRequest): Promise<AIGenerateResponse> {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: 'gpt-4-turbo-preview',
      messages: request.messages,
      temperature: request.temperature || 0.7,
      max_tokens: request.maxTokens || 1000,
    }),
  })
  if (!response.ok) throw new Error(`OpenAI API error: ${response.statusText}`)
  const data = await response.json()
  return {
    content: data.choices[0].message.content,
    usage: {
      promptTokens: data.usage.prompt_tokens,
      completionTokens: data.usage.completion_tokens,
      totalTokens: data.usage.total_tokens,
    },
    provider: 'openai',
  }
}

async function generateWithGroq(request: AIGenerateRequest): Promise<AIGenerateResponse> {
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
    },
    body: JSON.stringify({
      model: 'llama-3.1-70b-versatile',
      messages: request.messages,
      temperature: request.temperature || 0.7,
      max_tokens: request.maxTokens || 1000,
    }),
  })
  if (!response.ok) throw new Error(`Groq API error: ${response.statusText}`)
  const data = await response.json()
  return { content: data.choices[0].message.content, usage: data.usage, provider: 'groq' }
}

async function generateWithClaude(request: AIGenerateRequest): Promise<AIGenerateResponse> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY!,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-3-5-sonnet-20241022',
      max_tokens: request.maxTokens || 1000,
      temperature: request.temperature || 0.7,
      messages: request.messages.filter(m => m.role !== 'system'),
      system: request.messages.find(m => m.role === 'system')?.content,
    }),
  })
  if (!response.ok) throw new Error(`Claude API error: ${response.statusText}`)
  const data = await response.json()
  return {
    content: data.content[0].text,
    usage: {
      promptTokens: data.usage.input_tokens,
      completionTokens: data.usage.output_tokens,
      totalTokens: data.usage.input_tokens + data.usage.output_tokens,
    },
    provider: 'claude',
  }
}

async function generateWithGemini(request: AIGenerateRequest): Promise<AIGenerateResponse> {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent?key=${process.env.GEMINI_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: request.messages.map(m => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
        generationConfig: {
          temperature: request.temperature || 0.7,
          maxOutputTokens: request.maxTokens || 1000,
        },
      }),
    }
  )
  if (!response.ok) throw new Error(`Gemini API error: ${response.statusText}`)
  const data = await response.json()
  return { content: data.candidates[0].content.parts[0].text, provider: 'gemini' }
}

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
async function generateWithMock(request: AIGenerateRequest): Promise<AIGenerateResponse> {
  await new Promise(resolve => setTimeout(resolve, 900))

  const systemMsg = request.messages.find(m => m.role === 'system')?.content || ''
  const userMsg   = request.messages.filter(m => m.role === 'user').at(-1)?.content || ''

  const intentMatch  = systemMsg.match(/Detected query intent: (\w+)/)
  const intent       = intentMatch?.[1] || 'general_chat'
  const budgetMatch  = systemMsg.match(/Remaining: \$(\d+(?:\.\d+)?)/)
  const budgetLeft   = budgetMatch ? Number(budgetMatch[1]) : 50
  const weeklyMatch  = systemMsg.match(/Weekly budget: \$(\d+(?:\.\d+)?)/)
  const weeklyBudget = weeklyMatch ? Number(weeklyMatch[1]) : 100

  type ParsedEvent = { title: string; cost: string; location: string; date: string; isFree: boolean }
  const eventsSection = systemMsg.split('Events retrieved')[1] || ''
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
      const totalCost = events.reduce((s, e) => {
        const n = parseFloat(e.cost.replace(/[^0-9.]/g, '')) || 0
        return s + (e.isFree ? 0 : n)
      }, 0)
      const satTimes = ['10:00 AM', '2:00 PM', '7:00 PM']
      const sunTimes = ['11:00 AM', '3:00 PM', '6:00 PM']
      content = `Here is a plan using real events near you:\n\n## Saturday\n`
      satEvents.forEach((e, i) => {
        content += `- **${e.title}** — ${e.cost} | ${e.location} *(${satTimes[i] || 'Evening'})*\n`
      })
      content += `\n## Sunday\n`
      sunEvents.forEach((e, i) => {
        content += `- **${e.title}** — ${e.cost} | ${e.location} *(${sunTimes[i] || 'Afternoon'})*\n`
      })
      content += `\n**Estimated total: $${totalCost.toFixed(0)}** out of your $${budgetLeft} remaining. Enjoy your weekend!`
    } else {
      content = `No synced events found yet. Here is a general plan to get started:\n\n## Saturday\n- **Morning**: Walk or jog at a local park (Free)\n- **Afternoon**: Explore a new neighborhood (Free)\n- **Evening**: Try a new restaurant (~$20)\n\n## Sunday\n- **Morning**: Farmers market or brunch (~$15)\n- **Afternoon**: Hobby or creative project (Free)\n\nGo to **Discover -> Sync Events** to get real local picks!`
    }
  } else if (intent === 'free_events') {
    const free = events.filter(e => e.isFree)
    if (free.length > 0) {
      content = `Here are free events happening near you:\n\n`
      free.forEach(e => { content += `- **${e.title}** | ${e.location} | ${e.date}\n` })
      content += `\nAll completely free — go enjoy!`
    } else {
      content = `No free events found in the current sync. Always-free ideas:\n\n- **Parks and trails** near you\n- **Library events** (talks, workshops, movie nights)\n- **Community festivals** — search "[your city] free events this weekend"\n\nSync events in **Discover -> Sync Events** and I will find real free picks!`
    }
  } else if (intent === 'budget_check') {
    content = `**You have $${budgetLeft} left this week** (of your $${weeklyBudget} budget).\n\n`
    if (hasEvents) {
      const usd = (cost: string) => /^\$\d+(?:\.\d+)?$/.test(cost) ? Number(cost.slice(1)) : NaN
      const affordable = events.filter(e => e.isFree || usd(e.cost) <= budgetLeft)
      const overBudget = events.filter(e => usd(e.cost) > budgetLeft)
      const notComparable = events.filter(e => !e.isFree && !Number.isFinite(usd(e.cost)))
      if (affordable.length > 0) {
        content += `**Within budget:**\n`
        affordable.forEach(e => { content += `- **${e.title}** — ${e.cost}\n` })
      }
      if (overBudget.length > 0) {
        content += `\n**Over budget (skipping):**\n`
        overBudget.forEach(e => { content += `- ~~${e.title}~~ — ${e.cost}\n` })
      }
      if (notComparable.length > 0) {
        content += '\n**Price not comparable to your USD budget:**\n'
        notComparable.forEach(e => { content += `- **${e.title}** — ${e.cost}\n` })
      }
    } else {
      content += `With $${budgetLeft} you can comfortably do:\n- Free outdoor activities\n- A casual meal out (~$15-25)\n- A movie or event (~$10-20)\n\nSync events in **Discover -> Sync Events** to see real local options in your budget.`
    }
  } else if (intent === 'recommendations') {
    if (hasEvents) {
      content = `Here are my top picks for you this weekend:\n\n`
      events.slice(0, 5).forEach((e, i) => {
        content += `**${i + 1}. ${e.title}** — ${e.cost}\n${e.location} | ${e.date}\n\n`
      })
      content += `All within your $${budgetLeft} remaining. Want a full day plan?`
    } else {
      content = `Sync events in **Discover -> Sync Events** first, then ask me again and I will tailor recommendations to your interests and budget!`
    }
  } else if (intent === 'category_search') {
    const q       = userMsg.toLowerCase()
    const catHint = ['music', 'food', 'art', 'outdoor', 'sport', 'wellness', 'tech', 'family', 'social'].find(c => q.includes(c)) || 'local'
    if (hasEvents) {
      content = `Here are **${catHint}** events near you:\n\n`
      events.slice(0, 5).forEach(e => { content += `- **${e.title}** — ${e.cost} | ${e.location} | ${e.date}\n` })
    } else {
      content = `No ${catHint} events in your current sync. Head to **Discover -> Sync Events** to load fresh local events!`
    }
  } else {
    content = hasEvents
      ? `Happy to help! A couple of highlights near you right now:\n\n- **${events[0]?.title}** — ${events[0]?.cost} | ${events[0]?.date}\n${events[1] ? `- **${events[1].title}** — ${events[1].cost}\n` : ''}\nAsk me to plan your weekend, find free events, or check your budget!`
      : `Happy to help plan your weekend! Ask me to build a plan, find free events, check your budget, or find something specific.\n\nTip: sync local events first via **Discover -> Sync Events** so I can give real, specific suggestions.`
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
      case 'openai':  return await generateWithOpenAI(request)
      case 'groq':    return await generateWithGroq(request)
      case 'claude':  return await generateWithClaude(request)
      case 'gemini':  return await generateWithGemini(request)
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
