export type FeedItemKind = 'blog' | 'youtube';

export interface FeedItem {
  id: string;
  kind: FeedItemKind;
  title: string;
  url: string;
  publishedAt: string;
  thumbnailUrl?: string;
  thumbnailAlt: string;
  excerpt?: string;
}

export const BLOG_POSTS_URL =
  'https://blog.fellyph.com.br/wp-json/wp/v2/posts?per_page=6&_embed=wp:featuredmedia&_fields=id,date,link,title,excerpt,_links,_embedded';

export const YOUTUBE_CHANNEL_ID = 'UCPaufJocHYVHj44iwXG95PA';
export const YOUTUBE_CHANNEL_URL = 'https://www.youtube.com/@FellyphCintra';
export const BLOG_HOME_URL = 'https://blog.fellyph.com.br/';

export const YOUTUBE_FEED_URL = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(
  `https://www.youtube.com/feeds/videos.xml?channel_id=${YOUTUBE_CHANNEL_ID}`
)}`;

interface WpMediaSize {
  source_url?: string;
}

interface WpFeaturedMedia {
  source_url?: string;
  alt_text?: string;
  media_details?: {
    sizes?: {
      medium_large?: WpMediaSize;
      medium?: WpMediaSize;
    };
  };
}

interface WpPostResponse {
  id: number;
  date: string;
  link: string;
  title?: { rendered?: string };
  excerpt?: { rendered?: string };
  _embedded?: {
    'wp:featuredmedia'?: WpFeaturedMedia[];
  };
}

interface Rss2JsonItem {
  guid?: string;
  title?: string;
  link?: string;
  pubDate?: string;
  thumbnail?: string;
}

interface Rss2JsonResponse {
  status?: string;
  items?: Rss2JsonItem[];
}

export function htmlToPlainText(html: string): string {
  if (!html) {
    return '';
  }

  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim();
  }

  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

export function isSafeHttpUrl(url: string | undefined): url is string {
  if (!url) {
    return false;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function formatPublishedDate(dateStr: string): string {
  if (!dateStr) {
    return '';
  }
  const normalized = dateStr.includes('T')
    ? dateStr
    : dateStr.replace(' ', 'T') + 'Z';
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export async function fetchBlogPosts(
  signal?: AbortSignal,
  limit = 6
): Promise<FeedItem[]> {
  const response = await fetch(BLOG_POSTS_URL, { signal });
  if (!response.ok) {
    throw new Error(`Blog API HTTP error: ${response.status}`);
  }

  const data = (await response.json()) as WpPostResponse[];
  if (!Array.isArray(data)) {
    return [];
  }

  return data.slice(0, limit).reduce<FeedItem[]>((items, post) => {
    if (!isSafeHttpUrl(post.link)) {
      return items;
    }
    const title = htmlToPlainText(post.title?.rendered ?? '');
    if (!title) {
      return items;
    }

    const media = post._embedded?.['wp:featuredmedia']?.[0];
    const candidateThumb =
      media?.media_details?.sizes?.medium_large?.source_url ??
      media?.media_details?.sizes?.medium?.source_url ??
      media?.source_url;
    const thumbnailUrl = isSafeHttpUrl(candidateThumb)
      ? candidateThumb
      : undefined;
    const thumbnailAlt = htmlToPlainText(media?.alt_text ?? '') || title;
    const excerpt = htmlToPlainText(post.excerpt?.rendered ?? '') || undefined;

    items.push({
      id: `blog-${post.id}`,
      kind: 'blog',
      title,
      url: post.link,
      publishedAt: post.date ?? '',
      thumbnailUrl,
      thumbnailAlt,
      excerpt,
    });
    return items;
  }, []);
}

export async function fetchYouTubeVideos(
  signal?: AbortSignal,
  limit = 6
): Promise<FeedItem[]> {
  const response = await fetch(YOUTUBE_FEED_URL, { signal });
  if (!response.ok) {
    throw new Error(`YouTube feed HTTP error: ${response.status}`);
  }

  const data = (await response.json()) as Rss2JsonResponse;
  if (data.status !== 'ok' || !Array.isArray(data.items)) {
    return [];
  }

  return data.items.slice(0, limit).reduce<FeedItem[]>((items, entry, index) => {
    if (!isSafeHttpUrl(entry.link)) {
      return items;
    }
    const title = htmlToPlainText(entry.title ?? '');
    if (!title) {
      return items;
    }

    const thumbnailUrl = isSafeHttpUrl(entry.thumbnail)
      ? entry.thumbnail
      : undefined;

    items.push({
      id: entry.guid || `yt-${index}`,
      kind: 'youtube',
      title,
      url: entry.link,
      publishedAt: entry.pubDate ?? '',
      thumbnailUrl,
      thumbnailAlt: title,
    });
    return items;
  }, []);
}
