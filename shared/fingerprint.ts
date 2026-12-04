/**
 * 题干规范化 + fingerprint 输入键（查重共用）。
 * 图像不参与 fingerprint（与 wrong-notebook / 大纲 §7 一致）。
 */

/** 规范化题干：NFKC、统一空白、去首尾空白；不改动语义字符大小写（中文为主）。 */
export function normalizeStemForFingerprint(stem: string): string {
  return stem
    .normalize('NFKC')
    .replace(/[\u00A0\u3000]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** 选项键：稳定 JSON；undefined/null → 空串。 */
export function optionsKeyForFingerprint(options: unknown): string {
  if (options === undefined || options === null) return ''
  try {
    return JSON.stringify(options)
  } catch {
    return String(options)
  }
}

/** fingerprint 输入拼串（不含 hash）；subject|grade|type|normalizedStem|options */
export function fingerprintMaterial(input: {
  subjectId: number
  grade: number
  type: string
  stem: string
  options?: unknown
}): string {
  const stem = normalizeStemForFingerprint(input.stem)
  const optionsKey = optionsKeyForFingerprint(input.options)
  return `${input.subjectId}|${input.grade}|${input.type}|${stem}|${optionsKey}`
}
