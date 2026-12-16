import { type FormEvent, useId, useState } from 'react';
import { Button, Dialog, TextField } from '../../components/ui';
import styles from './NovelPage.module.css';

/**
 * Asks which chapter to fetch from, for a reader who has read the chapters before it
 * elsewhere: only the chapters from it on are fetched, so a long novel started somewhere
 * else doesn't wait for hundreds of chapters already read.
 */
export function FetchFromDialog({
  open,
  totalChapters,
  suggested,
  busy = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  totalChapters: number;
  /** Filled in when the dialog opens; null leaves the field empty. */
  suggested: number | null;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (chapter: number) => void;
}) {
  const formId = useId();
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  // Opening the dialog starts from the suggestion.
  const [shownFor, setShownFor] = useState(false);
  if (open !== shownFor) {
    setShownFor(open);
    if (open) {
      setText(suggested === null ? '' : String(suggested));
      setProblem(null);
    }
  }

  const last = totalChapters.toLocaleString();
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const chapter = Number(text.trim());
    if (
      text.trim() === '' ||
      !Number.isInteger(chapter) ||
      chapter < 1 ||
      chapter > totalChapters
    ) {
      setProblem(`Enter a chapter number from 1 to ${last}.`);
      return;
    }
    onConfirm(chapter);
  };

  return (
    <Dialog
      open={open}
      title="Fetch from a chapter"
      describe={false}
      busy={busy}
      onCancel={onCancel}
      actions={
        <>
          <Button onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="primary" busy={busy}>
            Fetch chapters
          </Button>
        </>
      }
    >
      <form id={formId} className={styles.detailsForm} onSubmit={onSubmit} noValidate>
        <p className={styles.formNote}>
          Every chapter from this one to the last is fetched. The chapters before it are left alone;
          they still download when you open them.
        </p>
        <TextField
          label="First chapter to fetch"
          hint={`From 1 to ${last}.`}
          inputMode="numeric"
          autoComplete="off"
          data-autofocus
          value={text}
          error={problem ?? undefined}
          onChange={(event) => setText(event.target.value)}
        />
      </form>
    </Dialog>
  );
}
