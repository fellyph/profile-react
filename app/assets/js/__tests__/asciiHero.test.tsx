import renderer, { act } from 'react-test-renderer';
import AsciiHero from '../hero/asciiHero';
import { HERO_SCENES, shuffleScenes } from '../hero/heroScenes';

describe('AsciiHero Component', () => {
  const originalMatchMedia = window.matchMedia;

  const mockMatchMedia = (reducedMotion: boolean) => {
    const preference = new EventTarget();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: jest.fn().mockImplementation((query: string) => ({
        matches: query.includes('prefers-reduced-motion') ? reducedMotion : false,
        media: query,
        onchange: null,
        addListener: jest.fn(),
        removeListener: jest.fn(),
        addEventListener: preference.addEventListener.bind(preference),
        removeEventListener: preference.removeEventListener.bind(preference),
      })),
    });
    return (matches: boolean) => {
      act(() => {
        preference.dispatchEvent(Object.assign(new Event('change'), { matches }));
      });
    };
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
    const canvas = root.findByProps({ className: 'ascii-hero__canvas' });
    const button = root.findByType('button');

    expect(video.props.muted).toBe(true);
    expect(video.props.loop).toBe(false);
    expect(video.props.playsInline).toBe(true);
    expect(sources).toHaveLength(2);
    expect(sources[0].props.type).toBe('video/webm');
    expect(sources[1].props.type).toBe('video/mp4');
    expect(canvas.props['aria-hidden']).toBe('true');
    expect(button.props['aria-label']).toBe('Pause ASCII animation');
    expect(button.props['aria-pressed']).toBeUndefined();
    act(() => component!.unmount());
  });

  it('shuffles all three scenes without repeating at the start of the next cycle', () => {
    const random = jest.spyOn(Math, 'random').mockReturnValue(0.99);
    const first = shuffleScenes(HERO_SCENES);
    expect(new Set(first)).toEqual(new Set(HERO_SCENES));
    expect(first).toHaveLength(3);
    const next = shuffleScenes(HERO_SCENES, first[0]);
    expect(next[0]).not.toBe(first[0]);
    expect(new Set(next)).toEqual(new Set(first));
    random.mockReturnValue(0);
    expect(shuffleScenes(HERO_SCENES)[0]).not.toBe(first[0]);
  });

  it('switches the video on end and reuses the same canvas and pause control', () => {
    const component = mountWithVideo(document.createElement('video'));
    const { root } = component;
    const canvas = root.findByProps({ className: 'ascii-hero__canvas' });
    const button = root.findByType('button');
    for (let i = 0; i < 4; i++) {
      const current = root.findByType('video');
      act(() => current.props.onEnded());
      expect(root.findByType('video')).not.toBe(current);
      expect(root.findByProps({ className: 'ascii-hero__canvas' })).toBe(canvas);
      expect(root.findByType('button')).toBe(button);
    }
    act(() => component.unmount());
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
    expect(button.props['aria-pressed']).toBeUndefined();

    act(() => {
      button.props.onClick();
    });

    expect(button.props['aria-label']).toBe('Pause ASCII animation');
    expect(button.props['aria-pressed']).toBeUndefined();
  });

  it('defers video sources with reduced motion until Play is pressed', () => {
    mockMatchMedia(true);

    let component: renderer.ReactTestRenderer;
    act(() => {
      component = renderer.create(<AsciiHero />);
    });

    const button = component!.root.findByType('button');
    expect(button.props['aria-label']).toBe('Play ASCII animation');
    expect(button.props['aria-pressed']).toBeUndefined();
    expect(component!.root.findAllByType('source')).toHaveLength(0);
    act(() => button.props.onClick());
    expect(component!.root.findAllByType('source')).toHaveLength(2);
    act(() => component!.unmount());
  });

  it('respects motion changes without overriding a manual pause', () => {
    const setReduced = mockMatchMedia(false);
    let component: renderer.ReactTestRenderer;
    act(() => {
      component = renderer.create(<AsciiHero />);
    });
    const button = component!.root.findByType('button');
    setReduced(true);
    expect(button.props['aria-label']).toBe('Play ASCII animation');
    setReduced(false);
    expect(button.props['aria-label']).toBe('Pause ASCII animation');
    act(() => button.props.onClick());
    setReduced(true);
    setReduced(false);
    expect(button.props['aria-label']).toBe('Play ASCII animation');
    act(() => component!.unmount());
  });

  function mountWithVideo(video: HTMLVideoElement) {
    let component: renderer.ReactTestRenderer;
    act(() => {
      component = renderer.create(<AsciiHero />, {
        createNodeMock: ({ type }) => {
          if (type === 'video') return video;
          if (type === 'div') return document.createElement('div');
          return null;
        },
      });
    });
    return component!;
  }

  it('resumes when visible even if an earlier play request was interrupted', async () => {
    const video = document.createElement('video');
    let interrupt!: () => void;
    const play = jest.spyOn(video, 'play').mockImplementationOnce(
      () => new Promise<void>((_, reject) => {
        interrupt = () => reject(new DOMException('Interrupted', 'AbortError'));
      })
    );
    const hidden = jest.spyOn(document, 'hidden', 'get');
    const changeVisibility = (value: boolean) => {
      hidden.mockReturnValue(value);
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
    };
    const component = mountWithVideo(video);
    changeVisibility(false);
    expect(play).toHaveBeenCalledTimes(1);
    changeVisibility(true);
    expect(video.pause).toHaveBeenCalledTimes(1);
    changeVisibility(false);
    await act(async () => interrupt());
    expect(play).toHaveBeenCalledTimes(2);
    expect(component.root.findByType('button').props['aria-label']).toBe(
      'Pause ASCII animation'
    );
    act(() => component.unmount());
  });

  it('lets the viewer retry when the browser blocks autoplay', async () => {
    const video = document.createElement('video');
    const play = jest.spyOn(video, 'play').mockRejectedValueOnce(
      new DOMException('Autoplay blocked', 'NotAllowedError')
    );
    const component = mountWithVideo(video);
    await act(async () => {});
    const button = component.root.findByType('button');
    expect(button.props['aria-label']).toBe('Play ASCII animation');
    act(() => button.props.onClick());
    expect(play).toHaveBeenCalledTimes(2);
    expect(button.props['aria-label']).toBe('Pause ASCII animation');
    act(() => component.unmount());
  });

  it('skips failed scenes, loops the last playable one and stops if all sources fail', () => {
    const video = document.createElement('video');
    const frame = jest.fn().mockReturnValue(31);
    const cancel = jest.fn();
    video.requestVideoFrameCallback = frame;
    video.cancelVideoFrameCallback = cancel;
    const raf = jest.spyOn(window, 'requestAnimationFrame');
    const component = mountWithVideo(video);
    expect(frame).toHaveBeenCalledTimes(1);
    expect(raf).not.toHaveBeenCalled();
    const sources = component.root.findAllByType('source');
    act(() => {
      component.root.findByType('video').props.onError({
        target: sources[0],
        currentTarget: video,
      });
    });
    expect(component.root.findAllByType('button')).toHaveLength(1);
    act(() => sources[1].props.onError());
    expect(cancel).toHaveBeenCalledWith(31);
    expect(video.pause).toHaveBeenCalled();
    expect(component.root.findByType('video').props.loop).toBe(false);
    act(() => component.root.findAllByType('source')[1].props.onError());
    expect(component.root.findByType('video').props.loop).toBe(true);
    act(() => component.root.findAllByType('source')[1].props.onError());
    expect(cancel).toHaveBeenCalledTimes(3);
    expect(component.root.findAllByType('button')).toHaveLength(0);
    act(() => component.unmount());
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
      createImageData: jest.fn((width: number, height: number) => ({
        width, height, data: new Uint8ClampedArray(width * height * 4),
      })),
      putImageData: jest.fn(),
    } as unknown as CanvasRenderingContext2D;
    const samplerGetContext = jest.fn(() => samplerCtx);
    const mockSamplerCanvas = {
      width: 0,
      height: 0,
      style: {},
      getContext: samplerGetContext,
    };

    // jsdom has no canvas to measure the font with.
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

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

    const createNodeMock = (element: React.ReactElement<{ className?: string }>) => {
      if (element.type === 'div') return mockContainer;
      if (element.props.className === 'ascii-hero__canvas') return mockCanvas;
      if (element.type === 'canvas') return mockSamplerCanvas;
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

    act(() => {
      const nextTick = rafCallbacks.shift();
      nextTick?.(100);
    });
    expect(samplerCtx.drawImage).toHaveBeenCalledTimes(initialDraws);

    mockVideo.currentTime = 0.55;
    act(() => {
      const nextTick = rafCallbacks.shift();
      nextTick?.(200);
    });
    expect(samplerCtx.drawImage).toHaveBeenCalledTimes(initialDraws + 1);
    expect(displayGetContext).toHaveBeenCalledTimes(1);
    expect(samplerGetContext).toHaveBeenCalledTimes(1);

    act(() => {
      (listeners.seeked || []).forEach((fn) => fn());
    });
    expect(samplerCtx.drawImage).toHaveBeenCalledTimes(initialDraws + 2);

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
