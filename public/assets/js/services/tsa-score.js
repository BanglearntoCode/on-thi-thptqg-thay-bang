/**
 * Điểm TSA ước tính từ số câu đúng. Không phải cách chấm của Đại học Bách khoa: trường chấm bằng IRT với tham số từng câu không công bố.
 *
 * 1. Đổi số câu đúng x/100 ra năng lực: ln((x + 0,5) / (100 - x + 0,5)).
 * 2. Kéo về phân phối chuẩn của kỳ thi thật năm 2026: trung bình 54,95.
 * 3. Cộng thưởng khi Toán từ 35/40.
 * 4. Từ 90 trở lên nén dần để không vượt 100.
 */
export const TSA_CURVE = Object.freeze({
  mean: 54.95, // điểm TSA ở giữa phổ điểm 2026
  deviation: 8.7, // độ lệch chuẩn của phổ điểm 2026
  middle: 50, // đúng bao nhiêu câu thì được điểm giữa phổ; đề khó hơn đề thật thì giảm, dễ hơn thì tăng
  slope: 16.5,
  mathFrom: 35, // Toán từ bao nhiêu câu thì được cộng
  mathBonus: 5, // mức cộng tối đa, khi đúng 40/40
  softFrom: 90,
});

const ability = (correct) => Math.log((correct + 0.5) / (100 - correct + 0.5));
const isCount = (value, max) => Number.isInteger(value) && value >= 0 && value <= max;

/** math: 0 đến 40, reading: 0 đến 20, science: 0 đến 40. Trả về số có 2 chữ số thập phân, null khi thiếu phần hoặc số câu không hợp lệ. */
export function estimateTsa({ math, reading, science }, curve = TSA_CURVE) {
  if (!isCount(math, 40) || !isCount(reading, 20) || !isCount(science, 40)) return null;
  const correct = math + reading + science;
  if (correct === 0) return 0;
  if (correct === 100) return 100;
  const bonus = math < curve.mathFrom ? 0 : (curve.mathBonus * (math - curve.mathFrom + 1)) / (40 - curve.mathFrom + 1);
  const raw = curve.mean + curve.slope * (ability(correct) - ability(curve.middle)) + bonus;
  const room = 100 - curve.softFrom;
  const score = raw <= curve.softFrom ? raw : curve.softFrom + room * (1 - Math.exp(-(raw - curve.softFrom) / room));
  return Math.round(Math.min(Math.max(score, 0), 99.99) * 100) / 100;
}

/** "68,77" */
export const showTsa = (score) => score.toFixed(2).replace('.', ',');

/** Cao hơn khoảng bao nhiêu phần trăm thí sinh thi thật năm 2026, từ 1 đến 99. */
export function tsaRank(score, { mean, deviation } = TSA_CURVE) {
  const z = (score - mean) / deviation;
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const tail = 0.3989422804 * Math.exp((-z * z) / 2) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return Math.min(Math.max(Math.round((z > 0 ? 1 - tail : tail) * 100), 1), 99);
}
