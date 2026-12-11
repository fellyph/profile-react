import renderer, { act } from 'react-test-renderer';
import AsciiHero from '../hero/asciiHero';

describe('AsciiHero Component', () => {
  const originalMatchMedia = window.matchMedia;

  const mockMatchMedia = (reducedMotion: boolean) => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: jest.fn().mockImplementation((query: string) => ({
        matches: query.includes('prefers-reduced-motion') ? reducedMotion : false,
        media: query,
        onchange: null,
        addListener: jest.fn(),
        removeListener: jest.fn(),
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
        dispatchEvent: jest.fn(),
      })),
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockMatchMedia(false);
    jest
      .spyOn(HTMLMediaElement.prototype, 'play')
      .mockImplementation(() => Promise.resolve());
    jest
      .spyOn(HTMLMediaElement.prototype, 'pause')
      .mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
    window.matchMedia = originalMatchMedia;
  });

  it('renders video sources, canvas, and Pause button by default', () => {
    let component: renderer.ReactTestRenderer;
    act(() => {
      component = renderer.create(<AsciiHero />);
    });

    const root = component!.root;
    const video = root.findByType('video');
    const sources = root.findAllByType('source');
    const canvas = root.findByType('canvas');
    const button = root.findByType('button');

    expect(video.props.muted).toBe(true);
    expect(video.props.loop).toBe(true);
    expect(video.props.playsInline).toBe(true);
    expect(sources).toHaveLength(2);
    expect(sources[0].props.type).toBe('video/webm');
    expect(sources[1].props.type).toBe('video/mp4');
    expect(canvas.props['aria-hidden']).toBe('true');
    expect(button.props['aria-label']).toBe('Pause ASCII animation');
    expect(button.props['aria-pressed']).toBe(false);
  });

  it('toggles between Pause and Play when the control button is clicked', () => {
    let component: renderer.ReactTestRenderer;
    act(() => {
      component = renderer.create(<AsciiHero />);
    });

    const button = component!.root.findByType('button');
    expect(button.props['aria-label']).toBe('Pause ASCII animation');

    act(() => {
      button.props.onClick();
    });

    expect(button.props['aria-label']).toBe('Play ASCII animation');
    expect(button.props['aria-pressed']).toBe(true);

    act(() => {
      button.props.onClick();
    });

    expect(button.props['aria-label']).toBe('Pause ASCII animation');
    expect(button.props['aria-pressed']).toBe(false);
  });

  it('starts paused when prefers-reduced-motion: reduce is enabled', () => {
    mockMatchMedia(true);

    let component: renderer.ReactTestRenderer;
    act(() => {
      component = renderer.create(<AsciiHero />);
    });

    const button = component!.root.findByType('button');
    expect(button.props['aria-label']).toBe('Play ASCII animation');
    expect(button.props['aria-pressed']).toBe(true);
  });

  it('caches canvas contexts, skips duplicate video timestamps, and forces redraw on seek or prop changes', () => {
    const rafCallbacks: FrameRequestCallback[] = [];
    jest
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((cb: FrameRequestCallback) => {
        rafCallbacks.push(cb);
        return rafCallbacks.length;
      });
    jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    const displayCtx = {
      fillStyle: '',
      font: '',
      textBaseline: '',
      textAlign: '',
      setTransform: jest.fn(),
      fillRect: jest.fn(),
      fillText: jest.fn(),
    } as unknown as CanvasRenderingContext2D;
    const displayGetContext = jest.fn(() => displayCtx);

    const samplerCtx = {
      drawImage: jest.fn(),
      getImageData: jest.fn((_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4).fill(180),
      })),
    } as unknown as CanvasRenderingContext2D;
    const samplerGetContext = jest.fn(() => samplerCtx);
    const mockSamplerCanvas = {
      width: 0,
      height: 0,
      getContext: samplerGetContext,
    } as unknown as HTMLCanvasElement;

    const originalCreateElement = document.createElement.bind(document);
    jest.spyOn(document, 'createElement').mockImplementation(((
      tagName: string
    ) => {
      if (tagName === 'canvas') {
        return mockSamplerCanvas;
      }
      return originalCreateElement(tagName);
    }) as typeof document.createElement);

    const listeners: Record<string, Array<() => void>> = {};
    const mockVideo = {
      muted: true,
      paused: false,
      readyState: 2,
      videoWidth: 320,
      videoHeight: 568,
      currentTime: 0.5,
      play: jest.fn(() => Promise.resolve()),
      pause: jest.fn(),
      addEventListener: jest.fn((event: string, fn: () => void) => {
        listeners[event] = listeners[event] || [];
        listeners[event].push(fn);
      }),
      removeEventListener: jest.fn((event: string, fn: () => void) => {
        listeners[event] = (listeners[event] || []).filter((cb) => cb !== fn);
      }),
    };

    const mockCanvas = {
      width: 0,
      height: 0,
      getContext: displayGetContext,
    };

    const mockContainer = {
      getBoundingClientRect: () => ({ width: 400, height: 200 }),
    };

    const createNodeMock = (element: { type: unknown }) => {
      if (element.type === 'div') return mockContainer;
      if (element.type === 'canvas') return mockCanvas;
      if (element.type === 'video') return mockVideo;
      return null;
    };

    let component: renderer.ReactTestRenderer;
    act(() => {
      component = renderer.create(<AsciiHero targetFps={20} />, {
        createNodeMock,
      });
    });

    const initialDraws = (samplerCtx.drawImage as jest.Mock).mock.calls.length;
    expect(initialDraws).toBeGreaterThan(0);
    expect(displayGetContext).toHaveBeenCalledTimes(1);
    expect(displayGetContext).toHaveBeenCalledWith('2d', { alpha: false });
    expect(samplerGetContext).toHaveBeenCalledTimes(1);
    expect(samplerGetContext).toHaveBeenCalledWith('2d', {
      willReadFrequently: true,
    });

    // Animation tick at the same video timestamp skips redundant draw
    act(() => {
      const nextTick = rafCallbacks.shift();
      nextTick?.(100);
    });
    expect(samplerCtx.drawImage).toHaveBeenCalledTimes(initialDraws);

    // Advancing video.currentTime draws a new frame without re-fetching contexts
    mockVideo.currentTime = 0.55;
    act(() => {
      const nextTick = rafCallbacks.shift();
      nextTick?.(200);
    });
    expect(samplerCtx.drawImage).toHaveBeenCalledTimes(initialDraws + 1);
    expect(displayGetContext).toHaveBeenCalledTimes(1);
    expect(samplerGetContext).toHaveBeenCalledTimes(1);

    // Seeking forces a redraw even if currentTime did not change
    act(() => {
      (listeners.seeked || []).forEach((fn) => fn());
    });
    expect(samplerCtx.drawImage).toHaveBeenCalledTimes(initialDraws + 2);

    // Updating ramp forces a redraw
    const drawsBeforeRampChange = (samplerCtx.drawImage as jest.Mock).mock.calls
      .length;
    act(() => {
      component!.update(<AsciiHero targetFps={20} ramp=" .#@" />);
    });
    expect(
      (samplerCtx.drawImage as jest.Mock).mock.calls.length
    ).toBeGreaterThan(drawsBeforeRampChange);

    act(() => {
      component!.unmount();
    });
  });
});
