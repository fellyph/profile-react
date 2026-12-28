import { useEffect, useEffectEvent, useState } from 'react';

/** Follows the visitor's motion preference. onReduce runs when it turns on during the visit. */
export function useReducedMotion(onReduce: () => void): boolean {
  const [query] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)'));
  const [reduced, setReduced] = useState(query.matches);

  const onChange = useEffectEvent(({ matches }: MediaQueryListEvent) => {
    setReduced(matches);
    if (matches) onReduce();
  });

  useEffect(() => {
    const listener = (event: MediaQueryListEvent) => onChange(event);
    query.addEventListener('change', listener);
    return () => query.removeEventListener('change', listener);
  }, [query]);

  return reduced;
}
