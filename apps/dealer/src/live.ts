/** "Someone else just saved something": screens that keep their own copy of the data listen here and reload. */
const subs = new Set<() => void>();
export const onLive = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const emitLive = () => subs.forEach((f) => { try { f(); } catch { /* ignore */ } });
