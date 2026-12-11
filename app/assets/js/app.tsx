import { useEffect, useState } from 'react';
import PortfolioList from './portfolio/portfolioList';
import { Job } from './types';

const PORTFOLIO_ENDPOINT = 'https://blog.fellyph.com.br/wp-json/wp/v2/portfolio';

const App = () => {
  const [jobs, setJobs] = useState<Job[]>([]);

  useEffect(() => {
    const controller = new AbortController();

    fetch(PORTFOLIO_ENDPOINT, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`HTTP error: ${response.status}`);
        }
        return response.json() as Promise<Job[]>;
      })
      .then((data) => {
        if (!controller.signal.aborted) {
          setJobs(data);
        }
      })
      .catch((error: unknown) => {
        if (
          (error instanceof Error ||
            (typeof DOMException !== 'undefined' && error instanceof DOMException)) &&
          error.name === 'AbortError'
        ) {
          return;
        }
        console.error('Failed to fetch portfolio data:', error);
      });

    return () => {
      controller.abort();
    };
  }, []);

  return <PortfolioList jobs={jobs} />;
};

export default App;
