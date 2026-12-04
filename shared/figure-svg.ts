/**
 * 将 SVG 转为 <img src> 可用的 data URI。
 * 渲染走 img，浏览器不会执行 SVG 内脚本。
 */
export function figureSvgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}
