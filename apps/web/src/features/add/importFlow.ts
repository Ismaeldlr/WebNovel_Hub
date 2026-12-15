import type { ImportConflict, SourceKey } from '@webnovel-hub/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { importsApi } from '../../api/catalog';
import { ApiError } from '../../api/client';

/**
 * Sites that are slow to import from. Before importing from one of them, the app looks for
 * the same translation on another site (comparing the first chapters) and offers it.
 */
export const CHECK_FOR_COPIES: ReadonlySet<SourceKey> = new Set(['ranobes']);

/**
 * Importing a novel by its address, from a pasted link or a search result. The job id (or
 * the address being checked for copies) goes in the page's address, so a reload keeps
 * following it.
 */
export function useImportFlow() {
  const [params, setParams] = useSearchParams();
  const [conflict, setConflict] = useState<ImportConflict | null>(null);
  const submit = useMutation({
    mutationFn: importsApi.importUrl,
    onSuccess: (id) => setParams({ job: id }, { replace: true }),
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409)
        setConflict(error.data as ImportConflict);
    },
  });

  /** Imports `url` at once. */
  const importNow = (url: string) => {
    setConflict(null);
    submit.reset();
    submit.mutate(url);
  };

  return {
    jobId: params.get('job'),
    /** The address being checked for faster copies, before it is imported. */
    checking: params.get('check'),
    submit,
    conflict,
    clearConflict: () => setConflict(null),
    importNow,
    /** Imports `url`, first looking for a faster copy when its site is slow. */
    start: (url: string, source: SourceKey | null | undefined) => {
      if (source && CHECK_FOR_COPIES.has(source)) {
        setConflict(null);
        submit.reset();
        setParams({ check: url });
      } else {
        importNow(url);
      }
    },
    reset: () => {
      setParams({}, { replace: true });
      setConflict(null);
      submit.reset();
    },
  };
}

export type ImportFlow = ReturnType<typeof useImportFlow>;

/** The message of a failed import other than "already in your library". */
export function importError(flow: ImportFlow): string | null {
  const { error } = flow.submit;
  return error && !(error instanceof ApiError && error.status === 409) ? error.message : null;
}
