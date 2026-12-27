import { registerTalkSearch } from '../webmcp';
import schema from '../../../../agents/schema.json';

afterEach(() => {
  window.dispatchEvent(new PageTransitionEvent('pagehide'));
  Reflect.deleteProperty(document, 'modelContext');
  Reflect.deleteProperty(navigator, 'modelContext');
  jest.restoreAllMocks();
});

test('registers on the document, survives history restoration and releases the tool on exit', () => {
  const registerTool = jest.fn();
  Object.defineProperty(document, 'modelContext', { configurable: true, value: { registerTool } });
  registerTalkSearch();
  const [tool, { signal }] = registerTool.mock.calls[0];
  expect(tool).toMatchObject(schema.tools[0]);
  expect(tool.execute({ query: 'krakow' }).results[0].city).toBe('Kraków');
  expect(tool.execute({ query: 'WEBMCP Portugal' }).total_count).toBe(1);
  expect(tool.execute({ query: 'jun 2026' }).results).toMatchObject([{ city: 'Kraków', month: 'Jun', year: 2026 }]);
  expect(tool.execute({ query: 'missing' }).hint).toBeTruthy();
  expect(tool.execute({ page: 0 }).code).toBe('INVALID_INPUT');
  expect(tool.execute({ unknown: 1 }).code).toBe('INVALID_INPUT');
  expect(tool.execute({ page: 100 }).hint).toBeTruthy();
  const first = tool.execute({});
  const titles = new Set();
  for (let page = 1; page <= Math.ceil(first.total_count / first.page_size); page++) {
    const result = tool.execute({ page });
    expect(JSON.stringify(result).length).toBeLessThanOrEqual(1500);
    for (const talk of result.results) titles.add(talk.title);
  }
  expect(titles.size).toBe(first.total_count);
  window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
  expect(signal.aborted).toBe(false);
  window.dispatchEvent(new PageTransitionEvent('pagehide'));
  expect(signal.aborted).toBe(true);
});

test('works without WebMCP and handles a rejected legacy registration', async () => {
  registerTalkSearch();
  const registerTool = jest.fn().mockRejectedValue(new Error('Unavailable'));
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  Object.defineProperty(navigator, 'modelContext', { configurable: true, value: { registerTool } });
  registerTalkSearch();
  await Promise.resolve();
  expect(registerTool).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledTimes(1);
});
