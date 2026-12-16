import type { ExportItem, IngestionJob } from '@webnovel-hub/shared';
import { useQueryClient } from '@tanstack/react-query';
import { CircleAlert, CircleCheck, CircleStop, Download } from 'lucide-react';
import { Link } from 'react-router';
import { queryKeys } from '../../app/queryClient';
import { Cover } from '../../components/Cover';
import { Badge, Button, ProgressBar, Spinner } from '../../components/ui';
import { formatRelativeTime, plural } from '../../lib/format';
import { useFullFetchControls } from '../novel/useFullFetch';
import styles from './Discover.module.css';
import { type Downloads, useDownloads } from './useDownloads';

const percent = (stored: number, total: number) =>
  total > 0 ? Math.min(100, Math.floor((stored / total) * 100)) : 0;

/**
 * A running fetch's message without its "Fetched N of M chapters", which the row already
 * shows: what's left is news such as a slowdown, or nothing.
 */
const runningNote = (message: string | null | undefined) =>
  (message ?? '').replace(/\s*Fetched [\d,]+ of [\d,]+ chapters(?: so far)?\.?$/, '').trim();

/**
 * Downloads on Add Novels: every import still running and every novel whose chapters are
 * being fetched, with how many chapters have arrived, so progress shows here as well as
 * on each novel's page. Nothing is shown while nothing is downloading.
 */
export function DownloadsTracker({ downloads: given }: { downloads?: Downloads }) {
  const own = useDownloads();
  const downloads = given ?? own;
  const { imports, fetches, activeCount, chaptersLeft } = downloads;
  if (imports.length === 0 && fetches.length === 0) return null;

  return (
    <section className={styles.tracker} aria-labelledby="downloads-title">
      <div className={styles.trackerHead}>
        <h2 id="downloads-title" className={styles.sectionTitle}>
          <Download aria-hidden="true" className={styles.titleIcon} />
          Downloads
        </h2>
        <p className={styles.trackerSummary} aria-live="polite">
          {activeCount === 0
            ? 'All done'
            : `${activeCount} running${chaptersLeft > 0 ? ` · ${plural(chaptersLeft, 'chapter')} to go` : ''}`}
        </p>
      </div>
      <ul className={styles.trackerList}>
        {imports.map((job) => (
          <li key={job.id}>
            <ImportRow job={job} />
          </li>
        ))}
        {fetches.map((item) => (
          <li key={item.novel.id}>
            <FetchRow item={item} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A URL import still waiting or running: what it is doing, and how far it has got. */
function ImportRow({ job }: { job: IngestionJob }) {
  const message =
    job.progressMessage ?? (job.status === 'pending' ? 'Waiting to start…' : 'Working…');
  return (
    <div className={styles.download}>
      <div className={styles.downloadIcon} aria-hidden="true">
        <Spinner decorative />
      </div>
      <div className={styles.downloadMain}>
        <div className={styles.downloadLine}>
          <span className={styles.downloadName}>{job.url ?? 'A new novel'}</span>
          {job.source && <Badge>{job.source.name}</Badge>}
        </div>
        <ProgressBar
          label={`Importing ${job.url ?? 'a novel'}`}
          value={job.progressPercent}
          valueText={message}
          size="sm"
        />
        <p className={styles.downloadMeta}>
          Importing · {message}
          {job.error && <span className={styles.downloadWarn}> · {job.error.message}</span>}
        </p>
      </div>
    </div>
  );
}

/** A novel being fetched in full, or that finished in the last day. */
function FetchRow({ item }: { item: ExportItem }) {
  const { novel, fetch } = item;
  // A fetch from a chapter counts only the chapters from it on.
  const { stored: storedChapters, total: totalChapters } = fetch?.scope ?? {
    stored: item.storedChapters,
    total: item.totalChapters,
  };
  const from = fetch?.fromChapter ?? null;
  const queryClient = useQueryClient();
  const controls = useFullFetchControls(novel.id, (data) =>
    queryClient.setQueryData(queryKeys.fullFetch(novel.id), data),
  );
  const status = fetch?.status;
  const active = status === 'pending' || status === 'running';
  const share = percent(storedChapters, totalChapters);
  const counts =
    `${storedChapters.toLocaleString()} of ${plural(totalChapters, 'chapter')}` +
    (from === null ? '' : ` from chapter ${from.toLocaleString()}`);

  let meta: string;
  if (status === 'running') meta = runningNote(fetch?.progressMessage) || 'Downloading…';
  else if (status === 'pending')
    meta =
      fetch && fetch.queuedBehind > 0
        ? `Waiting: ${novel.source.name} fetches one novel at a time, ${plural(fetch.queuedBehind, 'novel')} first`
        : 'Waiting to start…';
  else if (status === 'failed') meta = fetch?.error?.message ?? 'Fetching stopped.';
  else
    meta =
      storedChapters >= totalChapters
        ? from === null
          ? 'Every chapter is stored'
          : `Every chapter from chapter ${from.toLocaleString()} on is stored`
        : `Stopped with ${counts} stored`;

  return (
    <div className={styles.download} data-state={status}>
      <Link
        to={`/novels/${novel.id}`}
        className={styles.downloadCover}
        tabIndex={-1}
        aria-hidden="true"
      >
        <Cover title={novel.title} author={novel.author} coverUrl={novel.coverUrl} size="sm" />
      </Link>
      <div className={styles.downloadMain}>
        <div className={styles.downloadLine}>
          <Link to={`/novels/${novel.id}`} className={styles.downloadName}>
            {novel.title}
          </Link>
          <Badge>{novel.source.name}</Badge>
        </div>
        <ProgressBar
          label={`Chapters of ${novel.title}`}
          value={storedChapters}
          max={Math.max(1, totalChapters)}
          valueText={`${counts} stored`}
          size="sm"
        />
        <p className={styles.downloadMeta}>
          <span className={styles.downloadCount}>
            {counts} · {share}%
          </span>
          <span aria-hidden="true"> · </span>
          <span
            className={status === 'failed' || fetch?.error ? styles.downloadWarn : undefined}
            role={active ? 'status' : undefined}
          >
            {meta}
            {active && fetch?.error && status === 'pending' ? ` (${fetch.error.message})` : ''}
          </span>
          {!active && fetch?.finishedAt && (
            <span className={styles.downloadTime}> · {formatRelativeTime(fetch.finishedAt)}</span>
          )}
        </p>
      </div>
      <div className={styles.downloadAction}>
        {active && fetch?.canCancel ? (
          <Button
            size="sm"
            variant="ghost"
            icon={<CircleStop aria-hidden="true" />}
            busy={controls.stop.isPending}
            onClick={() => controls.stop.mutate()}
          >
            Stop
          </Button>
        ) : status === 'completed' ? (
          <CircleCheck className={styles.doneIcon} aria-label="Done" />
        ) : status === 'failed' ? (
          <CircleAlert className={styles.failIcon} aria-label="Stopped" />
        ) : null}
      </div>
    </div>
  );
}
