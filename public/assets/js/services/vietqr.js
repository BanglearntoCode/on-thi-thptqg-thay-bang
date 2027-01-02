/** Chuỗi trong mã QR chuyển khoản theo chuẩn VietQR của Napas (EMVCo). Tạo trên máy người dùng, không gọi dịch vụ nào. */
const tag = (id, value) => `${id}${String(value.length).padStart(2, '0')}${value}`;

/** CRC-16/CCITT-FALSE, 4 chữ số hệ 16 viết hoa. */
export function crc16(text) {
  let crc = 0xffff;
  for (const char of text) {
    crc ^= char.charCodeAt(0) << 8;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** content chỉ gồm chữ không dấu và số, để ngân hàng nào cũng giữ nguyên. */
export function vietQr({ bin, account, amount, content }) {
  if (!/^\d{6}$/.test(bin) || !/^[0-9A-Z]{4,19}$/.test(account) || !Number.isSafeInteger(amount) || amount <= 0 || !/^[A-Z0-9]{1,25}$/.test(content)) throw new Error('Thiếu thông tin để tạo mã QR');
  const receiver = tag('00', bin) + tag('01', account);
  const body = tag('00', '01') + tag('01', '12') + tag('38', tag('00', 'A000000727') + tag('01', receiver) + tag('02', 'QRIBFTTA')) + tag('53', '704') + tag('54', String(amount)) + tag('58', 'VN') + tag('62', tag('08', content)) + '6304';
  return body + crc16(body);
}
