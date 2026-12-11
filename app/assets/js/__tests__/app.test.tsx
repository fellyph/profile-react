import renderer, { act } from 'react-test-renderer';
import App from '../app';
import { Job } from '../types';

jest.mock('../portfolio/portfolioList', () => {
  return function MockPortfolioList(props: { jobs: Job[] }) {
    return (
      <div data-testid="mock-portfolio-list" data-jobs={JSON.stringify(props.jobs)} />
    );
  };
});

const PORTFOLIO_ENDPOINT = 'https://blog.fellyph.com.br/wp-json/wp/v2/portfolio';

const createMockResponse = (data: Job[], ok = true, status = 200) =>
  ({
    ok,
    status,
    json: jest.fn().mockResolvedValue(data),
  }) as unknown as Response;

describe('App Component', () => {
  const mockPortfolioData: Job[] = [
    {
      id: 1,
      title: { rendered: 'Project One' },
      content: { rendered: '<p>Description one</p>' },
      thumbnail_url: 'https://example.com/thumb1.jpg',
    },
    {
      id: 2,
      title: { rendered: 'Project Two' },
      content: { rendered: '<p>Description two</p>' },
      thumbnail_url: 'https://example.com/thumb2.jpg',
    },
  ];

  let originalFetch: typeof global.fetch;
  let mockFetch: jest.Mock;

  beforeEach(() => {
    originalFetch = global.fetch;
    mockFetch = jest.fn(() => Promise.resolve(createMockResponse(mockPortfolioData)));
    global.fetch = mockFetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('should render without crashing', () => {
    let component: renderer.ReactTestRenderer;
    act(() => {
      component = renderer.create(<App />);
    });
    const tree = component!.toJSON();
    expect(tree).not.toBeNull();
    act(() => {
      component!.unmount();
    });
  });

  it('should initialize with empty jobs array', () => {
    let component: renderer.ReactTestRenderer;
    act(() => {
      component = renderer.create(<App />);
    });
    const tree = component!.toJSON() as renderer.ReactTestRendererJSON;

    const passedJobs = JSON.parse(tree.props['data-jobs']);
    expect(passedJobs).toEqual([]);
    act(() => {
      component!.unmount();
    });
  });

  it('should fetch portfolio data on mount', () => {
    let component: renderer.ReactTestRenderer;
    act(() => {
      component = renderer.create(<App />);
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith(PORTFOLIO_ENDPOINT, {
      signal: expect.any(AbortSignal),
    });
    act(() => {
      component!.unmount();
    });
  });

  it('should render PortfolioList component', () => {
    let component: renderer.ReactTestRenderer;
    act(() => {
      component = renderer.create(<App />);
    });
    const tree = component!.toJSON() as renderer.ReactTestRendererJSON;

    expect(tree.props['data-testid']).toBe('mock-portfolio-list');
    act(() => {
      component!.unmount();
    });
  });

  it('should update with fetched data', async () => {
    let component: renderer.ReactTestRenderer;
    await act(async () => {
      component = renderer.create(<App />);
    });

    const tree = component!.toJSON() as renderer.ReactTestRendererJSON;
    const passedJobs = JSON.parse(tree.props['data-jobs']);
    expect(passedJobs).toEqual(mockPortfolioData);
  });

  it('should handle network errors gracefully', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockFetch.mockImplementation(() => Promise.reject(new Error('Network error')));

    let component: renderer.ReactTestRenderer;
    await act(async () => {
      component = renderer.create(<App />);
    });

    const tree = component!.toJSON() as renderer.ReactTestRendererJSON;
    const passedJobs = JSON.parse(tree.props['data-jobs']);
    expect(passedJobs).toEqual([]);
    expect(consoleError).toHaveBeenCalledTimes(1);
  });

  it('should handle non-OK HTTP responses gracefully', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockFetch.mockImplementation(() =>
      Promise.resolve(createMockResponse([], false, 404))
    );

    let component: renderer.ReactTestRenderer;
    await act(async () => {
      component = renderer.create(<App />);
    });

    const tree = component!.toJSON() as renderer.ReactTestRendererJSON;
    const passedJobs = JSON.parse(tree.props['data-jobs']);
    expect(passedJobs).toEqual([]);
    expect(consoleError).toHaveBeenCalledTimes(1);
  });

  it('should handle empty API response', async () => {
    mockFetch.mockImplementation(() => Promise.resolve(createMockResponse([])));

    let component: renderer.ReactTestRenderer;
    await act(async () => {
      component = renderer.create(<App />);
    });

    const tree = component!.toJSON() as renderer.ReactTestRendererJSON;
    const passedJobs = JSON.parse(tree.props['data-jobs']);
    expect(passedJobs).toEqual([]);
  });

  it('should abort in-flight fetch on unmount without logging an error', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    let capturedSignal: AbortSignal | undefined;

    mockFetch.mockImplementation((_url: string, options?: RequestInit) => {
      capturedSignal = options?.signal ?? undefined;
      return new Promise((_resolve, reject) => {
        capturedSignal?.addEventListener('abort', () => {
          const abortError = new Error('The operation was aborted.');
          abortError.name = 'AbortError';
          reject(abortError);
        });
      });
    });

    let component: renderer.ReactTestRenderer;
    act(() => {
      component = renderer.create(<App />);
    });

    expect(capturedSignal).toBeDefined();
    expect(capturedSignal!.aborted).toBe(false);

    await act(async () => {
      component!.unmount();
    });

    expect(capturedSignal!.aborted).toBe(true);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('should match snapshot with initial state', () => {
    let component: renderer.ReactTestRenderer;
    act(() => {
      component = renderer.create(<App />);
    });
    const tree = component!.toJSON();
    expect(tree).toMatchSnapshot();
    act(() => {
      component!.unmount();
    });
  });
});

describe('App Component - API Integration', () => {
  let originalFetch: typeof global.fetch;
  let mockFetch: jest.Mock;

  beforeEach(() => {
    originalFetch = global.fetch;
    mockFetch = jest.fn(() => Promise.resolve(createMockResponse([])));
    global.fetch = mockFetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('should call correct endpoint', () => {
    let component: renderer.ReactTestRenderer;
    act(() => {
      component = renderer.create(<App />);
    });

    expect(mockFetch).toHaveBeenCalledWith(PORTFOLIO_ENDPOINT, {
      signal: expect.any(AbortSignal),
    });
    act(() => {
      component!.unmount();
    });
  });

  it('should only make one API call on mount', () => {
    let component: renderer.ReactTestRenderer;
    act(() => {
      component = renderer.create(<App />);
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    act(() => {
      component!.unmount();
    });
  });
});
