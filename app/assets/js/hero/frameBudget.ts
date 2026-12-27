// Leave roughly half of a 60 Hz frame for the browser and input. Average a
// batch of draws so a single expensive frame can't change the animation.
const DRAW_BUDGET_MS = 8;
const SAMPLE_FRAMES = 12;

export class FrameBudget {
  private total = 0;
  private frames = 0;
  private limitFps = false;
  private ready = false;
  targetCharWidth: number | undefined;

  frameRate(target: number) {
    return this.limitFps ? Math.min(target, 12) : target;
  }

  record(duration: number) {
    // The first draw also loads fonts and measures glyphs, which never repeats.
    if (!this.ready) {
      this.ready = true;
      return;
    }
    this.total += duration;
    if (++this.frames < SAMPLE_FRAMES) return;

    const average = this.total / this.frames;
    this.total = this.frames = 0;
    // Recover at lower thresholds to avoid switching back and forth.
    if (average > DRAW_BUDGET_MS) this.limitFps = true;
    else if (average < DRAW_BUDGET_MS * 0.6) this.limitFps = false;

    if (average > DRAW_BUDGET_MS * 2) this.targetCharWidth = 7;
    else if (average < DRAW_BUDGET_MS) this.targetCharWidth = undefined;
  }
}
