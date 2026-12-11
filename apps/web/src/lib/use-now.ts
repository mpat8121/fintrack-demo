import { useEffect, useState } from 'react';

/** Current time, re-rendered every `intervalMs`, so "for 7 min" labels keep ticking between polls. */
export function useNow(intervalMs = 15_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
