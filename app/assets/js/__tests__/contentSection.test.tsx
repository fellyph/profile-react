import renderer, { act } from 'react-test-renderer';
import ContentSection from '../feeds/contentSection';
import { FeedItem } from '../feeds/feedClients';

describe('ContentSection Component', () => {
  const sampleItems: FeedItem[] = [
    {
      id: 'blog-1',
      kind: 'blog',
      title: 'Modern CSS Nesting',
      url: 'https://blog.fellyph.com.br/css-nesting/',
      publishedAt: '2026-12-09T16:49:00',
      thumbnailUrl: 'https://blog.fellyph.com.br/thumb.webp',
      thumbnailAlt: 'CSS Nesting diagram',
      excerpt: 'How native CSS replaces Sass variables and nesting.',
    },
  ];

  it('renders loading status while fetching', () => {
    let component: renderer.ReactTestRenderer;
    act(() => {
      component = renderer.create(
        <ContentSection
          title="Latest Blog Posts"
          moreHref="https://blog.fellyph.com.br/"
          moreLabel="Visit blog"
          load={() => new Promise(() => {})}
          emptyMessage="No posts."
        />
      );
    });

    const status = component!.root.findByProps({ role: 'status' });
    expect(status.children.join('')).toContain('Loading latest blog posts');
    act(() => component!.unmount());
  });

  it('marks the Portuguese posts so screen readers switch voice, but not the English date', async () => {
    let component!: renderer.ReactTestRenderer;
    await act(async () => {
      component = renderer.create(
        <ContentSection
          title="Posts"
          moreHref="https://blog.fellyph.com.br/"
          moreLabel="Visit blog"
          load={async () => sampleItems}
          emptyMessage="No posts."
        />
      );
    });
    expect(component.root.findAllByType('article')[0].props.lang).toBe('pt-BR');
    expect(component.root.findAllByType('time')[0].props.lang).toBe('en');
    act(() => component.unmount());
  });

  it('ignores a late response from a previous feed after switching sources', async () => {
    const props = {
      title: 'Posts',
      moreHref: 'https://blog.fellyph.com.br/',
      moreLabel: 'Visit blog',
      emptyMessage: 'No posts.',
    };
    let resolveOld!: (items: FeedItem[]) => void;
    const pending = new Promise<FeedItem[]>(resolve => { resolveOld = resolve; });
    const first = jest.fn((_signal: AbortSignal) => pending);
    let component!: renderer.ReactTestRenderer;
    await act(async () => {
      component = renderer.create(<ContentSection {...props} load={first} />);
    });
    await act(async () => {
      component.update(<ContentSection {...props} load={async () => []} />);
    });
    expect(first.mock.calls[0][0].aborted).toBe(true);
    await act(async () => { resolveOld(sampleItems); });
    expect(component.root.findByType('p').children).toEqual(['No posts.']);
    expect(component.root.findAllByType('article')).toHaveLength(0);
    act(() => component.unmount());
  });

  it('renders fallback message and external link on error', async () => {
    const logError = jest.spyOn(console, 'error').mockImplementation(() => {});
    let component: renderer.ReactTestRenderer;
    await act(async () => {
      component = renderer.create(
        <ContentSection
          title="Latest YouTube Videos"
          moreHref="https://www.youtube.com/@FellyphCintra"
          moreLabel="Visit channel"
          load={() => Promise.reject(new Error('Network failure'))}
          emptyMessage="No videos."
        />
      );
    });

    logError.mockRestore();
    const links = component!.root.findAllByType('a');
    expect(links).toHaveLength(1);
    expect(links[0].props.href).toBe('https://www.youtube.com/@FellyphCintra');
  });

  it('renders cards with lazy images, stretched card links, excerpts, and dates', async () => {
    let component: renderer.ReactTestRenderer;
    await act(async () => {
      component = renderer.create(
        <ContentSection
          title="Latest Blog Posts"
          moreHref="https://blog.fellyph.com.br/"
          moreLabel="Visit blog"
          load={async () => sampleItems}
          emptyMessage="No posts."
        />
      );
    });

    const root = component!.root;
    const img = root.findByType('img');
    const cardLink = root.findByProps({ className: 'card-link' });
    const time = root.findByType('time');

    expect(img.props.src).toBe('https://blog.fellyph.com.br/thumb.webp');
    expect(img.props.loading).toBe('lazy');
    expect(img.props.decoding).toBe('async');
    expect(cardLink.props.href).toBe('https://blog.fellyph.com.br/css-nesting/');
    expect(cardLink.props.rel).toBe('noopener noreferrer');
    expect(time.props.dateTime).toBe('2026-12-09T16:49:00');
  });
});
