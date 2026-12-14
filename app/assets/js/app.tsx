import ContentSection from './feeds/contentSection';
import {
  BLOG_HOME_URL,
  YOUTUBE_CHANNEL_URL,
  fetchBlogPosts,
  fetchYouTubeVideos,
} from './feeds/feedClients';
import AsciiTalksGlobe from './globe/asciiTalksGlobe';

// Leave each heading and source link in the document as its content loads.
export const sections = {
  'talks-globe': <AsciiTalksGlobe />,
  'blog-posts': (
    <ContentSection
      title="Latest blog posts"
      moreHref={BLOG_HOME_URL}
      moreLabel="Visit blog"
      load={fetchBlogPosts}
      emptyMessage="No blog posts available."
    />
  ),
  'youtube-videos': (
    <ContentSection
      title="Latest videos"
      moreHref={YOUTUBE_CHANNEL_URL}
      moreLabel="Visit YouTube"
      load={fetchYouTubeVideos}
      emptyMessage="No YouTube videos available."
    />
  ),
};
