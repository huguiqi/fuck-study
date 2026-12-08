import type { KnowledgePoint } from '@shared/types'

/** 知识点树 → 叶子/全部名称（无缩进，供回车多选建议） */
export function flattenKnowledgeNames(list: KnowledgePoint[]): string[] {
  const names: string[] = []
  const walk = (nodes: KnowledgePoint[]): void => {
    for (const node of nodes) {
      const name = node.name?.trim()
      if (name) names.push(name)
      if (node.children?.length) walk(node.children)
    }
  }
  walk(list)
  return [...new Set(names)]
}

/** 名称 → id（精确匹配树节点名）；未知名单独返回 */
export function resolveKnowledgeNamesToIds(
  names: string[],
  tree: KnowledgePoint[]
): { ids: number[]; unknown: string[] } {
  const map = new Map<string, number>()
  const walk = (nodes: KnowledgePoint[]): void => {
    for (const node of nodes) {
      const name = node.name?.trim()
      if (name && !map.has(name)) map.set(name, node.id)
      if (node.children?.length) walk(node.children)
    }
  }
  walk(tree)

  const ids: number[] = []
  const unknown: string[] = []
  const seen = new Set<number>()
  for (const raw of names) {
    const name = raw.trim()
    if (!name) continue
    const id = map.get(name)
    if (id == null) {
      unknown.push(name)
      continue
    }
    if (seen.has(id)) continue
    seen.add(id)
    ids.push(id)
  }
  return { ids, unknown }
}

/** 列表展示：多个知识点逗号拼接 */
export function formatKnowledgeNames(
  names?: string[] | null,
  fallback?: string | null
): string {
  const list =
    names && names.length > 0
      ? names.map((item) => item.trim()).filter(Boolean)
      : fallback?.trim()
        ? [fallback.trim()]
        : []
  return list.length > 0 ? list.join(',') : '—'
}
