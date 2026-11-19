import {
  ADMIN_LEDGER_FLOW_LABEL,
  accountLabel,
  type AdminLedgerEntry,
} from '@vertexidea/shared'
import JSZip from 'jszip'
import { formatDate, formatDateTime } from '../lib/datetime'

const HEADERS = [
  '时间',
  '类别',
  '用户',
  '账号',
  '项目名称',
  '类目',
  '变动',
  '余额',
  '备注',
] as const

const NUMBER_COLUMNS = new Set([6, 7])

function xmlText(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

function colLetter(index: number): string {
  let n = index + 1
  let out = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    out = String.fromCharCode(65 + rem) + out
    n = Math.floor((n - 1) / 26)
  }
  return out
}

function dash(value: string): string {
  return value.trim() ? value : '—'
}

function cellsFor(row: AdminLedgerEntry): Array<string | number> {
  return [
    formatDateTime(row.createdAt),
    ADMIN_LEDGER_FLOW_LABEL[row.flow],
    row.userDisplayName,
    accountLabel({
      phoneMasked: row.userPhoneMasked,
      email: row.userEmail,
    }),
    row.projectName,
    dash(row.itemName),
    row.delta,
    row.balanceAfter,
    row.note ?? '—',
  ]
}

function sheetXml(rows: AdminLedgerEntry[]): string {
  const lastRow = rows.length + 1
  const lastCol = colLetter(HEADERS.length - 1)
  const header = HEADERS.map((label, index) => {
    const ref = `${colLetter(index)}1`
    return `<c r="${ref}" t="inlineStr" s="1"><is><t>${xmlText(label)}</t></is></c>`
  }).join('')
  const body = rows
    .map((row, rowIndex) => {
      const r = rowIndex + 2
      const cells = cellsFor(row)
        .map((value, index) => {
          const ref = `${colLetter(index)}${r}`
          if (typeof value === 'number' && NUMBER_COLUMNS.has(index)) {
            return `<c r="${ref}" s="2"><v>${value}</v></c>`
          }
          return `<c r="${ref}" t="inlineStr"><is><t>${xmlText(String(value))}</t></is></c>`
        })
        .join('')
      return `<row r="${r}">${cells}</row>`
    })
    .join('')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <dimension ref="A1:${lastCol}${lastRow}"/>
  <sheetViews>
    <sheetView workbookViewId="0">
      <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <cols>
    <col min="1" max="1" width="20" customWidth="1"/>
    <col min="2" max="2" width="14" customWidth="1"/>
    <col min="3" max="3" width="18" customWidth="1"/>
    <col min="4" max="4" width="28" customWidth="1"/>
    <col min="5" max="6" width="16" customWidth="1"/>
    <col min="7" max="8" width="12" customWidth="1"/>
    <col min="9" max="9" width="28" customWidth="1"/>
  </cols>
  <sheetData>
    <row r="1">${header}</row>
    ${body}
  </sheetData>
  <autoFilter ref="A1:${lastCol}${lastRow}"/>
</worksheet>`
}

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/></font>
  </fonts>
  <fills count="2">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/><diagonal/></border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="3">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
  </cellXfs>
</styleSheet>`

export function ledgerExportFilename(from: string, to: string): string {
  if (from && to && from !== to) return `积分流水-${from}至${to}.xlsx`
  if (from || to) return `积分流水-${from || to}.xlsx`
  return `积分流水-${formatDate(new Date().toISOString())}.xlsx`
}

export async function buildAdminLedgerWorkbook(
  rows: AdminLedgerEntry[],
): Promise<Blob> {
  const zip = new JSZip()
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`,
  )
  zip.folder('_rels')?.file(
    '.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
  )
  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="积分流水" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`,
  )
  zip.folder('xl/_rels')?.file(
    'workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
  )
  zip.file('xl/styles.xml', STYLES_XML)
  zip.file('xl/worksheets/sheet1.xml', sheetXml(rows))
  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    compression: 'DEFLATE',
  })
}
