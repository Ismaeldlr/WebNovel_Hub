import type { Alternative, AlternativesResponse } from '@webnovel-hub/shared';
import { useQuery } from '@tanstack/react-query';
import { BookPlus, CircleCheck, Search, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { discoverApi } from '../../api/catalog';
import { queryKeys } from '../../app/queryClient';
import { Badge, Button, Spinner } from '../../components/ui';
import { plural } from '../../lib/format';
import styles from './AddNovelsPage.module.css';
import own from './Discover.module.css';
import { ConflictNotice } from './ConflictNotice';
import { type ImportFlow, importError } from './importFlow';

interface AlternativesCheckProps {
  url: string;
  /** The original site's name, while the check hasn't said it yet. */
  siteName: string;
  flow: ImportFlow;
}

/** Seconds since the check started, ticking while it runs. */
function useElapsed(running: boolean) {
  const [started] = useState(() => Date.now());
  const [now, setNow] = useState(started);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [running]);
  return Math.max(0, Math.round((now - started) / 1_000));
}

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

const matchText = (alternative: Alternative) =>
  alternative.similarity === null ? null : `${Math.round(alternative.similarity * 100)}%`;

/**
 * Before importing from a slow site: the same translation on another site, found by
 * comparing first chapters, offered instead. The reader can import from the slow site at
 * any time.
 */
