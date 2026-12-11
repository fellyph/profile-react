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
});
