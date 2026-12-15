import { useQuery } from '@tanstack/react-query';
import { BookPlus, CircleCheck, Info, Link2 } from 'lucide-react';
import { type FormEvent, useId, useState } from 'react';
import { useSearchParams } from 'react-router';
import { getSources } from '../../api/catalog';
import { queryKeys } from '../../app/queryClient';
import { Badge, Button, Tabs, tabPanelProps } from '../../components/ui';
import { PageHeader } from '../pages/PageHeader';
import styles from './AddNovelsPage.module.css';
import { AlternativesCheck } from './AlternativesCheck';
import { ConflictNotice } from './ConflictNotice';
import { DownloadsTracker } from './DownloadsTracker';
import { EpubImport } from './EpubImport';
import { ImportJob } from './ImportJob';
import { type ImportFlow, importError, useImportFlow } from './importFlow';
import { RecentImports } from './RecentImports';
import { SearchImport } from './SearchImport';
import { SupportedSites } from './SupportedSites';
import { checkUrl } from './urlCheck';
import { useWtrLabNotice } from './wtrLabNotice';

/** The host of an address, without `www.`, or null. */
function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

type Method = 'url' | 'search' | 'epub';

const METHODS: readonly Method[] = ['url', 'search', 'epub'];

/** Add Novels: import by URL, by searching the sites, or from an EPUB file. */
export function AddNovelsPage() {
  const [params, setParams] = useSearchParams();
  const from = params.get('from');
  const method: Method = METHODS.find((option) => option === from) ?? 'url';
  const flow = useImportFlow();

  return (
    <>
      <PageHeader
        title="Add Novels"
        lead="Paste the address of a novel, search the supported sites by name, or upload an EPUB, and it joins your library."
      />
      <div className={styles.layout}>
        <Tabs
          label="How to add a novel"
          idPrefix="add"
          tabs={[
            { id: 'url', label: 'From a link' },
            { id: 'search', label: 'Search by name' },
            { id: 'epub', label: 'From an EPUB file' },
          ]}
          selected={method}
          onSelect={(next) => setParams(next === 'url' ? {} : { from: next }, { replace: true })}
        />
        <div {...tabPanelProps('add', method)} className={styles.panel}>
          {method === 'url' ? (
            <UrlImport flow={flow} />
          ) : method === 'search' ? (
            <SearchImport flow={flow} />
          ) : (
            <EpubImport />
          )}
        </div>
        <DownloadsTracker />
        <RecentImports />
      </div>
    </>
  );
}

function UrlImport({ flow }: { flow: ImportFlow }) {
  const sources = useQuery({
    queryKey: queryKeys.sources,
    queryFn: ({ signal }) => getSources(signal),
  });
  const [value, setValue] = useState('');
  const [touched, setTouched] = useState(false);
  const inputId = useId();
  const { submit, conflict } = flow;

  const check = checkUrl(value, sources.data);
  useWtrLabNotice(check.kind === 'ready' ? check.source?.key : undefined);
  const showProblem = touched && (check.kind === 'invalid' || check.kind === 'unsupported');
  const serverError = importError(flow);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (check.kind === 'ready') flow.start(check.url, check.source?.key);
  };

  const reset = () => {
    flow.reset();
    setValue('');
    setTouched(false);
  };

  if (flow.jobId) return <ImportJob jobId={flow.jobId} onRetry={flow.importNow} onDone={reset} />;
  if (flow.checking) {
    const site = sources.data?.find((source) =>
      source.hosts.some((host) => hostOf(flow.checking ?? '') === host),
    );
    return (
      <AlternativesCheck url={flow.checking} siteName={site?.name ?? 'This site'} flow={flow} />
    );
  }

  const describedBy = [`${inputId}-help`, showProblem || serverError ? `${inputId}-problem` : null]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <label htmlFor={inputId} className={styles.label}>
          Novel address
        </label>
        <div className={styles.inputRow}>
          <div className={styles.inputWrap} data-invalid={showProblem || undefined}>
            <Link2 className={styles.inputIcon} aria-hidden="true" />
            <input
              id={inputId}
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              className={styles.input}
              placeholder="https://www.royalroad.com/fiction/…"
              value={value}
              aria-invalid={showProblem || undefined}
              aria-describedby={describedBy}
              onChange={(event) => {
                setValue(event.target.value);
                flow.clearConflict();
                if (submit.isError) submit.reset();
              }}
              onBlur={() => setTouched(value.trim() !== '')}
            />
            {check.kind === 'ready' && check.source && (
              <span className={styles.detected} aria-live="polite">
                <Badge tone="ok" icon={<CircleCheck aria-hidden="true" />}>
                  {check.source.name}
                </Badge>
              </span>
            )}
          </div>
          <Button
            type="submit"
            variant="primary"
            icon={<BookPlus aria-hidden="true" />}
            busy={submit.isPending}
          >
            Import
          </Button>
        </div>

        <p id={`${inputId}-help`} className={styles.help}>
          Paste the novel's page, or any of its chapters
          {sources.data ? ', from one of the supported sites listed below.' : '.'}
        </p>

        {(showProblem || serverError) && (
          <p id={`${inputId}-problem`} className={styles.problem} role="alert">
            {serverError ??
              (check.kind === 'invalid' || check.kind === 'unsupported' ? check.message : '')}
          </p>
        )}

        {conflict && <ConflictNotice conflict={conflict} />}

        {sources.isError && (
          <p className={styles.help}>
            <Info aria-hidden="true" className={styles.inlineIcon} /> The list of supported sites
            didn't load, so the address will be checked when you import it.
          </p>
        )}
      </form>
      {sources.data && <SupportedSites sources={sources.data} />}
    </>
  );
}
