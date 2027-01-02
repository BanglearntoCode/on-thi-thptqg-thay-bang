/** Ngân hàng nhận chuyển khoản qua VietQR: [mã BIN của Napas, tên ngắn]. Nguồn: danh sách công khai api.vietqr.io/v2/banks, lấy ngày 02/01/2027. */
export const BANKS = Object.freeze([
  ['970425', 'ABBANK'], ['970416', 'ACB'], ['970405', 'Agribank'], ['970409', 'BacABank'], ['970438', 'BaoVietBank'], ['970418', 'BIDV'], ['546034', 'CAKE'], ['970446', 'COOPBANK'], ['970431', 'Eximbank'], ['970437', 'HDBank'],
  ['970452', 'KienLongBank'], ['970449', 'LPBank'], ['970422', 'MBBank'], ['970414', 'MBV'], ['970426', 'MSB'], ['970428', 'NamABank'], ['970419', 'NCB'], ['970448', 'OCB'], ['970430', 'PGBank'], ['970412', 'PVcomBank'],
  ['970403', 'Sacombank'], ['970400', 'SaigonBank'], ['970429', 'SCB'], ['970440', 'SeABank'], ['970443', 'SHB'], ['970424', 'ShinhanBank'], ['970407', 'Techcombank'], ['963388', 'Timo'], ['970423', 'TPBank'], ['546035', 'Ubank'],
  ['970441', 'VIB'], ['970427', 'VietABank'], ['970433', 'VietBank'], ['970454', 'VietCapitalBank'], ['970436', 'Vietcombank'], ['970415', 'VietinBank'], ['970432', 'VPBank'],
]);
export const bankName = (bin) => BANKS.find(([code]) => code === bin)?.[1];
