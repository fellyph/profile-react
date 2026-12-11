import { formatPublishedDate } from './feedClients';
import { type FeedLoader, useFeed } from './useFeed';

export interface ContentSectionProps {
  title: string;
  sectionId: string;
  moreHref: string;
  moreLabel: string;
  load: FeedLoader;
  emptyMessage: string;
}

const ContentSection = ({
  title,
  sectionId,
  moreHref,
  moreLabel,
  load,
  emptyMessage,
}: ContentSectionProps) => {
  const feed = useFeed(load);

  return (
    <section className="content-section" aria-labelledby={sectionId}>
      <header className="content-section__header">
        <h2 id={sectionId} className="content-section__title">
          {title}
        </h2>
        <a
          className="content-section__more"
          href={moreHref}
          target="_blank"
          rel="noopener noreferrer"
        >
          {moreLabel}
        </a>
      </header>

      {feed.status === 'loading' && (
        <p className="content-section__status" role="status">
          Loading {title.toLowerCase()}...
        </p>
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
              <article key={item.id} className="content-card">
                {item.thumbnailUrl && (
                  <img
                    className="content-card__media"
                    src={item.thumbnailUrl}
                    alt={item.thumbnailAlt}
                    loading="lazy"
                    decoding="async"
                  />
                )}
                {formattedDate && (
                  <time className="content-card__date" dateTime={item.publishedAt}>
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
    </section>
  );
};

export default ContentSection;
