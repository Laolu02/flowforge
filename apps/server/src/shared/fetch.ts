export interface FetchResponseLike {
  ok: boolean;
  status: number;
  json(): Promise<any>;
  text(): Promise<string>;
  headers: { entries(): IterableIterator<[string, string]> };
}

/**
 * Wrapper around global fetch with an explicit response shape so server builds
 * do not depend on environment-specific DOM/undici Response typings.
 */
export async function fetchTyped(input: string | URL, init?: RequestInit): Promise<FetchResponseLike> {
  const response = await fetch(input, init);
  return response as unknown as FetchResponseLike;
}
