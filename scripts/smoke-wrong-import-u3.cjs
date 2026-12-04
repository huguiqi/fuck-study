/**
 * Smoke test for U3 xlsx/docx wrong-import parsers (no Electron / DB).
 * Run: node scripts/smoke-wrong-import-u3.cjs
 */
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { pathToFileURL } = require('node:url')

async function loadTs(rel) {
  const esbuild = require('esbuild')
  const entry = path.join(__dirname, rel)
  const outDir = path.join(__dirname, '../.tmp')
  fs.mkdirSync(outDir, { recursive: true })
  // Keep outfile under the repo so require() resolves node_modules.
  const outfile = path.join(outDir, `u3-smoke-${path.basename(rel)}.cjs`)
  await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile,
    external: ['read-excel-file', 'read-excel-file/node', 'mammoth']
  })
  delete require.cache[require.resolve(outfile)]
  return require(outfile)
}

async function makeMinimalDocx(textParagraphs) {
  const JSZip = require('jszip')
  const zip = new JSZip()
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
  )
  zip.folder('_rels').file(
    '.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  )
  const body = textParagraphs
    .map((t) => `<w:p><w:r><w:t xml:space="preserve">${escapeXml(t)}</w:t></w:r></w:p>`)
    .join('')
  zip.folder('word').file(
    'document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${body}<w:sectPr/></w:body>
</w:document>`
  )
  return zip.generateAsync({ type: 'nodebuffer' })
}

function escapeXml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

async function makeMinimalXlsx() {
  // Use write via excel XML spreadsheet in a zip (SpreadsheetML office OpenXML minimal)
  const JSZip = require('jszip')
  const zip = new JSZip()
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`
  )
  zip.folder('_rels').file(
    '.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  )
  const xl = zip.folder('xl')
  xl.folder('_rels').file(
    'workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  )
  xl.file(
    'workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets>
</workbook>`
  )
  xl.file(
    'styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>
  <fills count="1"><fill><patternFill patternType="none"/></fill></fills>
  <borders count="1"><border/></borders>
  <cellStyleXfs count="1"><xf/></cellStyleXfs>
  <cellXfs count="1"><xf/></cellXfs>
</styleSheet>`
  )
  const strings = ['题干', '答案', '学科', '1+1等于几？', '2', '数学', '地球是圆的吗？', '是', '科学']
  xl.file(
    'sharedStrings.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.length}" uniqueCount="${strings.length}">
${strings.map((s) => `<si><t>${escapeXml(s)}</t></si>`).join('\n')}
</sst>`
  )
  // rows: header + 2 data rows; cells as shared string indexes
  xl.folder('worksheets').file(
    'sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">
      <c r="A1" t="s"><v>0</v></c>
      <c r="B1" t="s"><v>1</v></c>
      <c r="C1" t="s"><v>2</v></c>
    </row>
    <row r="2">
      <c r="A2" t="s"><v>3</v></c>
      <c r="B2" t="s"><v>4</v></c>
      <c r="C2" t="s"><v>5</v></c>
    </row>
    <row r="3">
      <c r="A3" t="s"><v>6</v></c>
      <c r="B3" t="s"><v>7</v></c>
      <c r="C3" t="s"><v>8</v></c>
    </row>
  </sheetData>
</worksheet>`
  )
  return zip.generateAsync({ type: 'nodebuffer' })
}

async function main() {
  const table = await loadTs('../electron/db/importers/wrong-table.ts')
  const split = await loadTs('../electron/db/importers/wrong-text-split.ts')
  const xlsx = await loadTs('../electron/db/importers/wrong-xlsx.ts')
  const docx = await loadTs('../electron/db/importers/wrong-docx.ts')

  const tableResult = table.parseWrongTableRows([
    ['题干', '答案', '学科'],
    ['1+1等于几？', '2', '数学'],
    ['地球是圆的吗？', '是', '科学']
  ])
  if (tableResult.questions.length !== 2) throw new Error(`table expected 2, got ${tableResult.questions.length}`)

  const splitResult = split.splitWrongImportText('1．第一题内容\n【答案】A\n2．第二题内容\n【解析】见课本')
  if (splitResult.questions.length !== 2) throw new Error(`split expected 2, got ${splitResult.questions.length}`)
  if (!splitResult.questions[0].answer) throw new Error('split missing answer')

  const xlsxBuf = await makeMinimalXlsx()
  const xlsxResult = await xlsx.parseWrongXlsx(xlsxBuf)
  if (xlsxResult.questions.length !== 2) {
    throw new Error(`xlsx expected 2, got ${xlsxResult.questions.length}: ${JSON.stringify(xlsxResult)}`)
  }

  const docxBuf = await makeMinimalDocx(['1．第一题来自 docx', '【答案】42', '2．第二题来自 docx'])
  const docxResult = await docx.parseWrongDocx(docxBuf)
  if (docxResult.questions.length !== 2) {
    throw new Error(`docx expected 2, got ${docxResult.questions.length}: ${JSON.stringify(docxResult)}`)
  }

  console.log('U3 smoke OK', {
    table: tableResult.questions.length,
    split: splitResult.questions.length,
    xlsx: xlsxResult.questions.length,
    docx: docxResult.questions.length
  })
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
