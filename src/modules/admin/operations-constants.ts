/** Tarif standar upah / fee wasit per jam bertugas (Rp 30.000 / 1 jam). */
export const REFEREE_FEE_PER_HOUR = 30_000;

/** Menghitung upah wasit dalam Rupiah dari total jam bertugas (dibulatkan ke Rupiah terdekat). */
export function computeRefereeFee(
  hours: number,
  feePerHour: number = REFEREE_FEE_PER_HOUR,
): number {
  return Math.round(Math.max(0, hours) * feePerHour);
}
