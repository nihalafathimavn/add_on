/**
 * Safely parses a fetch Response as JSON so non-JSON error pages (HTML/plain text)
 * never throw cryptic syntax errors to the student.
 */
export async function parseJsonResponse<T = Record<string, unknown>>(
  response: Response,
  fallbackError: string
): Promise<T> {
  const rawText = await response.text();
  if (!rawText.trim()) {
    if (!response.ok) {
      throw new Error(fallbackError);
    }
    return {} as T;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error(
      response.ok
        ? 'The server returned an unexpected response format. Please try again.'
        : fallbackError
    );
  }

  if (!response.ok) {
    const errorMessage =
      parsed && typeof parsed === 'object' && 'error' in parsed && typeof (parsed as { error?: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : fallbackError;
    throw new Error(errorMessage);
  }

  return parsed as T;
}
