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
      expect(formatPublishedDate('2026-12-09T00:01:00')).toMatch(/Dec 9, 2026/);
      expect(formatPublishedDate('2026-12-08 18:00:35')).toMatch(/Dec 8, 2026/);
      expect(formatPublishedDate('invalid-date')).toBe('');
      expect(formatPublishedDate('2026-02-31T12:00:00')).toBe('');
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
                        medium: { width: 300, source_url: 'https://blog.fellyph.com.br/300.webp' },
                        large: { width: 1024, source_url: 'https://bad.test/ img,other' },
                        full: { width: 1200, source_url: 'javascript:alert(1)' },
                        medium_large: {
                          width: 768,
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
          thumbnailSrcSet: 'https://blog.fellyph.com.br/300.webp 300w, https://blog.fellyph.com.br/768.webp 768w',
          excerpt: 'Testing concurrent writes.',
        },
      ]);
    });

    it('prefers WebP per width and falls back when a variant is unsafe or missing', async () => {
      const sizes = {
        medium: {
          width: 300, source_url: 'https://example.com/small.png',
          sources: { 'image/webp': { source_url: 'javascript:invalid' } },
        },
        medium_large: {
          width: 768, source_url: 'https://example.com/large.png',
          sources: { 'image/webp': { source_url: 'https://example.com/large.webp' } },
        },
      };
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => [{
          id: 1, title: { rendered: 'Post' }, link: 'https://example.com/',
          _embedded: { 'wp:featuredmedia': [{ media_details: { sizes } }] },
        }],
      });
      const [post] = await fetchBlogPosts();
      expect(post.thumbnailUrl).toBe('https://example.com/large.webp');
      expect(post.thumbnailSrcSet).toBe('https://example.com/small.png 300w, https://example.com/large.webp 768w');
    });

    it('skips invalid blog entries without losing the next usable post', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => [
          null,
          { id: 8, link: ['https://example.com/'], title: { rendered: 'Bad URL' } },
          { id: 9, link: 'https://example.com/', title: { rendered: {} } },
          { id: 10, link: 'https://example.com/valid', title: { rendered: 'Post' }, date: 42 },
        ],
      });

      await expect(fetchBlogPosts()).resolves.toMatchObject([
        { id: 'blog-10', title: 'Post', publishedAt: '', thumbnailAlt: '' },
      ]);
    });

    it('applies the card limit after filtering unusable posts', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => [null, ...[1, 2, 3].map(id => ({
          id, link: `https://example.com/${id}`, title: { rendered: `Post ${id}` },
        }))],
      });

      const posts = await fetchBlogPosts(undefined, 2);
      expect(posts.map(post => post.id)).toEqual(['blog-1', 'blog-2']);
    });

    it('distinguishes an API error object from a successful empty blog', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ code: 'rest_invalid_param' }),
      });
      await expect(fetchBlogPosts()).rejects.toThrow('Invalid blog response');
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
          thumbnailAlt: '',
        },
      ]);
    });

    it('preserves valid videos when neighboring entries are malformed', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          status: 'ok',
          items: [
            null,
            { title: ['Invalid title'], link: 'https://example.org/' },
            { title: 'Invalid URL', link: ['https://example.org/'] },
            { title: 'Video', link: 'https://example.org/video', pubDate: 42, thumbnail: {} },
          ],
        }),
      });
      await expect(fetchYouTubeVideos()).resolves.toMatchObject([
        { title: 'Video', publishedAt: '', thumbnailUrl: undefined },
      ]);
    });

    it('limits valid videos even when the provider returns more results', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          status: 'ok',
          items: [
            { title: '', link: 'https://example.org/missing' },
            { title: 'First', link: 'https://example.org/1' },
            { title: 'Second', link: 'https://example.org/2' },
          ],
        }),
      });
      await expect(fetchYouTubeVideos(undefined, 1)).resolves.toMatchObject([{ title: 'First' }]);
    });

    it('reports the HTTP status when the channel is rate limited', async () => {
      global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 429 });
      await expect(fetchYouTubeVideos()).rejects.toThrow('YouTube feed HTTP error: 429');
    });

    it('treats a failed RSS2JSON status as an error even on HTTP 200', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ status: 'error', items: [] }),
      }) as unknown as typeof fetch;

      await expect(fetchYouTubeVideos()).rejects.toThrow();
    });

    it('returns an empty list for a successful, empty channel', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ status: 'ok', items: [] }),
      });
      await expect(fetchYouTubeVideos()).resolves.toEqual([]);
    });
  });
});
