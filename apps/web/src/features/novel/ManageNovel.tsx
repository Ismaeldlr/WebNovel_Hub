import { NOVEL_DETAIL_LIMITS, type NovelDetail } from '@webnovel-hub/shared';
import {
  BookDown,
  BookMarked,
  Ellipsis,
  Eye,
  EyeOff,
  FileDown,
  FileX2,
  ImageUp,
  LibraryBig,
  PencilLine,
  Trash2,
} from 'lucide-react';
import { type FormEvent, useId, useRef, useState } from 'react';
import {
  Button,
  ConfirmDialog,
  Dialog,
  Menu,
  MenuItem,
  MenuSeparator,
  TextArea,
  TextField,
  useToast,
} from '../../components/ui';
import { formatBytes, plural } from '../../lib/format';
import { useExportEpub } from '../exports/useExportEpub';
import { useSetHidden } from '../library/libraryActions';
import { NovelShelvesDialog } from '../library/Shelves';
import {
  checkCoverFile,
  useClearDownloads,
  useDeleteNovel,
  useSetPublication,
  useStorage,
  useUpdateDetails,
  useUploadCover,
} from './manageActions';
import { FetchFromDialog } from './FetchFrom';
import { PublicationItem } from './Publication';
import styles from './NovelPage.module.css';
import type { FullFetchState } from './useFullFetch';

/** The chapter a reader most likely wants to fetch from: the one after the furthest read. */
const suggestedFirstChapter = (furthest: number | null | undefined, total: number) =>
  furthest && furthest < total ? furthest + 1 : null;

/** Tags as the reader types them: separated by commas. */
const parseTags = (text: string) =>
  text
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);

/**
 * "More": the novel's less frequent actions in one menu (a sheet on phones): its shelves,
 * hiding it, fetch all chapters (or those from a chapter on), export, delete the downloaded chapters, whether it is
 * complete, edit details, change cover and delete. Only the novel's own details can be
 * edited, never chapter text.
 */
