export function normalizeEmergencyPhone(value: string): string {
  const compact = value.trim().replace(/[\s().-]/g, "");
  return compact.startsWith("00") ? "+" + compact.slice(2) : compact;
}

export function isValidEmergencyPhone(value: string): boolean {
  return /^\+?[0-9]{9,15}$/.test(normalizeEmergencyPhone(value));
}
