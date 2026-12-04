/**
 * 对齐 wrong-notebook `figure-svg.ts`：净化 AI 生成的题目/解析配图 SVG。
 * 前后端可共用逻辑；Electron main 在保存进草稿前调用。
 */

/** 单个配图的最大长度（字符） */
export const MAX_FIGURE_SVG_LENGTH = 2_000_000

const SVG_NS = 'http://www.w3.org/2000/svg'

const DANGEROUS_TAG_NAMES = new Set([
  'script',
  'foreignobject',
  'iframe',
  'object',
  'embed',
  'audio',
  'video'
])
const ANY_TAG_TOKEN = /<(\/?)([a-zA-Z][\w:.-]*)(?:[\s/][^>]*)?>/g
const IMAGE_DATA_URI = /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,/i
const MAX_SANITIZE_PASSES = 10

const START_TAG = /<([a-zA-Z][\w:.-]*)((?:\s+[^\s=>/"']+\s*=\s*(?:"[^"]*"|'[^']*'))+)\s*(\/?)>/g
const ATTRIBUTE = /([^\s=>/"']+)\s*=\s*("[^"]*"|'[^']*')/g
const TAG_WITH_ATTRS = /<([a-zA-Z][\w:.-]*)((?:\s|\/(?!>))[^>]*)>/g
const TAG_ATTR_TOKEN = /(\s*\/?\s*)([^\s=>/"']+)\s*=\s*("[^"]*"|'[^']*'|[^\s/>]+)/g

function stripDangerousElements(svg: string): string {
  const lower = svg.toLowerCase()
  let out = ''
  let lastIndex = 0
  const skipStack: string[] = []

  for (const match of svg.matchAll(ANY_TAG_TOKEN)) {
    const index = match.index ?? 0
    const full = match[0]
    const isClosing = match[1] === '/'
    const name = match[2].toLowerCase()
    const isSelfClosing = !isClosing && full.endsWith('/>')

    if (skipStack.length === 0) {
      out += svg.slice(lastIndex, index)
    }

    if (DANGEROUS_TAG_NAMES.has(name)) {
      if (isClosing) {
        const top = skipStack.lastIndexOf(name)
        if (top !== -1) skipStack.length = top
      } else if (!isSelfClosing && lower.includes(`</${name}`, index + full.length)) {
        skipStack.push(name)
      }
    } else if (skipStack.length === 0) {
      out += full
    }

    lastIndex = index + full.length
  }

  if (skipStack.length === 0) {
    out += svg.slice(lastIndex)
  }
  return out
}

function hasDangerousElement(svg: string): boolean {
  for (const match of svg.matchAll(ANY_TAG_TOKEN)) {
    if (DANGEROUS_TAG_NAMES.has(match[2].toLowerCase())) return true
  }
  return false
}

function stripEventHandlerAttributes(svg: string): string {
  return svg.replace(TAG_WITH_ATTRS, (_tag, name: string, attrPart: string) => {
    const selfClosing = attrPart.endsWith('/')
    const body = selfClosing ? attrPart.slice(0, -1) : attrPart
    const cleaned = body.replace(TAG_ATTR_TOKEN, (match, _sep: string, attrName: string) =>
      /^on[a-z]/i.test(attrName) ? '' : match
    )
    return `<${name}${cleaned}${selfClosing ? '/' : ''}>`
  })
}

function hasEventHandlerAttribute(svg: string): boolean {
  for (const [, , attrPart] of svg.matchAll(TAG_WITH_ATTRS)) {
    const body = attrPart.endsWith('/') ? attrPart.slice(0, -1) : attrPart
    for (const [, , attrName] of body.matchAll(TAG_ATTR_TOKEN)) {
      if (/^on[a-z]/i.test(attrName)) return true
    }
  }
  return false
}

/** 修复重复属性；折线误写成多个 x2/y2 的 <line> 时改为 <polyline> */
export function repairDuplicateSvgAttributes(svg: string): string {
  return svg.replace(START_TAG, (tag: string, name: string, attrText: string, selfClosing: string) => {
    const attributes = [...attrText.matchAll(ATTRIBUTE)].map(([, key, value]) => ({ key, value }))
    const counts = new Map<string, number>()
    for (const { key } of attributes) counts.set(key, (counts.get(key) ?? 0) + 1)
    if (![...counts.values()].some((count) => count > 1)) return tag

    const close = selfClosing ? '/>' : '>'
    const kept = new Map<string, string>()
    for (const { key, value } of attributes) {
      if (!kept.has(key)) kept.set(key, value)
    }
    const unquote = (value: string) => value.slice(1, -1).trim()
    const xs = attributes.filter((attr) => attr.key === 'x2').map((attr) => unquote(attr.value))
    const ys = attributes.filter((attr) => attr.key === 'y2').map((attr) => unquote(attr.value))
    if (
      name.toLowerCase() === 'line' &&
      xs.length > 1 &&
      xs.length === ys.length &&
      kept.has('x1') &&
      kept.has('y1')
    ) {
      const points = [
        `${unquote(kept.get('x1')!)},${unquote(kept.get('y1')!)}`,
        ...xs.map((x, i) => `${x},${ys[i]}`)
      ]
      const rest = [...kept].filter(([key]) => !['x1', 'y1', 'x2', 'y2', 'fill'].includes(key))
      const attrs = [`points="${points.join(' ')}"`, 'fill="none"', ...rest.map(([key, value]) => `${key}=${value}`)]
      return `<polyline ${attrs.join(' ')}${close}`
    }
    return `<${name} ${[...kept].map(([key, value]) => `${key}=${value}`).join(' ')}${close}`
  })
}

/** 从 AI 回复中取出 <svg>…</svg> 并净化；无效/超长返回 null */
export function sanitizeFigureSvg(raw: unknown, maxLength: number = MAX_FIGURE_SVG_LENGTH): string | null {
  if (typeof raw !== 'string') return null
  const start = raw.search(/<svg[\s>]/i)
  const end = raw.toLowerCase().lastIndexOf('</svg>')
  if (start === -1 || end === -1 || end < start) return null

  let svg = raw.slice(start, end + '</svg>'.length)
  if (svg.length > maxLength) return null

  let previous: string
  let pass = 0
  do {
    if (pass++ > MAX_SANITIZE_PASSES) return null
    previous = svg
    svg = svg.replace(/<!--[\s\S]*?-->/g, '')
    svg = svg.replace(/<!DOCTYPE[^>]*>/gi, '')
    svg = svg.replace(/<\?[\s\S]*?\?>/g, '')
    svg = stripDangerousElements(svg)
    svg = stripEventHandlerAttributes(svg)
    svg = svg.replace(/\s+(?:xlink:)?href\s*=\s*("[^"]*"|'[^']*'|[^\s>"']+)/gi, (attribute, rawHref: string) => {
      const value = rawHref.replace(/^["']|["']$/g, '').trim()
      return value.startsWith('#') || IMAGE_DATA_URI.test(value) ? attribute : ''
    })
    svg = svg.replace(/@import[^;]*;?/gi, '')
    svg = svg.replace(/url\(\s*(['"]?)(?!#)[^)]*\)/gi, 'none')
    svg = svg.replace(/(?:javascript|vbscript)\s*:/gi, '')
    svg = svg.replace(/\bdata\s*:(?!image\/)/gi, '')
  } while (svg !== previous)

  if (hasDangerousElement(svg) || hasEventHandlerAttribute(svg)) return null
  svg = svg.replace(/<image\b[^>]*>/gi, (tag) =>
    /\s(?:xlink:)?href\s*=\s*["']?data:image\//i.test(tag) ? tag : ''
  )
  svg = repairDuplicateSvgAttributes(svg)
  if (!/<svg[^>]*\sxmlns\s*=/i.test(svg)) {
    svg = svg.replace(/<svg/i, `<svg xmlns="${SVG_NS}"`)
  }
  if (!/<(line|polyline|polygon|rect|circle|ellipse|path|text|image)\b/i.test(svg)) return null
  return svg
}

export function figureSvgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(repairDuplicateSvgAttributes(svg))}`
}
