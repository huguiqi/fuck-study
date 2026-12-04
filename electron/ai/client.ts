import { resolveAiRuntimeConfig } from './config'

const AI_CALL_DEADLINE_MS = 10 * 60 * 1000

export interface CompletionImage {
  base64: string
  mimeType?: string
}

export async function completeChat(input: {
  system: string
  user: string
  image?: CompletionImage
}): Promise<string> {
  const cfg = resolveAiRuntimeConfig()
  if (!cfg.configured) {
    throw new Error(`AI_AUTH_ERROR: ${cfg.provider} 未配置 API Key`)
  }
  if (cfg.provider === 'anthropic' || cfg.provider === 'gemini') {
    throw new Error(`AI_PROVIDER=${cfg.provider} 尚未接入 Electron Chat Completions，请改用 minimax/openai/qwen 等`)
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), AI_CALL_DEADLINE_MS)

  try {
    const userContent: Array<Record<string, unknown>> | string = input.image
      ? [
          { type: 'text', text: input.user },
          {
            type: 'image_url',
            image_url: {
              url: `data:${input.image.mimeType || 'image/jpeg'};base64,${stripDataUrl(input.image.base64)}`
            }
          }
        ]
      : input.user

    const isAzure = cfg.provider === 'azure'
    let url: string
    if (isAzure) {
      const endpoint = (process.env.AZURE_OPENAI_ENDPOINT || '').replace(/\/+$/, '')
      const deployment = process.env.AZURE_OPENAI_DEPLOYMENT || cfg.model
      const version = process.env.AZURE_OPENAI_API_VERSION || '2024-06-01'
      url = `${endpoint}/openai/deployments/${deployment}/chat/completions?api-version=${version}`
    } else {
      url = `${cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0 (compatible; zx-study-ai/0.1)'
    }
    if (isAzure) headers['api-key'] = cfg.apiKey
    else headers.Authorization = `Bearer ${cfg.apiKey}`

    const body: Record<string, unknown> = {
      model: cfg.model,
      messages: [
        { role: 'system', content: input.system },
        { role: 'user', content: userContent }
      ],
      temperature: 0.2
    }

    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal
    })

    const raw = await response.text()
    if (!response.ok) {
      const snippet = raw.slice(0, 400)
      if (response.status === 401 || response.status === 403) {
        throw new Error(`AI_AUTH_ERROR: ${response.status} ${snippet}`)
      }
      throw new Error(`AI_PROVIDER_ERROR: ${response.status} ${snippet}`)
    }

    let data: {
      choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }>
    }
    try {
      data = JSON.parse(raw) as typeof data
    } catch {
      throw new Error('AI_PROVIDER_ERROR: 响应不是 JSON')
    }

    const content = data.choices?.[0]?.message?.content
    if (typeof content === 'string' && content.trim()) return content
    if (Array.isArray(content)) {
      const text = content
        .map((part) => (typeof part === 'object' && part && 'text' in part ? String(part.text ?? '') : ''))
        .join('')
        .trim()
      if (text) return text
    }
    throw new Error('AI_PROVIDER_ERROR: 空响应')
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('AI_TIMEOUT_ERROR: 识别超时')
    }
    throw error
  } finally {
    clearTimeout(timer)
  }
}

function stripDataUrl(value: string): string {
  const match = value.match(/^data:image\/[a-zA-Z0-9+.-]+;base64,(.+)$/)
  return match ? match[1] : value
}
