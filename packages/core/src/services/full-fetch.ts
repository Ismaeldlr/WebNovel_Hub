import {
  EPUB_SOURCE,
  type ExportListResponse,
  type FullFetchRequest,
  type FullFetchResponse,
} from '@webnovel-hub/shared';
import type { Database } from '../db/database.js';
import { AppError } from '../errors.js';
import {
  cancelFullFetch,
  countStoredChapters,
  enqueueFullFetch,
  findLatestFullFetch,
  listRequestedFullFetches,
} from '../repositories/full-fetch.js';
import { findNovelSource } from '../repositories/novels.js';
import { CATALOG_MESSAGES } from './catalog.js';

export const FULL_FETCH_MESSAGES = {
  epub: 'EPUB novels have every chapter stored already.',
  allStored: 'Every chapter of this novel is stored already.',
  allStoredFrom: (from: number) =>
    `Every chapter from chapter ${from.toLocaleString('en-US')} on is stored already.`,
  noSuchChapter: (from: number, last: number) =>
    `This novel has no chapter ${from.toLocaleString('en-US')}: it has ${last.toLocaleString('en-US')} chapters.`,
  noneActive: "This novel isn't being fetched.",
} as const;

export interface FullFetchService {
  /** The novel's latest whole-novel fetch and its stored chapters (404 for an unknown novel). */
  get(novelId: string): Promise<FullFetchResponse>;
  /**
   * Queues a fetch of every chapter not stored yet, or of those from chapter
   * `fromChapter` on: 409 for an EPUB import, a novel with every one of those chapters
   * stored, or a chapter past the last. If one is already waiting or running, that one
   * is returned instead of a second one.
   */
  start(novelId: string, request?: FullFetchRequest): Promise<FullFetchResponse>;
  /** Stops the novel's fetch; 409 when none is active. */
  cancel(novelId: string): Promise<FullFetchResponse>;
  /** The novels asked to be fetched in full, to export them (the Exports page). */
  list(): Promise<ExportListResponse>;
}

/** "Fetch all chapters": queued here; the job runner paces the fetching per site. */
export function createFullFetchService(
  db: Database,
  options: { maxRetries: number },
): FullFetchService {
  async function requireSource(novelId: string): Promise<string> {
    const source = await findNovelSource(db, novelId);
    if (source === null) throw new AppError(404, CATALOG_MESSAGES.novelNotFound);
    return source;
  }

  async function describe(novelId: string): Promise<FullFetchResponse> {
    const [fetch, chapters] = await Promise.all([
      findLatestFullFetch(db, novelId),
      countStoredChapters(db, novelId),
    ]);
    return { fetch, storedChapters: chapters.stored, totalChapters: chapters.total };
  }

  return {
    async get(novelId) {
      await requireSource(novelId);
      return describe(novelId);
    },

    async start(novelId, request = {}) {
      const source = await requireSource(novelId);
      if (source === EPUB_SOURCE) throw new AppError(409, FULL_FETCH_MESSAGES.epub);
      const before = await describe(novelId);
      const active = before.fetch?.status === 'pending' || before.fetch?.status === 'running';
      const from = request.fromChapter !== undefined && request.fromChapter > 1;
      if (!active) {
        const wanted = from
          ? await countStoredChapters(db, novelId, request.fromChapter)
          : { stored: before.storedChapters, total: before.totalChapters };
        if (from && wanted.total === 0) {
          throw new AppError(
            409,
            FULL_FETCH_MESSAGES.noSuchChapter(request.fromChapter!, before.totalChapters),
          );
        }
        if (wanted.stored >= wanted.total) {
          throw new AppError(
            409,
            from
              ? FULL_FETCH_MESSAGES.allStoredFrom(request.fromChapter!)
              : FULL_FETCH_MESSAGES.allStored,
          );
        }
      }
      await enqueueFullFetch(db, {
        novelId,
        source,
        maxRetries: options.maxRetries,
        ...(from && { fromChapter: request.fromChapter }),
      });
      return describe(novelId);
    },

    async cancel(novelId) {
      await requireSource(novelId);
      if ((await cancelFullFetch(db, novelId)) === 'none') {
        throw new AppError(409, FULL_FETCH_MESSAGES.noneActive);
      }
      return describe(novelId);
    },

    async list() {
      return { items: await listRequestedFullFetches(db) };
    },
  };
}
