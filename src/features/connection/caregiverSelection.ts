// UI helpers only. The server remains the authority for connection and invite validity.
export function parseRequestedUid(value: string | string[] | undefined): string {
  // An ambiguous parameter must not become an unscoped request.
  return typeof value === "string" ? value : value === undefined ? "" : value.length === 1 ? value[0] : "\u0000invalid-target";
}
export function selectRequestedConnection<T extends {familyUid: string; seniorUid: string; status: string}>(items: readonly T[] | null, familyUid: string, seniorUid: string): T | undefined {
  if (!seniorUid) return undefined;
  return items?.find(item => item.familyUid === familyUid && item.seniorUid === seniorUid && item.status === "connected");
}
export function invitePresentation(status: string | null, createdAt: number | null, now: number, ttl: number): { state: "none" | "active" | "expired" | "used" | "revoked" | "unknown"; remainingMs: number } {
  if (status === null) return {state:"none",remainingMs:0};
  if (status === "used" || status === "revoked") return {state:status,remainingMs:0};
  if (status !== "active" || createdAt === null || !Number.isFinite(createdAt) || createdAt <= 0 || createdAt > now || !Number.isFinite(now) || !Number.isFinite(ttl) || ttl <= 0) return {state:"unknown",remainingMs:0};
  const remainingMs = Math.max(0, createdAt + ttl - now);
  return {state:remainingMs > 0 ? "active" : "expired",remainingMs};
}

// Binding a press is pure; read the clock only when the native button is pressed.
export function bindInvitePress(action: (copy: boolean, pressedAt: number) => void, copy: boolean, clock: () => number = Date.now): () => void {
  return () => action(copy, clock());
}
