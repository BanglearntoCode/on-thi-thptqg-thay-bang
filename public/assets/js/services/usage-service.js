/** Dung lượng đang dùng so với mức gói miễn phí của Supabase, tra ngày 28/12/2026. Gói đổi thì sửa ở đây. */
const MB = 2 ** 20;
export const PLAN = Object.freeze({ database: 500 * MB, media: 1024 * MB });
const WARN_AT = 0.7;

export const formatSize = (bytes) => (bytes >= 1000 * MB ? `${(bytes / 1024 / MB).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} GB` : `${Math.round(bytes / MB).toLocaleString('vi-VN')} MB`);

export function describeUsage(usage) {
  const rows = [['Dữ liệu và bài làm', usage.database_bytes, PLAN.database], ['Ảnh', usage.media_bytes, PLAN.media]]
    .map(([label, used, limit]) => ({ label, used, limit, share: used / limit, isHigh: used / limit >= WARN_AT }));
  return { rows, isHigh: rows.some((row) => row.isHigh) };
}
