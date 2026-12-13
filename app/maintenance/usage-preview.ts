// Match the two-decimal precision used by the maintenance status calculation.
export function usagePreview(target: number | null, current: number | null, alert: string) {
  if (target == null || !Number.isFinite(target) || target < 0) return null;
  const difference = (value: number) => Math.round((target - value) * 100) / 100;
  const lead = Number(alert);
  return {
    remaining: current == null ? null : difference(current),
    reminder: alert.trim() && Number.isFinite(lead) && lead >= 0 ? difference(lead) : null,
  };
}
