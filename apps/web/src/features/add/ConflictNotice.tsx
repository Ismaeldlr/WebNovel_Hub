import type { ImportConflict } from '@webnovel-hub/shared';
import { BookOpen } from 'lucide-react';
import { ButtonLink } from '../../components/ui';
import styles from './AddNovelsPage.module.css';

/** This exact address is already in the library. */
export function ConflictNotice({ conflict }: { conflict: ImportConflict }) {
  return (
    <div className={styles.conflict} role="status">
      <p>
        <strong>“{conflict.title}” is already in your library.</strong>
      </p>
      <div className={styles.jobActions}>
        <ButtonLink to={`/novels/${conflict.novelId}`} icon={<BookOpen aria-hidden="true" />}>
          Open
        </ButtonLink>
      </div>
    </div>
  );
}
