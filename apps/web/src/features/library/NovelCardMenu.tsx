import type { LibraryItem } from '@webnovel-hub/shared';
import { useQuery } from '@tanstack/react-query';
import {
  BookOpen,
  EllipsisVertical,
  Eye,
  EyeOff,
  LibraryBig,
  PencilLine,
  Star,
  Trash2,
} from 'lucide-react';
import { type Ref, useState } from 'react';
import { useNavigate } from 'react-router';
import { novelsApi } from '../../api/catalog';
import { queryKeys } from '../../app/queryClient';
import {
  IconButton,
  Menu,
  type MenuHandle,
  MenuHeader,
  MenuItem,
  MenuSeparator,
} from '../../components/ui';
import { STATUS_OPTIONS, readingTarget } from '../../lib/reading';
import { EditDetailsDialog } from '../novel/ManageNovel';
import { PublicationItem } from '../novel/Publication';
import { useSetPublication } from '../novel/manageActions';
import { useSetFavorite, useSetHidden, useSetStatus } from './libraryActions';
import styles from './NovelCard.module.css';
import { NovelShelvesDialog } from './Shelves';

/**
 * A library novel's actions in one menu (a sheet on phones): reading it, its favourite,
 * reading status, shelves, hiding it, whether it is complete, its details and deleting
 * it. It opens from its button, or from a long press or right click on the card.
 */
export function NovelCardMenu({
  item,
  handle,
  onRemove,
}: {
  item: LibraryItem;
  handle: Ref<MenuHandle>;
  onRemove: (item: LibraryItem) => void;
}) {
  const { novel, library } = item;
  const navigate = useNavigate();
  const setStatus = useSetStatus();
  const setFavorite = useSetFavorite();
  const setHidden = useSetHidden();
  const setPublication = useSetPublication();
  const [shelving, setShelving] = useState(false);
  const [editing, setEditing] = useState(false);
  const target = readingTarget(novel.id, library);

  return (
    <>
      <Menu
        handle={handle}
        trigger={(props) => (
          <IconButton
            {...props}
            size="sm"
            label={`More actions for ${novel.title}`}
            className={styles.more}
          >
            <EllipsisVertical aria-hidden="true" />
          </IconButton>
        )}
      >
        <MenuHeader>{novel.title}</MenuHeader>
        <MenuItem icon={<BookOpen aria-hidden="true" />} onSelect={() => void navigate(target.to)}>
          {target.label} · Ch. {target.chapter}
        </MenuItem>
        <MenuItem
          icon={<Star aria-hidden="true" fill={library.isFavorite ? 'currentColor' : 'none'} />}
          onSelect={() =>
            setFavorite.mutate({ novelId: novel.id, isFavorite: !library.isFavorite })
          }
        >
          {library.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
        </MenuItem>
        <MenuSeparator />
        <MenuHeader>Reading status</MenuHeader>
        {STATUS_OPTIONS.map((option) => (
          <MenuItem
            key={option.value}
            checked={library.status === option.value}
            onSelect={() => setStatus.mutate({ novelId: novel.id, status: option.value })}
          >
            {option.label}
          </MenuItem>
        ))}
        <MenuSeparator />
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
        <PublicationItem
          publication={novel.publication}
          onChange={(publication) =>
            setPublication.mutate({ novelId: novel.id, title: novel.title, publication })
          }
        />
        <MenuItem icon={<PencilLine aria-hidden="true" />} onSelect={() => setEditing(true)}>
          Edit details…
        </MenuItem>
        <MenuSeparator />
        <MenuItem
          tone="danger"
          icon={<Trash2 aria-hidden="true" />}
          onSelect={() => onRemove(item)}
        >
          Delete…
        </MenuItem>
      </Menu>
      <NovelShelvesDialog
        novelId={novel.id}
        title={novel.title}
        shelfIds={library.shelfIds}
        open={shelving}
        onClose={() => setShelving(false)}
      />
      {editing && <EditDetails novelId={novel.id} onClose={() => setEditing(false)} />}
    </>
  );
}

/** The details form, once the novel's description and tags (not on its card) are loaded. */
function EditDetails({ novelId, onClose }: { novelId: string; onClose: () => void }) {
  const { data: novel } = useQuery({
    queryKey: queryKeys.novel(novelId),
    queryFn: ({ signal }) => novelsApi.get(novelId, signal),
  });
  return novel ? <EditDetailsDialog novel={novel} open onClose={onClose} /> : null;
}
