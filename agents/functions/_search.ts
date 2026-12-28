import type { TalkPin } from '../../app/assets/js/globe/talksData';

interface SearchError {
  error: string;
  code: 'INVALID_INPUT';
  retryable: true;
}

interface SearchPage {
  page: number;
  page_size: number;
  total_count: number;
  results: Pick<TalkPin, 'title' | 'event' | 'city' | 'country' | 'month' | 'year' | 'url'>[];
  hint?: string;
}

function invalid(error: string): SearchError {
  return { error, code: 'INVALID_INPUT', retryable: true };
}

function normalize(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function searchTalks(talks: readonly TalkPin[], input: unknown): SearchError | SearchPage {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => key !== 'query' && key !== 'page')) {
    return invalid('Supply only query and page, or an empty object.');
  }
  const { query = '', page = 1 }: { query?: unknown; page?: unknown } = input;
  if (typeof query !== 'string' || query.length > 120 ||
      typeof page !== 'number' || !Number.isSafeInteger(page) || page < 1) {
    return invalid('Use up to 120 characters and a positive page number.');
  }

  const words = normalize(query.trim()).split(/\s+/);
  const matches = talks.filter(({ title, event, city, country, month, year }) => {
    const entry = normalize([title, event, city, country, month, year].join(' '));
    return words.every(word => entry.includes(word));
  });
  const pageSize = 3;
  const start = (page - 1) * pageSize;
  const results = matches.slice(start, start + pageSize).map(({ title, event, city, country, month, year, url }) =>
    ({ title, event, city, country, month, year, url }));
  return {
    page, page_size: pageSize, total_count: matches.length, results,
    hint: !matches.length ? 'Try fewer words.' : !results.length ? 'Try the first page.' : undefined,
  };
}
