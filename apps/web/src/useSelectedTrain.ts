/**
 * Selected train lives in the URL (?train=2026-12-09:1) so a view can be shared or
 * bookmarked: "look at this train" is a real operator workflow.
 */
import { useCallback, useSyncExternalStore } from 'react';
import type { TrainKey } from '@rail/shared';

const subscribe = (cb: () => void) => {
  window.addEventListener('popstate', cb);
  return () => window.removeEventListener('popstate', cb);
};
const read = () => new URLSearchParams(window.location.search).get('train') as TrainKey | null;

export function useSelectedTrain(): [TrainKey | null, (key: TrainKey | null) => void] {
  const selected = useSyncExternalStore(subscribe, read);
  const set = useCallback((key: TrainKey | null) => {
    const url = new URL(window.location.href);
    if (key) url.searchParams.set('train', key);
    else url.searchParams.delete('train');
    window.history.pushState(null, '', url);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, []);
  return [selected, set];
}
