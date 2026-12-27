/**
 * 公式片段识别。对齐 wrong-notebook markdown-math：
 * 同时接受 $ / $$ 与 AI 常见的 \( \) / \[ \]。
 */

export interface MathTextPiece {
  type: 'text' | 'math'
  value: string
  displayMode: boolean
}

const MATH_PATTERN =
  /(?<!\\)\$\$[\s\S]+?(?<!\\)\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\\)\$(?:\\.|[^$\\\n])+?(?<!\\)\$/g

function mathPiece(token: string): MathTextPiece {
  if (token.startsWith('$$') && token.endsWith('$$')) {
    const value = token.slice(2, -2)
    // 沿用 LatexText 既有行为：$$ 仅在含 \begin{} 时走 display
    return { type: 'math', value, displayMode: /\\begin\{/.test(value) }
  }
  if (token.startsWith('\\[') && token.endsWith('\\]')) {
    return { type: 'math', value: token.slice(2, -2), displayMode: true }
  }
  if (token.startsWith('\\(') && token.endsWith('\\)')) {
    return { type: 'math', value: token.slice(2, -2), displayMode: false }
  }
  return { type: 'math', value: token.slice(1, -1), displayMode: false }
}

/** 把原文拆成普通文字与公式片段，供 KaTeX 渲染 */
export function splitMathText(raw: string): MathTextPiece[] {
  const text = raw ?? ''
  const pieces: MathTextPiece[] = []
  let last = 0
  for (const match of text.matchAll(MATH_PATTERN)) {
    const index = match.index ?? 0
    if (index > last) {
      pieces.push({ type: 'text', value: text.slice(last, index), displayMode: false })
    }
    pieces.push(mathPiece(match[0]))
    last = index + match[0].length
  }
  if (last < text.length) {
    pieces.push({ type: 'text', value: text.slice(last), displayMode: false })
  }
  return pieces
}
