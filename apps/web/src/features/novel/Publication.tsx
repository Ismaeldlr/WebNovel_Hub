import type { Publication, PublicationStatus } from '@webnovel-hub/shared';
import { CircleCheckBig, CircleDashed } from 'lucide-react';
import { MenuItem } from '../../components/ui';

/**
 * The menu item that says a novel is complete, or ongoing again. Only a choice the site
 * contradicts is kept as the reader's: otherwise the novel follows its site again (null),
 * whose later word then counts. Ongoing and unknown are checked alike.
 */
export function PublicationItem({
  publication,
  onChange,
}: {
  publication: Publication;
  onChange: (publication: PublicationStatus | null) => void;
}) {
  const next: PublicationStatus = publication.status === 'complete' ? 'ongoing' : 'complete';
  return (
    <MenuItem
      icon={
        next === 'complete' ? (
          <CircleCheckBig aria-hidden="true" />
        ) : (
          <CircleDashed aria-hidden="true" />
        )
      }
      onSelect={() =>
        onChange(
          next === 'complete'
            ? publication.site === 'complete'
              ? null
              : 'complete'
            : publication.site === 'complete'
              ? 'ongoing'
              : null,
        )
      }
    >
      {next === 'complete' ? 'Mark as complete' : 'Mark as ongoing'}
    </MenuItem>
  );
}
