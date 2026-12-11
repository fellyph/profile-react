import { useEffect, useState } from 'react';
import type { FeedItem } from './feedClients';

export type FeedLoader = (signal: AbortSignal) => Promise<FeedItem[]>;

type FeedState =
  | { status: 'loading' }
  | { status: 'ready'; items: FeedItem[] }
  | { status: 'error' };

const REQUEST_TIMEOUT_MS = 10_000;
const LOADING: FeedState = { status: 'loading' };

export function useFeed(load: FeedLoader): FeedState {
  const [feed, setFeed] = useState<FeedState>(LOADING);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setFeed(LOADING);

    const timeout = window.setTimeout(() => {
      controller.abort();
      setFeed({ status: 'error' });
    }, REQUEST_TIMEOUT_MS);

    async function request() {
      try {
        const items = await load(signal);
        if (!signal.aborted) {
          setFeed({ status: 'ready', items });
        }
      } catch (error) {
        if (!signal.aborted) {
          console.error('Failed to fetch feed:', error);
          setFeed({ status: 'error' });
        }
      } finally {
        window.clearTimeout(timeout);
      }
    }

    void request();
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [load]);

  return feed;
}