export function AlternativesCheck({ url, siteName, flow }: AlternativesCheckProps) {
  const check = useQuery({
    queryKey: queryKeys.alternatives(url),
    queryFn: ({ signal }) => discoverApi.alternatives(url, signal),
    retry: false,
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    refetchOnWindowFocus: false,
  });
  const elapsed = useElapsed(check.isPending);
  const site = check.data?.original.site.name ?? siteName;
  const pendingUrl = flow.submit.isPending ? flow.submit.variables : null;
  const failure = importError(flow);

  const keepOriginal = (variant: 'primary' | 'secondary' | 'ghost') => (
    <Button
      variant={variant}
      icon={<BookPlus aria-hidden="true" />}
      busy={pendingUrl === url}
      onClick={() => flow.importNow(url)}
    >
      {check.isPending
        ? `Skip and import from ${site}`
        : `Import from ${site}${variant === 'primary' ? '' : ' anyway'}`}
    </Button>
  );
  const cancel = (
    <Button variant="ghost" onClick={flow.reset}>
      Cancel
    </Button>
  );
  const footer = (
    <>
      {failure && (
        <p className={styles.problem} role="alert">
          {failure}
        </p>
      )}
      {flow.conflict && <ConflictNotice conflict={flow.conflict} />}
    </>
  );

  if (check.isPending) {
    return (
      <div className={styles.jobCard} aria-busy="true">
        <Spinner decorative size="lg" />
        <div className={styles.jobBody}>
          <h3 className={styles.jobTitle}>Looking for a faster copy</h3>
          <p className={styles.jobText} role="status">
            {site} is slow to import from: it asks for long pauses between pages. Before importing,
            the app reads chapter 1 there and compares it with the same novel on other sites. This
            takes a minute or two.
          </p>
          <p className={own.elapsed} aria-hidden="true">
            <Search className={own.elapsedIcon} /> Comparing… {clock(elapsed)}
          </p>
          <div className={styles.jobActions}>
            {keepOriginal('secondary')}
            {cancel}
          </div>
          {footer}
        </div>
      </div>
    );
  }

  if (check.isError) {
    return (
      <div className={styles.jobCard} data-tone="error" role="alert">
        <div className={styles.jobBody}>
          <h3 className={styles.jobTitle}>Couldn't look for a faster copy</h3>
          <p className={styles.jobText}>{check.error.message}</p>
          <div className={styles.jobActions}>
            {keepOriginal('primary')}
            <Button variant="secondary" onClick={() => void check.refetch()}>
              Try again
            </Button>
            {cancel}
          </div>
          {footer}
        </div>
      </div>
    );
  }

  const result = check.data;
  const matches = result.alternatives.filter(
    (alternative) => alternative.verdict === 'same' || alternative.verdict === 'similar',
  );
  const others = result.alternatives.filter((alternative) => !matches.includes(alternative));
  const best = matches[0];

  return (
    <div className={styles.jobCard} data-tone={best ? 'success' : undefined} role="status">
      {best ? (
        <Zap className={styles.jobIcon} aria-hidden="true" />
      ) : (
        <Search className={own.neutralIcon} aria-hidden="true" />
      )}
      <div className={styles.jobBody}>
        <h3 className={styles.jobTitle}>
          {best
            ? best.verdict === 'same'
              ? `Same translation on ${best.site.name}`
              : `Probably the same translation on ${best.site.name}`
            : 'No faster copy found'}
        </h3>
        <p className={styles.jobText}>
          {best
            ? best.verdict === 'same'
              ? `Chapter 1 of “${result.original.title}” on ${site} matches ${best.site.name}'s almost word for word, so it is one translation, and ${best.site.name} imports much faster.`
              : `Chapter 1 of “${result.original.title}” on ${site} shares much of its text with ${best.site.name}'s: likely one translation, edited. Open it to check before relying on it.`
            : noMatchText(result)}
        </p>

        {matches.length > 0 && (
          <ul className={own.alternatives}>
            {matches.map((alternative, index) => (
              <li key={alternative.url} className={own.alternative}>
                <div className={own.alternativeMain}>
                  <span className={own.alternativeTitle}>
                    {alternative.title} <Badge>{alternative.site.name}</Badge>
                  </span>
                  <span className={own.alternativeMeta}>
                    <CircleCheck aria-hidden="true" className={own.inlineIcon} /> Chapter 1 matches{' '}
                    {matchText(alternative)}
                    {alternative.chapters !== null &&
                      ` · ${plural(alternative.chapters, 'chapter')}`}
                    {alternative.firstChapter && ` · “${alternative.firstChapter}”`}
                  </span>
                </div>
                {alternative.inLibrary && alternative.novelId ? (
                  <Badge tone="ok">In your library</Badge>
                ) : (
                  <Button
                    variant={index === 0 ? 'primary' : 'secondary'}
                    icon={<BookPlus aria-hidden="true" />}
                    busy={pendingUrl === alternative.url}
                    onClick={() => flow.importNow(alternative.url)}
                  >
                    Import from {alternative.site.name}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}

        {others.length > 0 && (
          <details className={own.details}>
            <summary>Other copies checked ({others.length})</summary>
            <ul className={own.detailsList}>
              {others.map((alternative) => (
                <li key={alternative.url}>
                  <strong>{alternative.site.name}</strong>: {alternative.title} —{' '}
                  {alternative.verdict === 'different'
                    ? `another translation (chapter 1 matches ${matchText(alternative)})`
                    : (alternative.problem ?? "chapter 1 couldn't be compared")}
                </li>
              ))}
            </ul>
          </details>
        )}

        <p className={own.searchedNote}>{searchedText(result)}</p>

        <div className={styles.jobActions}>
          {keepOriginal(best ? 'ghost' : 'primary')}
          {cancel}
        </div>
        {footer}
      </div>
    </div>
  );
}

function noMatchText(result: AlternativesResponse): string {
  const { original } = result;
  if (original.problem)
    return `Chapter 1 on ${original.site.name} couldn't be read, so nothing was compared. ${original.problem}`;
  if (result.alternatives.length === 0)
    return `No other site has a novel called “${original.title}”. It is probably only on ${original.site.name}.`;
  return `Other sites have “${original.title}”, but their chapter 1 is another translation.`;
}

function searchedText(result: AlternativesResponse): string {
  const ok = result.searched.filter((entry) => !entry.problem).map((entry) => entry.site.name);
  const failed = result.searched.filter((entry) => entry.problem).map((entry) => entry.site.name);
  const parts = [`Searched ${ok.length > 0 ? ok.join(', ') : 'no sites'}.`];
  if (failed.length > 0) parts.push(`Couldn't search ${failed.join(', ')} right now.`);
  return parts.join(' ');
}
