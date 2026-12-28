// agents/build.cjs writes _data.json beside the functions when it copies them to build/.
import type { TalkPin } from '../../app/assets/js/globe/talksData';

declare const data: {
  blogPostsUrl: string;
  html: string;
  markdown: string;
  canonical: string;
  origin: string;
  contentSignal: string;
  serverInfo: { name: string; version: string };
  capabilities: { tools: Record<string, never> };
  tools: (typeof import('../schema.json'))['tools'];
  talks: readonly TalkPin[];
};
export default data;
