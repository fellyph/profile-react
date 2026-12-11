import renderer, { act } from 'react-test-renderer';
import App from '../app';
import { BLOG_POSTS_URL, YOUTUBE_FEED_URL } from '../feeds/feedClients';

describe('App Component', () => {
  const originalFetch = global.fetch;

  const mockBlogPayload = [
    {
      id: 101,
      date: '2026-12-09T16:49:00',
      link: 'https://blog.fellyph.com.br/post-one/',
      title: { rendered: 'Blog Post One' },
      excerpt: { rendered: '<p>Summary one</p>' },
      _embedded: {
        'wp:featuredmedia': [
          { source_url: 'https://blog.fellyph.com.br/one.webp' },
        ],
      },
    },
  ];

  const mockYouTubePayload = {
    status: 'ok',
    items: [
      {
        guid: 'yt:video:abc123',
        title: 'YouTube Video One',
        link: 'https://www.youtube.com/watch?v=abc123',
        pubDate: '2026-12-08 18:00:35',
        thumbnail: 'https://i2.ytimg.com/vi/abc123/hqdefault.jpg',
      },
    ],
  };

  const mockFetchResponses = (
    blogResponse: () => Promise<unknown>,
    youtubeResponse: () => Promise<unknown>
  ) => {
    const fetchMock = jest.fn((url: string) => {
      if (url === BLOG_POSTS_URL) {
        return blogResponse();
      }
      if (url === YOUTUBE_FEED_URL) {
        return youtubeResponse();
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });
    global.fetch = fetchMock as unknown as typeof fetch;
    return fetchMock;
  };

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('fetches both blog posts and YouTube videos in parallel and renders cards', async () => {
    const fetchMock = mockFetchResponses(
      () =>
        Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve(mockBlogPayload),
        }),
      () =>
        Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve(mockYouTubePayload),
        })
    );

    let component: renderer.ReactTestRenderer;
    await act(async () => {
      component = renderer.create(<App />);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledWith(
      BLOG_POSTS_URL,
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
    expect(fetchMock).toHaveBeenCalledWith(
      YOUTUBE_FEED_URL,
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );

    const cardLinks = component!.root.findAllByProps({ className: 'card-link' });
    expect(cardLinks).toHaveLength(2);
    expect(cardLinks[0].props.href).toBe('https://blog.fellyph.com.br/post-one/');
    expect(cardLinks[1].props.href).toBe(
      'https://www.youtube.com/watch?v=abc123'
    );
  });

  it('renders blog posts even if the YouTube feed fails', async () => {
    const consoleError = jest
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    mockFetchResponses(
      () =>
        Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve(mockBlogPayload),
        }),
      () => Promise.reject(new Error('YouTube unavailable'))
    );

    let component: renderer.ReactTestRenderer;
    await act(async () => {
      component = renderer.create(<App />);
      await Promise.resolve();
      await Promise.resolve();
    });

    const cardLinks = component!.root.findAllByProps({ className: 'card-link' });
    expect(cardLinks).toHaveLength(1);
    expect(cardLinks[0].props.href).toBe('https://blog.fellyph.com.br/post-one/');
    expect(consoleError).toHaveBeenCalledTimes(1);
  });

  it('aborts in-flight requests on unmount without logging errors', async () => {
    const consoleError = jest
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    const signals: AbortSignal[] = [];

    const fetchMock = jest.fn(
      (_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          const signal = init?.signal;
          if (signal) {
            signals.push(signal);
            signal.addEventListener('abort', () => {
              const abortError = new Error('Aborted');
              abortError.name = 'AbortError';
              reject(abortError);
            });
          }
        })
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    let component: renderer.ReactTestRenderer;
    act(() => {
      component = renderer.create(<App />);
    });

    await act(async () => {
      component!.unmount();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(signals).toHaveLength(2);
    expect(signals.every((s) => s.aborted)).toBe(true);
    expect(consoleError).not.toHaveBeenCalled();
  });
});
