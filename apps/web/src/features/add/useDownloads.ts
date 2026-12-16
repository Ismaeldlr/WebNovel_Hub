import { type ExportItem, type IngestionJob, isJobFinished } from '@webnovel-hub/shared';
import { useQuery } from '@tanstack/react-query';
import { exportApi, importsApi } from '../../api/catalog';
import { queryKeys } from '../../app/queryClient';

/** How often downloads are refreshed while one is running. */
export const DOWNLOADS_POLL_MS = 3_000;
/** How often they are checked otherwise, for downloads started elsewhere (a novel's page). */
const IDLE_POLL_MS = 30_000;
/** Recent imports listed on Add Novels; shared with RecentImports. */
export const RECENT_IMPORTS_LIMIT = 10;
/** Finished whole-novel fetches stay in the tracker this long. */
const RECENT_FINISH_MS = 24 * 60 * 60_000;

const fetchActive = (item: ExportItem) => item.fetch !== null && !isJobFinished(item.fetch.status);

export interface Downloads {
  /** URL imports still waiting or running. */
  imports: IngestionJob[];
  /** Whole-novel fetches waiting or running, then those that finished in the last day. */
  fetches: ExportItem[];
  /** Imports and fetches not finished yet. */
  activeCount: number;
  /** Chapters still to fetch across the running and waiting whole-novel fetches. */
  chaptersLeft: number;
  isPending: boolean;
}

/**
 * Everything the app is downloading: URL imports, and novels being fetched in full. Polled
 * while anything runs, so a progress bar moves without the reader doing anything.
 */
export function useDownloads(options: { now?: number } = {}): Downloads {
  const fetches = useQuery({
    queryKey: queryKeys.exports,
    queryFn: ({ signal }) => exportApi.list(signal),
    refetchInterval: (query) =>
      query.state.data?.items.some(fetchActive) ? DOWNLOADS_POLL_MS : IDLE_POLL_MS,
  });
  const imports = useQuery({
    queryKey: queryKeys.recentImports,
    queryFn: ({ signal }) => importsApi.recent(RECENT_IMPORTS_LIMIT, signal),
    refetchInterval: (query) =>
      query.state.data?.some((job) => !isJobFinished(job.status))
        ? DOWNLOADS_POLL_MS
        : IDLE_POLL_MS,
  });

  // "Now" is when the list was last read, so rendering stays pure.
  const now = options.now ?? fetches.dataUpdatedAt;
  const items = fetches.data?.items ?? [];
  const running = items.filter(fetchActive);
  const recent = items.filter(
    (item) =>
      item.fetch !== null &&
      isJobFinished(item.fetch.status) &&
      item.fetch.finishedAt !== null &&
      now - Date.parse(item.fetch.finishedAt) < RECENT_FINISH_MS,
  );
  const activeImports = (imports.data ?? []).filter((job) => !isJobFinished(job.status));
  return {
    imports: activeImports,
    fetches: [...running, ...recent],
    activeCount: activeImports.length + running.length,
    // A fetch from a chapter leaves the chapters before it out.
    chaptersLeft: running.reduce((sum, item) => {
      const { stored, total } = item.fetch?.scope ?? {
        stored: item.storedChapters,
        total: item.totalChapters,
      };
      return sum + Math.max(0, total - stored);
    }, 0),
    isPending: fetches.isPending || imports.isPending,
  };
}
