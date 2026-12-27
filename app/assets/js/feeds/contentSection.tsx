import { FEED_LIMIT, formatPublishedDate } from './feedClients';
import { type FeedLoader, useFeed } from './useFeed';

// Lazy images can use their rendered width. Mirror the grid for older browsers.
const CARD_SIZES = [
  'auto',
  '(max-width: 400px) calc(100vw - 2.5rem)',
  '(max-width: 580px) 90vw',
  '(max-width: 1050px) calc(45vw - 0.75rem)',
  'min(30vw - 1rem, 23rem)',
].join(', ');

export interface ContentSectionProps {
  title: string;
  moreHref: string;
  moreLabel: string;
  load: FeedLoader;
  emptyMessage: string;
}

const ContentSection = ({
  title,
  moreHref,
  moreLabel,
  load,
  emptyMessage,
}: ContentSectionProps) => {
  const feed = useFeed(load);

  return (
    <>
      {feed.status === 'loading' && (
        <div className="feed-loading">
          <p className="content-section__status" role="status">
            Loading {title.toLowerCase()}...
          </p>
          <div className="card-grid" aria-hidden="true">
            {Array.from({ length: FEED_LIMIT }, (_, index) => (
              <div key={index} className="content-card">
                <div className="content-card__media" />
              </div>
            ))}
          </div>
        </div>
      )}

      {feed.status === 'error' && (
        <p className="content-section__status">
          Could not load latest updates right now.{' '}
          <a href={moreHref} target="_blank" rel="noopener noreferrer">
            {moreLabel}
          </a>
        </p>
      )}

      {feed.status === 'ready' && feed.items.length === 0 && (
        <p className="content-section__status">{emptyMessage}</p>
      )}

      {feed.status === 'ready' && feed.items.length > 0 && (
        <div className="card-grid">
          {feed.items.map((item) => {
            const formattedDate = formatPublishedDate(item.publishedAt);
            return (
              // Both feeds are in Portuguese on an otherwise English page.
              <article key={item.id} className="content-card" lang="pt-BR">
                {item.thumbnailUrl && (
                  <img
                    className="content-card__media"
                    srcSet={item.thumbnailSrcSet}
                    sizes={item.thumbnailSrcSet ? CARD_SIZES : undefined}
                    src={item.thumbnailUrl}
                    alt={item.thumbnailAlt}
                    loading="lazy"
                    decoding="async"
                  />
                )}
                {formattedDate && (
                  <time className="content-card__date" lang="en" dateTime={item.publishedAt}>
                    {formattedDate}
                  </time>
                )}
                <h3 className="content-card__title">
                  <a
                    className="card-link"
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {item.title}
                  </a>
                </h3>
                {item.excerpt && (
                  <p className="content-card__excerpt">{item.excerpt}</p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </>
  );
};

export default ContentSection;
