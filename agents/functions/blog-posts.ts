import data from './_data.json' with { type: 'json' };

// Only this public, read-only query is forwarded. No browser cookies or query parameters.
export async function GET() {
  try {
    const response = await fetch(data.blogPostsUrl, { signal: AbortSignal.timeout(8000) });
    if (response.ok && response.headers.get('content-type')?.includes('application/json')) {
      return new Response(response.body, {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=60, s-maxage=300',
        },
      });
    }
  } catch {
    // Network failures and provider timeouts use the same fallback as HTTP errors.
  }
  return new Response(null, { status: 502 });
}
