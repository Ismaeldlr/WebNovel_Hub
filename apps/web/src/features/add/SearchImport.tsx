import { DISCOVER_QUERY_LIMITS, type DiscoverHit, type DiscoverSite } from '@webnovel-hub/shared';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, BookPlus, Search } from 'lucide-react';
import { type FormEvent, useId, useState } from 'react';
import { useSearchParams } from 'react-router';
import { discoverApi } from '../../api/catalog';
import { queryKeys } from '../../app/queryClient';
import { Badge, Button, ButtonLink, Spinner } from '../../components/ui';
import { plural } from '../../lib/format';
import styles from './AddNovelsPage.module.css';
import own from './Discover.module.css';
import { ConflictNotice } from './ConflictNotice';
import { CHECK_FOR_COPIES, type ImportFlow, importError } from './importFlow';

/** localStorage key of the sites the reader last chose to search. */
const SITES_STORAGE_KEY = 'webnovel-hub.discover-sites';
/** Hits shown per site before "Show more". */
const FIRST_HITS = 4;

function storedSites(): string[] | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(SITES_STORAGE_KEY) ?? 'null');
    return Array.isArray(value) ? value.filter((key) => typeof key === 'string') : null;
  } catch {
    return null;
  }
}

/** The sites to search: the reader's last choice, or every one this device can search. */
function useChosenSites(sites: DiscoverSite[] | undefined) {
  const [chosen, setChosen] = useState<string[] | null>(storedSites);
  const available = (sites ?? []).filter((site) => site.available);
  const keys = chosen
    ? available.filter((site) => chosen.includes(site.key)).map((site) => site.key)
    : available.map((site) => site.key);
  const toggle = (key: string) => {
    const next = keys.includes(key) ? keys.filter((other) => other !== key) : [...keys, key];
    setChosen(next);
    try {
      localStorage.setItem(SITES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Private mode: the choice lasts until the page closes.
    }
  };
  return { keys, toggle };
}

/** Add Novels → Search by name: every chosen site searched side by side. */
export function SearchImport({ flow }: { flow: ImportFlow }) {
  const [params, setParams] = useSearchParams();
  const searched = params.get('q') ?? '';
  const [value, setValue] = useState(searched);
  const [problem, setProblem] = useState<string | null>(null);
  const inputId = useId();
  const sites = useQuery({
    queryKey: queryKeys.discoverSites,
    queryFn: ({ signal }) => discoverApi.sites(signal),
    staleTime: Infinity,
  });
  const chosen = useChosenSites(sites.data);
  const failure = importError(flow);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const q = value.trim();
    if (q.length < DISCOVER_QUERY_LIMITS.minLength) {
      setProblem(
        `Type at least ${DISCOVER_QUERY_LIMITS.minLength} characters of the novel's name.`,
      );
      return;
    }
    setProblem(null);
    flow.clearConflict();
    setParams({ from: 'search', q }, { replace: true });
  };

  const toSearch = (sites.data ?? []).filter((site) => chosen.keys.includes(site.key));

  return (
    <>
      <form className={styles.form} onSubmit={onSubmit} noValidate role="search">
        <label htmlFor={inputId} className={styles.label}>
          Novel name
        </label>
        <div className={styles.inputRow}>
          <div className={styles.inputWrap} data-invalid={problem ? true : undefined}>
            <Search className={styles.inputIcon} aria-hidden="true" />
            <input
              id={inputId}
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              className={styles.input}
              placeholder="Shadow Slave, Lord of the Mysteries…"
              value={value}
              maxLength={DISCOVER_QUERY_LIMITS.maxLength}
              aria-invalid={problem ? true : undefined}
              aria-describedby={problem ? `${inputId}-problem` : `${inputId}-help`}
              onChange={(event) => {
                setValue(event.target.value);
                if (problem) setProblem(null);
              }}
            />
          </div>
          <Button
            type="submit"
            variant="primary"
            icon={<Search aria-hidden="true" />}
            disabled={chosen.keys.length === 0}
          >
            Search
          </Button>
        </div>
        {problem ? (
          <p id={`${inputId}-problem`} className={styles.problem} role="alert">
            {problem}
          </p>
        ) : (
          <p id={`${inputId}-help`} className={styles.help}>
            Each site you pick is searched by name. Pick the sites below.
          </p>
        )}

        {sites.data && (
          <fieldset className={own.sitePicker}>
            <legend className={own.sitePickerLegend}>Sites to search</legend>
            <div className={own.chips}>
              {sites.data.map((site) => (
                <button
                  key={site.key}
                  type="button"
                  className={own.chip}
                  aria-pressed={chosen.keys.includes(site.key)}
                  disabled={!site.available}
                  title={
                    !site.available
                      ? 'Only in the Windows and Android apps'
                      : site.needsWebView
                        ? 'Slower: its pages open like in a browser'
                        : site.machineTranslated
                          ? 'Machine translations'
                          : undefined
                  }
                  onClick={() => chosen.toggle(site.key)}
                >
                  {site.name}
                  {site.machineTranslated && <span className={own.chipNote}>MTL</span>}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        {sites.isError && (
          <p className={styles.problem} role="alert">
            The list of searchable sites didn't load: {sites.error.message}
          </p>
        )}
      </form>

      {failure && (
        <p className={styles.problem} role="alert">
          {failure}
        </p>
      )}
      {flow.conflict && <ConflictNotice conflict={flow.conflict} />}

      {searched && toSearch.length > 0 && (
        <section className={own.results} aria-label={`Results for “${searched}”`}>
          {toSearch.map((site) => (
            <SiteResults key={site.key} site={site} q={searched} flow={flow} />
          ))}
        </section>
      )}
    </>
  );
}

/** One site's matches, loading on their own. */
function SiteResults({ site, q, flow }: { site: DiscoverSite; q: string; flow: ImportFlow }) {
  const [expanded, setExpanded] = useState(false);
  const results = useQuery({
    queryKey: queryKeys.discoverSearch(site.key, q),
    queryFn: ({ signal }) => discoverApi.search(site.key, q, signal),
    retry: false,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  const hits = results.data?.hits ?? [];
  const shown = expanded ? hits : hits.slice(0, FIRST_HITS);

  return (
    <div className={own.siteResults} aria-busy={results.isPending || undefined}>
      <h3 className={own.siteHeading}>
        {site.name}
        {site.machineTranslated && <Badge>Machine translation</Badge>}
        <span className={own.siteStatus} role="status">
          {results.isPending ? (
            <>
              <Spinner decorative size="sm" />{' '}
              {site.needsWebView ? 'Searching (slower on this site)…' : 'Searching…'}
            </>
          ) : results.isError ? (
            ''
          ) : hits.length === 0 ? (
            'No matches'
          ) : (
            plural(hits.length, 'match', 'matches')
          )}
        </span>
      </h3>
      {results.isError && (
        <p className={own.siteError}>
          {results.error.message}{' '}
          <button type="button" className={own.linkButton} onClick={() => void results.refetch()}>
            Try again
          </button>
        </p>
      )}
      {shown.length > 0 && (
        <ul className={own.hits}>
          {shown.map((hit) => (
            <li key={hit.url}>
              <HitRow hit={hit} site={site} flow={flow} />
            </li>
          ))}
        </ul>
      )}
      {hits.length > FIRST_HITS && (
        <button type="button" className={own.linkButton} onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Show fewer' : `Show ${hits.length - FIRST_HITS} more`}
        </button>
      )}
    </div>
  );
}

function HitRow({ hit, site, flow }: { hit: DiscoverHit; site: DiscoverSite; flow: ImportFlow }) {
  const [broken, setBroken] = useState(false);
  const busy = flow.submit.isPending && flow.submit.variables === hit.url;
  const facts = [hit.author, hit.chapters !== null ? plural(hit.chapters, 'chapter') : null].filter(
    Boolean,
  );
  return (
    <div className={own.hit}>
      {hit.coverUrl && !broken ? (
        <img
          className={own.hitCover}
          src={hit.coverUrl}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
        />
      ) : (
        <div className={`${own.hitCover} ${own.hitCoverBlank}`} aria-hidden="true">
          <BookOpen />
        </div>
      )}
      <div className={own.hitMain}>
        {/* Not a link: in the apps, a site page would open in place of the app. */}
        <span className={own.hitTitle}>{hit.title}</span>
        {facts.length > 0 && <span className={own.hitMeta}>{facts.join(' · ')}</span>}
        {CHECK_FOR_COPIES.has(site.key) && !hit.inLibrary && (
          <span className={own.hitNote}>Checks other sites for a faster copy first</span>
        )}
      </div>
      {hit.inLibrary && hit.novelId ? (
        <ButtonLink to={`/novels/${hit.novelId}`} icon={<BookOpen aria-hidden="true" />} size="sm">
          Open
        </ButtonLink>
      ) : (
        <Button
          size="sm"
          variant="secondary"
          icon={<BookPlus aria-hidden="true" />}
          busy={busy}
          onClick={() => flow.start(hit.url, site.key)}
        >
          Import
        </Button>
      )}
    </div>
  );
}
