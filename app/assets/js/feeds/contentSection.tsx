import { FeedItem, formatPublishedDate } from './feedClients';

export interface ContentSectionProps {
  title: string;
  sectionId: string;
  moreHref: string;
  moreLabel: string;
  items: FeedItem[];
  isLoading: boolean;
  hasError: boolean;
  emptyMessage: string;
}

const ContentSection = ({
  title,
  sectionId,
  moreHref,
  moreLabel,
  items,
  isLoading,
  hasError,
  emptyMessage,
}: ContentSectionProps) => (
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

    {isLoading && (
      <p className="content-section__status" role="status">
        Loading {title.toLowerCase()}...
      </p>
    )}

    {!isLoading && hasError && (
      <p className="content-section__status">
        Could not load latest updates right now.{' '}
        <a href={moreHref} target="_blank" rel="noopener noreferrer">
          {moreLabel}
        </a>
      </p>
    )}

    {!isLoading && !hasError && items.length === 0 && (
      <p className="content-section__status">{emptyMessage}</p>
    )}

    {!isLoading && !hasError && items.length > 0 && (
      <div className="card-grid">
        {items.map((item) => {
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
              {formattedDate && (
                <time
                  className="content-card__date"
                  dateTime={item.publishedAt}
                >
                  {formattedDate}
                </time>
              )}
            </article>
          );
        })}
      </div>
    )}
  </section>
);

export default ContentSection;
