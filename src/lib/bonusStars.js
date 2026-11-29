export function getBonusStarWeight(skema = {}) {
  const raw = skema?.bonusStarWeight;
  if (raw === undefined || raw === null || raw === "") return 1;
  const num = Number(raw);
  return !isNaN(num) && num >= 0 ? num : 1;
}

export function getStudentTotalStarsCount(nilaiObj = {}) {
  if (!nilaiObj) return 0;
  let stars = 0;
  Object.keys(nilaiObj).forEach((k) => {
    if (k.endsWith("_bonus")) {
      stars += Number(nilaiObj[k]?.poin) || 0;
    }
  });
  return Math.max(0, Math.floor(stars));
}

export function getStudentBonusFinalPoints(nilaiObj = {}, skema = {}) {
  if (!skema?.enableBonusStars || skema?.bonusStarsAddToFinal === false) {
    return 0;
  }
  const stars = getStudentTotalStarsCount(nilaiObj);
  const weight = getBonusStarWeight(skema);
  return Number((stars * weight).toFixed(2));
}
