import katex from 'katex'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function normalizeLatexSource(value: string): string {
  // 题库导入时可能出现 \\textasciitilde 这类双重转义，先还原成单反斜杠
  return value.replace(/\\\\([a-zA-Z]+)/g, '\\$1')
}

/** 用项目已有 KaTeX 渲染一段公式；失败时退回转义原文 */
export function renderKatexHtml(source: string, displayMode: boolean): string {
  const normalized = normalizeLatexSource(source)
    .replace(/\\textasciitilde/g, '\\sim')
    .replace(/\\textless/g, '\\lt')
    .replace(/\\textgreater/g, '\\gt')
    .replace(/\\textquotesingle/g, "'")
    .replace(/\\left\s*\{/g, '\\left\\{')
    .replace(/\\right\s*\}/g, '\\right\\}')
  try {
    return katex.renderToString(normalized, { displayMode, throwOnError: false })
  } catch {
    return escapeHtml(source)
  }
}
