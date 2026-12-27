import type { TalkPin } from '../../app/assets/js/globe/talksData';

function normalize(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function searchTalks(talks: TalkPin[], input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => key !== 'query' && key !== 'page')) {
    return { error: 'Supply only query and page, or an empty object.', code: 'INVALID_INPUT', retryable: true };
  }
  const { query = '', page = 1 } = input as Record<string, unknown>;
  if (typeof query !== 'string' || query.length > 120 ||
      typeof page !== 'number' || !Number.isSafeInteger(page) || page < 1) {
    return { error: 'Use up to 120 characters and a positive page number.', code: 'INVALID_INPUT', retryable: true };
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
