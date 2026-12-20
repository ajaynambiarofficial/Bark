export function sheetAmount(value: string): number | null {
  const text = value.trim();
  if (!text) return null;
  const numericText = text.replace(/[^\d.-]/g, "");
  if (!numericText || !/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(numericText)) return null;
  const parsed = Number(numericText);
  return Number.isFinite(parsed) ? parsed : null;
}