export function MoreActions({
  novel,
  fullFetch,
  className,
}: {
  novel: NovelDetail;
  fullFetch: FullFetchState;
  className?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [shelving, setShelving] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [fetchingFrom, setFetchingFrom] = useState(false);
  const clear = useClearDownloads();
  const size = useStorage(clearing).data?.novels.find((each) => each.novelId === novel.id);
  const setHidden = useSetHidden();
  const { library } = novel;
  const { storedChapters, totalChapters } = fullFetch;
  const cover = useUploadCover(novel.id);
  const exportEpub = useExportEpub({ novel, storedChapters, totalChapters });
  const destroy = useDeleteNovel(novel.id, novel.title);
  const setPublication = useSetPublication();
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  // Hidden for EPUB imports, while a fetch waits or runs, and once every chapter is stored.
  const canFetchAll = fullFetch.available && !fullFetch.active && storedChapters < totalChapters;
  // Never for EPUB imports, whose text can't be downloaded again, nor while a fetch runs.
  const canClear = fullFetch.available && !fullFetch.active && storedChapters > 0;

  return (
    <>
      <Menu
        trigger={(props) => (
          <Button
            {...props}
            variant="ghost"
            icon={<Ellipsis aria-hidden="true" />}
            busy={cover.isPending || exportEpub.isPending}
            aria-label="More actions"
            className={className}
          >
            More
          </Button>
        )}
      >
        {library && (
          <>
            <MenuItem icon={<LibraryBig aria-hidden="true" />} onSelect={() => setShelving(true)}>
              Shelves…
            </MenuItem>
            <MenuItem
              icon={library.hidden ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
              onSelect={() =>
                setHidden.mutate({ novelId: novel.id, hidden: !library.hidden, title: novel.title })
              }
            >
              {library.hidden ? 'Show in library' : 'Hide from library'}
            </MenuItem>
            <MenuSeparator />
          </>
        )}
        {canFetchAll && (
          <MenuItem icon={<BookDown aria-hidden="true" />} onSelect={fullFetch.start}>
            Fetch all chapters
          </MenuItem>
        )}
        {canFetchAll && totalChapters > 1 && (
          <MenuItem icon={<BookMarked aria-hidden="true" />} onSelect={() => setFetchingFrom(true)}>
            Fetch from chapter…
          </MenuItem>
        )}
        {storedChapters > 0 && (
          <MenuItem icon={<FileDown aria-hidden="true" />} onSelect={() => exportEpub.mutate()}>
            Export EPUB
          </MenuItem>
        )}
        {canClear && (
          <MenuItem icon={<FileX2 aria-hidden="true" />} onSelect={() => setClearing(true)}>
            Delete downloaded chapters…
          </MenuItem>
        )}
        <PublicationItem
          publication={novel.publication}
          onChange={(publication) =>
            setPublication.mutate({ novelId: novel.id, title: novel.title, publication })
          }
        />
        <MenuItem icon={<PencilLine aria-hidden="true" />} onSelect={() => setEditing(true)}>
          Edit details
        </MenuItem>
        <MenuItem icon={<ImageUp aria-hidden="true" />} onSelect={() => inputRef.current?.click()}>
          Change cover
        </MenuItem>
        <MenuSeparator />
        <MenuItem
          tone="danger"
          icon={<Trash2 aria-hidden="true" />}
          onSelect={() => setDeleting(true)}
        >
          Delete
        </MenuItem>
      </Menu>
      <input
        ref={inputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        className="visually-hidden"
        tabIndex={-1}
        aria-hidden="true"
        data-testid="cover-input"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          const problem = checkCoverFile(file);
          if (problem)
            toast({ title: "Couldn't change the cover", description: problem, tone: 'error' });
          else cover.mutate(file);
        }}
      />
      <EditDetailsDialog novel={novel} open={editing} onClose={() => setEditing(false)} />
      <FetchFromDialog
        open={fetchingFrom}
        totalChapters={totalChapters}
        suggested={suggestedFirstChapter(library?.furthestChapterNumber, totalChapters)}
        onCancel={() => setFetchingFrom(false)}
        onConfirm={(chapter) => {
          setFetchingFrom(false);
          fullFetch.startFrom(chapter);
        }}
      />
      {library && (
        <NovelShelvesDialog
          novelId={novel.id}
          title={novel.title}
          shelfIds={library.shelfIds}
          open={shelving}
          onClose={() => setShelving(false)}
        />
      )}
      <ConfirmDialog
        open={clearing}
        title="Delete the downloaded chapters?"
        confirmLabel="Delete downloads"
        tone="danger"
        busy={clear.isPending}
        onCancel={() => setClearing(false)}
        onConfirm={() =>
          clear.mutate(
            { novelId: novel.id, title: novel.title },
            { onSettled: () => setClearing(false) },
          )
        }
      >
        <p>
          The text of {plural(storedChapters, 'downloaded chapter')}
          {size ? ` (${formatBytes(size.bytes)})` : ''} is deleted from this device. “{novel.title}”
          stays in your library with its chapter list and your progress, and chapters download again
          as you read them.
        </p>
      </ConfirmDialog>
      <ConfirmDialog
        open={deleting}
        title={`Delete “${novel.title}”?`}
        confirmLabel="Delete"
        tone="danger"
        busy={destroy.isPending}
        onCancel={() => setDeleting(false)}
        onConfirm={() => destroy.mutate(undefined, { onSettled: () => setDeleting(false) })}
      >
        <p>
          Its {plural(novel.totalChapters, 'chapter')} and their stored text, its cover and your
          reading history of it are deleted from this device. It can't be undone.
        </p>
      </ConfirmDialog>
    </>
  );
}

export function EditDetailsDialog({
  novel,
  open,
  onClose,
}: {
  novel: NovelDetail;
  open: boolean;
  onClose: () => void;
}) {
  const formId = useId();
  const save = useUpdateDetails(novel.id);
  const [title, setTitle] = useState(novel.title);
  const [author, setAuthor] = useState(novel.author ?? '');
  const [description, setDescription] = useState(novel.description ?? '');
  const [tags, setTags] = useState(novel.tags.join(', '));
  const [titleProblem, setTitleProblem] = useState<string | null>(null);

  const close = () => {
    save.reset();
    setTitleProblem(null);
    onClose();
  };
  // Opening the dialog starts from the novel as it is now.
  const [shownFor, setShownFor] = useState(open);
  if (open !== shownFor) {
    setShownFor(open);
    if (open) {
      setTitle(novel.title);
      setAuthor(novel.author ?? '');
      setDescription(novel.description ?? '');
      setTags(novel.tags.join(', '));
    }
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (title.trim() === '') {
      setTitleProblem('Enter a title.');
      return;
    }
    setTitleProblem(null);
    save.mutate(
      { title, author, description, tags: parseTags(tags) },
      { onSuccess: () => onClose() },
    );
  };

  return (
    <Dialog
      open={open}
      title="Edit details"
      size="lg"
      describe={false}
      busy={save.isPending}
      onCancel={close}
      actions={
        <>
          <Button onClick={close} disabled={save.isPending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="primary" busy={save.isPending}>
            Save
          </Button>
        </>
      }
    >
      <form id={formId} className={styles.detailsForm} onSubmit={onSubmit} noValidate>
        <p className={styles.formNote}>Chapters and their text stay as the source has them.</p>
        <TextField
          label="Title"
          value={title}
          maxLength={NOVEL_DETAIL_LIMITS.title}
          error={titleProblem ?? undefined}
          onChange={(event) => setTitle(event.target.value)}
        />
        <TextField
          label="Author"
          value={author}
          maxLength={NOVEL_DETAIL_LIMITS.author}
          onChange={(event) => setAuthor(event.target.value)}
        />
        <TextArea
          label="Description"
          value={description}
          rows={8}
          maxLength={NOVEL_DETAIL_LIMITS.description}
          onChange={(event) => setDescription(event.target.value)}
        />
        <TextField
          label="Tags"
          hint="Separate tags with commas."
          value={tags}
          onChange={(event) => setTags(event.target.value)}
        />
        {save.error && (
          <p className={styles.formProblem} role="alert">
            {save.error.message}
          </p>
        )}
      </form>
    </Dialog>
  );
}
