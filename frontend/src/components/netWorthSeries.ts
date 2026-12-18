export const NET_WORTH_SERIES_NAMES = {
  total: 'Total Net Worth',
  brokerage: 'Brokerage',
  fixedDeposit: 'Fixed Deposit',
  cash: 'Cash',
} as const;

export function collectCustomNames(
  points: Array<{ customByName: Record<string, number> }>,
): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const point of points) {
    for (const name of Object.keys(point.customByName)) {
      if (!seen.has(name)) {
        seen.add(name);
        names.push(name);
      }
    }
  }
  return names;
}
