/// <reference types="webmcp-types" />
import schema from '../../../agents/schema.json';
import { searchTalks } from '../../../agents/functions/_search';
import { RECENT_TALKS } from './globe/talksData';

export function registerTalkSearch() {
  const legacy = navigator as Navigator & { modelContext?: WebMCP.ModelContext };
  const context = document.modelContext ?? legacy.modelContext;
  if (!context?.registerTool) return;

  const controller = new AbortController();
  const register = async () => {
    try {
      await context.registerTool({
        ...schema.tools[0],
        execute: input => searchTalks(RECENT_TALKS, input),
      }, { signal: controller.signal });
    } catch (error) {
      if (!controller.signal.aborted) console.warn('WebMCP registration failed', error);
    }
  };
  void register();
  // A page in the back-forward cache still owns its tools when restored.
  window.addEventListener('pagehide', event => {
    if (!event.persisted) controller.abort();
  }, { signal: controller.signal });
}
