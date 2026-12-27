import { FrameBudget } from '../hero/frameBudget';

it('does not slow the animation because of the setup in the first draw', () => {
  const budget = new FrameBudget();
  budget.record(200);
  for (let i = 0; i < 12; i++) budget.record(3);
  expect(budget.frameRate(20)).toBe(20);
  expect(budget.targetCharWidth).toBeUndefined();
});

it('reduces frame rate before detail and recovers after sustained fast draws', () => {
  const budget = new FrameBudget();
  budget.record(3);
  function sample(ms: number, frames = 12) {
    for (let i = 0; i < frames; i++) budget.record(ms);
    return [budget.frameRate(20), budget.targetCharWidth];
  }

  expect(sample(40, 1)).toEqual([20, undefined]);
  expect(sample(3, 11)).toEqual([20, undefined]);
  expect(sample(10)).toEqual([12, undefined]);
  expect(budget.frameRate(10)).toBe(10);
  expect(sample(7)).toEqual([12, undefined]);
  expect(sample(18)).toEqual([12, 7]);
  expect(sample(12)).toEqual([12, 7]);
  expect(sample(6)).toEqual([12, undefined]);
  expect(sample(4)).toEqual([20, undefined]);
});
