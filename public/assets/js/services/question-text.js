/**
 * Chuyển nội dung câu giữa dạng khối (lưu trong database) và dạng chữ để sửa. Mỗi dòng một khối.
 * Bảng là các dòng liền nhau dạng "| ô | ô |"; dòng "|---|---|" thứ hai nghĩa là dòng đầu là tiêu đề. Dấu | trong ô viết \|.
 */
const tableLine = (cells) => `| ${cells.map((cell) => cell.replace(/\|/g, '\\|')).join(' | ')} |`;
const isRule = (line) => /^\|(\s*:?-{3,}:?\s*\|)+$/.test(line);
// Bắt buộc có dấu cách sát hai đầu, để dòng như "|q1| = |q2|" vẫn là chữ thường.
const isTableLine = (line) => /^\|\s.*\s\|$/.test(line) || isRule(line);
const cellsOf = (line) => line.slice(1, -1).split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, '|'));

const LINES = {
  text: (block) => block.text,
  formula: (block) => `$$${block.latex}$$`,
  media: (block) => `[ảnh ${block.media_id}]`,
  table: ({ header, rows }) => [...(header ? [tableLine(header), `|${'---|'.repeat(header.length)}`] : []), ...rows.map(tableLine)].join('\n'),
};

export function blocksToText(blocks) {
  return (blocks ?? []).map((block) => LINES[block.kind]?.(block) ?? '').join('\n');
}

function tableOf(lines) {
  const header = lines.length > 1 && isRule(lines[1]) ? cellsOf(lines[0]) : null;
  return { kind: 'table', header, rows: lines.slice(header ? 2 : 0).filter((line) => !isRule(line)).map(cellsOf) };
}

export function textToBlocks(value) {
  const blocks = [];
  let table = [];
  const closeTable = () => {
    if (table.length > 0) blocks.push(tableOf(table));
    table = [];
  };
  for (const line of value.split('\n').map((item) => item.trim()).filter(Boolean)) {
    if (isTableLine(line)) {
      table.push(line);
      continue;
    }
    closeTable();
    const media = /^\[ảnh ([\w.-]+)\]$/.exec(line.normalize('NFC'));
    const latex = /^\$\$(.+)\$\$$/.exec(line);
    blocks.push(media ? { kind: 'media', media_id: media[1] } : latex ? { kind: 'formula', latex: latex[1] } : { kind: 'text', text: line });
  }
  closeTable();
  return blocks;
}
