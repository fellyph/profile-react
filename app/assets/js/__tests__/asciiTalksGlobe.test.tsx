import renderer, { act } from 'react-test-renderer';
import AsciiTalksGlobe from '../globe/asciiTalksGlobe';
import { RECENT_TALKS } from '../globe/talksData';

describe('AsciiTalksGlobe Component', () => {
  it('renders the globe canvas, spotlight card, and buttons for all talk pins', () => {
    let component: renderer.ReactTestRenderer;
    act(() => {
      component = renderer.create(<AsciiTalksGlobe />);
    });

    const root = component!.root;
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
    let component: renderer.ReactTestRenderer;
    act(() => {
      component = renderer.create(<AsciiTalksGlobe />);
    });

    const root = component!.root;
    const targetTalk = RECENT_TALKS[1];
    const pinButtons = root
      .findAllByType('button')
      .filter((btn) =>
        String(btn.props.className || '').includes('talks-globe__pin-btn')
      );
    const secondCityBtn = pinButtons[1];
    expect(secondCityBtn).toBeDefined();

    act(() => {
      secondCityBtn.props.onClick();
    });

    const title = root.findByProps({ className: 'talks-globe__talk-title' });
    const toggle = root.findByProps({ className: 'talks-globe__toggle' });
    expect(title.children.join('')).toBe(targetTalk.title);
    expect(toggle.props['aria-label']).toBe('Resume globe rotation');
    expect(toggle.props['aria-pressed']).toBe(true);
  });

  it('toggles globe spin state with the Pause/Spin button', () => {
    let component: renderer.ReactTestRenderer;
    act(() => {
      component = renderer.create(<AsciiTalksGlobe />);
    });

    const toggle = component!.root.findByProps({
      className: 'talks-globe__toggle',
    });
    expect(toggle.props['aria-label']).toBe('Pause globe rotation');

    act(() => {
      toggle.props.onClick();
    });

    expect(toggle.props['aria-label']).toBe('Resume globe rotation');
    expect(toggle.props['aria-pressed']).toBe(true);
  });
});
