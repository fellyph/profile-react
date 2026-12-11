import ContentSection from './feeds/contentSection';
import {
  BLOG_HOME_URL,
  YOUTUBE_CHANNEL_URL,
  fetchBlogPosts,
  fetchYouTubeVideos,
} from './feeds/feedClients';
import AsciiTalksGlobe from './globe/asciiTalksGlobe';

const App = () => (
  <div className="content-feeds">
    <AsciiTalksGlobe />
    <ContentSection
      title="Latest blog posts"
      sectionId="blog-posts-heading"
      moreHref={BLOG_HOME_URL}
      moreLabel="Visit blog"
      load={fetchBlogPosts}
      emptyMessage="No blog posts available."
    />
    <ContentSection
      title="Latest videos"
      sectionId="youtube-videos-heading"
      moreHref={YOUTUBE_CHANNEL_URL}
      moreLabel="Visit YouTube"
      load={fetchYouTubeVideos}
      emptyMessage="No YouTube videos available."
    />
  </div>
);

export default App;
