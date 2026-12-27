/** Chuyển nội dung câu giữa dạng khối (lưu trong database) và dạng chữ để sửa. Mỗi dòng một khối. */

export function blocksToText(blocks) {
  return (blocks ?? []).map((block) => ({ text: block.text, formula: `$$${block.latex}$$`, media: `[ảnh ${block.media_id}]` }[block.kind] ?? '')).join('\n');
}

export function textToBlocks(value) {
  return value.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    const media = /^\[ảnh ([\w.-]+)\]$/.exec(line.normalize('NFC'));
    if (media) return { kind: 'media', media_id: media[1] };
    const latex = /^\$\$(.+)\$\$$/.exec(line);
    return latex ? { kind: 'formula', latex: latex[1] } : { kind: 'text', text: line };
  });
}
