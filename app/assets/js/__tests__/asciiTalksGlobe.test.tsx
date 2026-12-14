import renderer, { act } from 'react-test-renderer';
import AsciiTalksGlobe from '../globe/asciiTalksGlobe';
import { RECENT_TALKS } from '../globe/talksData';

describe('AsciiTalksGlobe Component', () => {
  const originalMatchMedia = window.matchMedia;
  let component: renderer.ReactTestRenderer;

  afterEach(() => {
    act(() => component.unmount());
    window.matchMedia = originalMatchMedia;
    jest.useRealTimers();
  });

  it('renders the globe canvas, spotlight card, and buttons for all talk pins', () => {
    act(() => {
      component = renderer.create(<AsciiTalksGlobe />);
    });

    const root = component.root;
    const canvas = root.findByType('canvas');
    const pinButtons = root.findAllByProps({
      className: 'talks-globe__pin-btn',
    });
    const activeButtons = root.findAllByProps({
      className: 'talks-globe__pin-btn talks-globe__pin-btn--active',
    });

    expect(canvas.props['aria-hidden']).toBe('true');
    expect(activeButtons).toHaveLength(1);
    expect(pinButtons.length + activeButtons.length).toBe(RECENT_TALKS.length);
  });

  it('switches the spotlight card and pauses rotation when selecting another talk city', () => {
    act(() => {
      component = renderer.create(<AsciiTalksGlobe />);
    });

    const root = component.root;
    const targetTalk = RECENT_TALKS[1];
    const pinButtons = root
      .findAllByType('button')
      .filter((btn) =>
        String(btn.props.className || '').includes('talks-globe__pin-btn')
      );
    const secondCityBtn = pinButtons[1];
    expect(secondCityBtn).toBeDefined();

    act(() => {
      secondCityBtn.props.onClick({ detail: 1 });
    });

    const title = root.findByProps({ className: 'talks-globe__talk-title' });
    const toggle = root.findByProps({ className: 'talks-globe__toggle' });
    expect(title.children.join('')).toBe(targetTalk.title);
    expect(toggle.props['aria-label']).toBe('Spin globe');
    expect(toggle.props['aria-pressed']).toBeUndefined();
  });

  it('toggles globe spin state with the Pause/Spin button', () => {
    act(() => {
      component = renderer.create(<AsciiTalksGlobe />);
    });

    const toggle = component.root.findByProps({
      className: 'talks-globe__toggle',
    });
    expect(toggle.props['aria-label']).toBe('Pause globe rotation');

    act(() => {
      toggle.props.onClick();
    });

    expect(toggle.props['aria-label']).toBe('Spin globe');
    expect(toggle.props['aria-pressed']).toBeUndefined();
  });

  function mountGlobe() {
    const talks = [
      { ...RECENT_TALKS[0], lat: 0, lng: 0 },
      { ...RECENT_TALKS[1], lat: 0, lng: 30 },
    ];
    const context = {
      fillRect: jest.fn(),
      fillText: jest.fn(),
      setTransform: jest.fn(),
      beginPath: jest.fn(),
      arc: jest.fn(),
      stroke: jest.fn(),
      fill: jest.fn(),
      strokeRect: jest.fn(),
      measureText: () => ({ width: 40 }),
    };
    const element = {
      getBoundingClientRect: () => ({ width: 320, height: 320, left: 0, top: 0 }),
      getContext: jest.fn(() => context),
      setPointerCapture: jest.fn(),
    };
    act(() => {
      component = renderer.create(<AsciiTalksGlobe talks={talks} />, {
        createNodeMock: () => element,
      });
    });
    const canvas = component.root.findByType('canvas');
    const selected = () =>
      component.root.findByProps({ className: 'talks-globe__talk-title' }).children.join('');
    const pointer = (clientX: number, pointerId = 1) => ({
      clientX,
      clientY: 160,
      pointerId,
      button: 0,
      currentTarget: element,
    });
    const toggle = component.root.findByProps({ className: 'talks-globe__toggle' });
    return { talks, context, element, canvas, selected, pointer, toggle };
  }

  it('distinguishes a slow drag ending on a pin from a tap on that same pin', () => {
    const { canvas, selected, talks, pointer } = mountGlobe();
    act(() => {
      canvas.props.onPointerDown(pointer(223));
      for (let x = 225; x <= 263; x += 2) {
        canvas.props.onPointerMove(pointer(x));
      }
      canvas.props.onPointerUp(pointer(263));
    });
    expect(selected()).toBe(talks[0].title);
    act(() => {
      canvas.props.onPointerDown(pointer(263));
      canvas.props.onPointerUp(pointer(263));
    });
    expect(selected()).toBe(talks[1].title);
  });

  it('ignores a second pointer and resets a cancelled gesture without selecting', () => {
    const { canvas, selected, talks, pointer } = mountGlobe();
    act(() => {
      canvas.props.onPointerDown(pointer(229));
      canvas.props.onPointerDown(pointer(229, 2));
      canvas.props.onPointerUp(pointer(229, 2));
      canvas.props.onPointerCancel(pointer(229));
    });
    expect(selected()).toBe(talks[0].title);
    act(() => {
      canvas.props.onPointerDown(pointer(229, 3));
      canvas.props.onPointerUp(pointer(229, 3));
    });
    expect(selected()).toBe(talks[1].title);
  });

  it('pauses live on reduced motion and respects an explicit pause afterwards', () => {
    jest.useFakeTimers();
    const media = Object.assign(new EventTarget(), { matches: false });
    window.matchMedia = () => media as MediaQueryList;
    const { toggle, context } = mountGlobe();
    const changeMotion = (matches: boolean) => {
      act(() => {
        media.matches = matches;
        media.dispatchEvent(Object.assign(new Event('change'), { matches }));
      });
    };
    const advances = () => {
      context.fillText.mockClear();
      act(() => { jest.advanceTimersByTime(100); });
      return context.fillText.mock.calls.length > 0;
    };
    expect(advances()).toBe(true);
    changeMotion(true);
    expect(toggle.props['aria-label']).toBe('Spin globe');
    expect(advances()).toBe(false);
    changeMotion(false);
    expect(toggle.props['aria-label']).toBe('Pause globe rotation');
    expect(advances()).toBe(true);
    act(() => toggle.props.onClick());
    changeMotion(true);
    changeMotion(false);
    expect(toggle.props['aria-label']).toBe('Spin globe');
    expect(advances()).toBe(false);
  });

  it('defers canvas work until visible and refreshes a paused globe on return', () => {
    jest.useFakeTimers();
    const original = window.IntersectionObserver;
    let update: IntersectionObserverCallback;
    window.IntersectionObserver = jest.fn((callback) => {
      update = callback;
      return { observe: jest.fn(), disconnect: jest.fn() };
    }) as unknown as typeof IntersectionObserver;
    const inView = (intersectionRatio: number) => {
      const entry = { isIntersecting: intersectionRatio > 0, intersectionRatio } as IntersectionObserverEntry;
      act(() => update([entry], {} as IntersectionObserver));
    };
    try {
      const { toggle, element, context } = mountGlobe();
      inView(0);
      expect(element.getContext).not.toHaveBeenCalled();
      inView(0.1);
      expect(context.fillText).toHaveBeenCalled();
      context.fillText.mockClear();
      act(() => { jest.advanceTimersByTime(100); });
      expect(context.fillText).not.toHaveBeenCalled();
      inView(1);
      context.fillText.mockClear();
      act(() => { jest.advanceTimersByTime(100); });
      expect(context.fillText).toHaveBeenCalled();
      inView(0);
      context.fillText.mockClear();
      act(() => toggle.props.onClick());
      act(() => { window.dispatchEvent(new Event('resize')); });
      expect(context.fillText).not.toHaveBeenCalled();
      inView(1);
      expect(context.fillText).toHaveBeenCalled();
    } finally {
      window.IntersectionObserver = original;
    }
  });
});
