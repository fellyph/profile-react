import {
  BLOG_POSTS_URL,
  YOUTUBE_FEED_URL,
  fetchBlogPosts,
  fetchYouTubeVideos,
  formatPublishedDate,
  htmlToPlainText,
  isSafeHttpUrl,
} from '../feeds/feedClients';

describe('feedClients', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  describe('htmlToPlainText & isSafeHttpUrl & formatPublishedDate', () => {
    it('strips HTML tags and decodes entities to plain text', () => {
      expect(
        htmlToPlainText('<p>Hello <strong>World</strong> &amp; AI&#8230;</p>')
      ).toBe('Hello World & AI…');
      expect(htmlToPlainText('')).toBe('');
    });

    it('accepts http/https URLs and rejects javascript or invalid URLs', () => {
      expect(isSafeHttpUrl('https://blog.fellyph.com.br/post/')).toBe(true);
      expect(isSafeHttpUrl('http://fellyph.com.br')).toBe(true);
      expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
      expect(isSafeHttpUrl('not-a-url')).toBe(false);
      expect(isSafeHttpUrl(undefined)).toBe(false);
    });

    it('formats ISO and RSS pubDate timestamps safely', () => {
      expect(formatPublishedDate('2026-12-09T16:49:00')).toMatch(/Dec 9, 2026/);
      expect(formatPublishedDate('2026-12-08 18:00:35')).toMatch(/Dec 8, 2026/);
      expect(formatPublishedDate('invalid-date')).toBe('');
    });
  });

  describe('fetchBlogPosts', () => {
    it('fetches and normalizes WordPress posts with medium_large thumbnails', async () => {
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve([
            {
              id: 16091,
              date: '2026-12-09T16:49:00',
              link: 'https://blog.fellyph.com.br/post-1/',
              title: { rendered: 'Formal <em>Verification</em> &amp; AI' },
              excerpt: { rendered: '<p>Testing concurrent writes.</p>' },
              _embedded: {
                'wp:featuredmedia': [
                  {
                    source_url: 'https://blog.fellyph.com.br/full.webp',
                    alt_text: 'Diagram',
                    media_details: {
                      sizes: {
                        medium_large: {
                          source_url: 'https://blog.fellyph.com.br/768.webp',
                        },
                      },
                    },
                  },
                ],
              },
            },
            {
              id: 2,
              date: '2026-12-08T10:00:00',
              link: 'javascript:alert(1)',
              title: { rendered: 'Unsafe link' },
            },
          ]),
      });
      global.fetch = mockFetch as unknown as typeof fetch;

      const controller = new AbortController();
      const posts = await fetchBlogPosts(controller.signal);

      expect(mockFetch).toHaveBeenCalledWith(BLOG_POSTS_URL, {
        signal: controller.signal,
      });
      expect(posts).toEqual([
        {
          id: 'blog-16091',
          kind: 'blog',
          title: 'Formal Verification & AI',
          url: 'https://blog.fellyph.com.br/post-1/',
          publishedAt: '2026-12-09T16:49:00',
          thumbnailUrl: 'https://blog.fellyph.com.br/768.webp',
          thumbnailAlt: 'Diagram',
          excerpt: 'Testing concurrent writes.',
        },
      ]);
    });

    it('throws on non-OK HTTP response', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 500,
      }) as unknown as typeof fetch;

      await expect(fetchBlogPosts()).rejects.toThrow('Blog API HTTP error: 500');
    });
  });

  describe('fetchYouTubeVideos', () => {
    it('fetches and normalizes YouTube videos from RSS2JSON feed', async () => {
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            status: 'ok',
            items: [
              {
                guid: 'yt:video:UWG5O9Iz4IQ',
                title: 'PainelWP #12',
                link: 'https://www.youtube.com/watch?v=UWG5O9Iz4IQ',
                pubDate: '2026-12-08 18:00:35',
                thumbnail: 'https://i2.ytimg.com/vi/UWG5O9Iz4IQ/hqdefault.jpg',
              },
            ],
          }),
      });
      global.fetch = mockFetch as unknown as typeof fetch;

      const videos = await fetchYouTubeVideos();

      expect(mockFetch).toHaveBeenCalledWith(YOUTUBE_FEED_URL, {
        signal: undefined,
      });
      expect(videos).toEqual([
        {
          id: 'yt:video:UWG5O9Iz4IQ',
          kind: 'youtube',
          title: 'PainelWP #12',
          url: 'https://www.youtube.com/watch?v=UWG5O9Iz4IQ',
          publishedAt: '2026-12-08 18:00:35',
          thumbnailUrl: 'https://i2.ytimg.com/vi/UWG5O9Iz4IQ/hqdefault.jpg',
          thumbnailAlt: 'PainelWP #12',
        },
      ]);
    });

    it('returns empty array when RSS2JSON status is not ok', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ status: 'error', items: [] }),
      }) as unknown as typeof fetch;

      await expect(fetchYouTubeVideos()).resolves.toEqual([]);
    });
  });
});
