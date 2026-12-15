export type FeedItemKind = 'blog' | 'youtube';

export interface FeedItem {
  id: string;
  kind: FeedItemKind;
  title: string;
  url: string;
  publishedAt: string;
  thumbnailUrl?: string;
  thumbnailAlt: string;
  thumbnailSrcSet?: string;
  excerpt?: string;
}

export const FEED_LIMIT = 6;
export const WORDPRESS_POSTS_URL =
  `https://blog.fellyph.com.br/wp-json/wp/v2/posts?per_page=${FEED_LIMIT}&_embed=wp:featuredmedia&_fields=id,date,link,title,excerpt,_links,_embedded`;

// The production Worker reads this public feed without a cross-origin browser request.
export const BLOG_POSTS_URL = process.env.NODE_ENV === 'production' ? '/blog-posts' : WORDPRESS_POSTS_URL;

export const YOUTUBE_CHANNEL_ID = 'UCPaufJocHYVHj44iwXG95PA';
export const YOUTUBE_CHANNEL_URL = 'https://www.youtube.com/@FellyphCintra';
export const BLOG_HOME_URL = 'https://blog.fellyph.com.br/';

export const YOUTUBE_FEED_URL = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(
  `https://www.youtube.com/feeds/videos.xml?channel_id=${YOUTUBE_CHANNEL_ID}`
)}`;

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function htmlToPlainText(html: unknown): string {
  if (typeof html !== 'string' || !html) {
    return '';
  }

  let text = html;
  if (/[<&]/.test(html)) {
    text = typeof DOMParser !== 'undefined'
      ? new DOMParser().parseFromString(html, 'text/html').body.textContent ?? ''
      : html.replace(/<[^>]*>/g, ' ');
  }
  return text.replace(/\s+/g, ' ').trim();
}

export function isSafeHttpUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !url) {
    return false;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

let dateFormatter: Intl.DateTimeFormat | undefined;

export function formatPublishedDate(dateStr: string): string {
  const day = dateStr.slice(0, 10);
  const date = new Date(day);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day) {
    return '';
  }
  dateFormatter ??= new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  return dateFormatter.format(date);
}

function thumbnailSource(size: unknown) {
  const { sources, source_url } = record(size);
  const webp = record(record(sources)['image/webp']).source_url;
  return [webp, source_url].find((url): url is string => isSafeHttpUrl(url) && !/[\s,]/.test(url));
}

function featuredImage(post: Record<string, unknown>) {
  const images = record(post._embedded)['wp:featuredmedia'];
  const media = record(Array.isArray(images) ? images[0] : undefined);
  const details = record(media.media_details);
  const sizes = record(details.sizes);
  const candidates = new Map<number, string>();
  // Use proportional WordPress sizes, skipping cropped thumbnails and invalid descriptors.
  for (const size of [sizes.medium, sizes.medium_large, sizes.large, sizes.full]) {
    const { width } = record(size);
    if (typeof width !== 'number' || !Number.isSafeInteger(width) || width <= 0) continue;
    const url = thumbnailSource(size);
    if (url) candidates.set(width, url);
  }
  return {
    thumbnailUrl: [
      thumbnailSource(sizes.medium_large),
      thumbnailSource(sizes.medium),
      media.source_url,
    ].find(isSafeHttpUrl),
    thumbnailSrcSet: candidates.size > 1
      ? Array.from(candidates, ([width, url]) => `${url} ${width}w`).join(', ')
      : undefined,
    thumbnailAlt: htmlToPlainText(media.alt_text),
  };
}

export async function fetchBlogPosts(
  signal?: AbortSignal,
  limit = FEED_LIMIT
): Promise<FeedItem[]> {
  let response = await fetch(BLOG_POSTS_URL, { signal });
  // A plain static server has no Worker route. Preserve the direct feed there.
  if (BLOG_POSTS_URL !== WORDPRESS_POSTS_URL && response.status === 404) {
    response = await fetch(WORDPRESS_POSTS_URL, { signal });
  }
  if (!response.ok) {
    throw new Error(`Blog API HTTP error: ${response.status}`);
  }
  const data: unknown = await response.json();
  if (!Array.isArray(data)) {
    throw new Error('Invalid blog response');
  }

  const items: FeedItem[] = [];
  for (const raw of data) {
    if (items.length >= limit) break;

    const post = record(raw);
    if (typeof post.id !== 'number' || !isSafeHttpUrl(post.link)) continue;
    const title = htmlToPlainText(record(post.title).rendered);
    if (!title) continue;

    const image = featuredImage(post);
    items.push({
      id: `blog-${post.id}`,
      kind: 'blog',
      title,
      url: post.link,
      publishedAt: typeof post.date === 'string' ? post.date : '',
      ...image,
      thumbnailAlt: image.thumbnailAlt === title ? '' : image.thumbnailAlt,
      excerpt: htmlToPlainText(record(post.excerpt).rendered) || undefined,
    });
  }
  return items;
}

export async function fetchYouTubeVideos(
  signal?: AbortSignal,
  limit = FEED_LIMIT
): Promise<FeedItem[]> {
  const response = await fetch(YOUTUBE_FEED_URL, { signal });
  if (!response.ok) {
    throw new Error(`YouTube feed HTTP error: ${response.status}`);
  }
  const data = record(await response.json());
  if (data.status !== 'ok' || !Array.isArray(data.items)) {
    throw new Error('Invalid YouTube feed response');
  }

  const items: FeedItem[] = [];
  for (const raw of data.items) {
    if (items.length >= limit) break;

    const entry = record(raw);
    if (!isSafeHttpUrl(entry.link)) continue;
    const title = htmlToPlainText(entry.title);
    if (!title) continue;

    items.push({
      id: typeof entry.guid === 'string' && entry.guid ? entry.guid : entry.link,
      kind: 'youtube',
      title,
      url: entry.link,
      publishedAt: typeof entry.pubDate === 'string' ? entry.pubDate : '',
      thumbnailUrl: isSafeHttpUrl(entry.thumbnail) ? entry.thumbnail : undefined,
      thumbnailAlt: '',
    });
  }
  return items;
}
