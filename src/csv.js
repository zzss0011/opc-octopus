/**
 * 极简 CSV 解析：只做 RFC 4180 的必要部分（引号、逗号、换行）。
 *
 * 供应商账单格式千差万别，但落到我们手里的都是一张表。
 * 这个模块只负责「把表读成行」，不做任何字段解释。
 */

const BOM = '\uFEFF';

/** 按逗号切一行，处理双引号与转义 */
export function splitLine(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

/** 把 CSV 文本读成 { header, rows }，跳过空行与 # 注释行 */
export function parseCsv(text) {
  const clean = String(text).replace(BOM, '');
  const lines = clean
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l !== '' && !l.startsWith('#'));
  if (lines.length === 0) throw new Error('CSV 是空的');
  const header = splitLine(lines[0]).map(h => h.trim().toLowerCase());
  const rows = lines.slice(1).map(line => splitLine(line).map(cell => cell.trim()));
  return { header, rows };
}

/** 在一组候选列名里找第一个存在的列下标，找不到返回 -1 */
export function pick(header, names) {
  for (const name of names) {
    const i = header.indexOf(name);
    if (i >= 0) return i;
  }
  return -1;
}

/** 读一个数字单元格：容忍 ¥、千分位逗号与空白 */
export function num(value, label = '数值') {
  if (value === undefined || value === null || value === '') return 0;
  const n = Number(String(value).replace(/[¥￥,，\s]/g, ''));
  if (!Number.isFinite(n)) throw new Error(`${label} 不是数字：${value}`);
  return n;
}

/** 读一个日期单元格，统一成 YYYY-MM-DD */
export function day(value, label = '日期') {
  const text = String(value || '').trim();
  const m = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (!m) throw new Error(`${label} 格式应为 YYYY-MM-DD：${value}`);
  const pad = n => String(n).padStart(2, '0');
  return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
}
