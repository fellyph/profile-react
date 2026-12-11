import { useEffect, useState } from 'react';
import ContentSection from './feeds/contentSection';
import {
  BLOG_HOME_URL,
  FeedItem,
  YOUTUBE_CHANNEL_URL,
  fetchBlogPosts,
  fetchYouTubeVideos,
} from './feeds/feedClients';
import AsciiTalksGlobe from './globe/asciiTalksGlobe';

interface FeedState {
  items: FeedItem[];
  isLoading: boolean;
  hasError: boolean;
}

const INITIAL_FEED_STATE: FeedState = {
  items: [],
  isLoading: true,
  hasError: false,
};

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof Error ||
      (typeof DOMException !== 'undefined' && error instanceof DOMException)) &&
    error.name === 'AbortError'
  );
}

const App = () => {
  const [blogState, setBlogState] = useState<FeedState>(INITIAL_FEED_STATE);
  const [youtubeState, setYoutubeState] =
    useState<FeedState>(INITIAL_FEED_STATE);

  useEffect(() => {
    const controller = new AbortController();

    Promise.allSettled([
      fetchBlogPosts(controller.signal),
      fetchYouTubeVideos(controller.signal),
    ]).then(([blogResult, youtubeResult]) => {
      if (controller.signal.aborted) {
        return;
      }

      if (blogResult.status === 'fulfilled') {
        setBlogState({
          items: blogResult.value,
          isLoading: false,
          hasError: false,
        });
      } else if (!isAbortError(blogResult.reason)) {
        console.error('Failed to fetch blog posts:', blogResult.reason);
        setBlogState({ items: [], isLoading: false, hasError: true });
      }

      if (youtubeResult.status === 'fulfilled') {
        setYoutubeState({
          items: youtubeResult.value,
          isLoading: false,
          hasError: false,
        });
      } else if (!isAbortError(youtubeResult.reason)) {
        console.error('Failed to fetch YouTube videos:', youtubeResult.reason);
        setYoutubeState({ items: [], isLoading: false, hasError: true });
      }
    });

    return () => {
      controller.abort();
    };
  }, []);

  return (
    <div className="content-feeds">
      <AsciiTalksGlobe />
      <ContentSection
        title="Latest Blog Posts"
        sectionId="blog-posts-heading"
        moreHref={BLOG_HOME_URL}
        moreLabel="Visit blog.fellyph.com.br"
        items={blogState.items}
        isLoading={blogState.isLoading}
        hasError={blogState.hasError}
        emptyMessage="No blog posts available."
      />
      <ContentSection
        title="Latest YouTube Videos"
        sectionId="youtube-videos-heading"
        moreHref={YOUTUBE_CHANNEL_URL}
        moreLabel="Visit @FellyphCintra on YouTube"
        items={youtubeState.items}
        isLoading={youtubeState.isLoading}
        hasError={youtubeState.hasError}
        emptyMessage="No YouTube videos available."
      />
    </div>
  );
};

export default App;
