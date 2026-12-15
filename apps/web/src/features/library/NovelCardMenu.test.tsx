import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LONG_PRESS_MS } from '../../lib/longPress';
import { addNovel, fakeApi } from '../../test/fakeApi';
import { renderApp } from '../../test/renderApp';

const touch = { pointerType: 'touch', isPrimary: true, clientX: 40, clientY: 40 };
const menuOf = (title: string) =>
  screen.findByRole('menu', { name: `More actions for ${title}` }, { timeout: 2_000 });

describe("A library novel's actions", () => {
  it('open from a long press on its card, and the press opens nothing else', async () => {
    const api = fakeApi();
    const id = addNovel(api, { title: 'The Long Road', library: { status: 'reading' } });
    renderApp('/library');
    const card = await screen.findByRole('article', { name: 'The Long Road' });
    const title = within(card).getByRole('link', { name: 'The Long Road' });

    // A finger that moves is scrolling: nothing opens.
    fireEvent.pointerDown(title, touch);
    fireEvent.pointerMove(title, { ...touch, clientY: 90 });
    await new Promise((resolve) => setTimeout(resolve, LONG_PRESS_MS + 100));
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.pointerUp(title, touch);

    fireEvent.pointerDown(title, touch);
    const menu = await menuOf('The Long Road');
    fireEvent.pointerUp(title, touch);
    fireEvent.click(title); // the tap that ends the press
    expect(menu).toBeVisible();
    expect(screen.getByRole('heading', { name: 'My Library' })).toBeVisible();
    expect(within(menu).getByRole('menuitemradio', { name: 'Reading' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    fireEvent.keyDown(menu, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());

    // A press whose lifting sends no click: the menu's first tap still works (React passes
    // the menu's clicks up to the card).
    fireEvent.pointerDown(title, touch);
    const again = await menuOf('The Long Road');
    fireEvent.pointerUp(title, touch);
    fireEvent.click(within(again).getByRole('menuitem', { name: 'Add to favorites' }));
    await waitFor(() => expect(api.library.get(id)?.isFavorite).toBe(true));
  }, 15_000);

  it("open from a right click or the card's button, and mark the novel complete", async () => {
    const api = fakeApi();
    const id = addNovel(api, { title: 'The Long Road', library: {}, siteStatus: 'ongoing' });
    const { user } = renderApp('/library');
    const card = await screen.findByRole('article', { name: 'The Long Road' });
    expect(within(card).queryByText('Complete')).toBeNull();

    fireEvent.contextMenu(card);
    await user.click(
      within(await menuOf('The Long Road')).getByRole('menuitem', { name: 'Mark as complete' }),
    );
    expect(await within(card).findByText('Complete')).toBeVisible();
    expect(api.novels.get(id)?.novel.publication).toEqual({
      status: 'complete',
      site: 'ongoing',
      reader: 'complete',
    });
    expect(await screen.findByText('“The Long Road” is complete')).toBeVisible();

    // Ongoing is what the site says: the novel follows its site again.
    await user.click(within(card).getByRole('button', { name: 'More actions for The Long Road' }));
    await user.click(
      within(await menuOf('The Long Road')).getByRole('menuitem', { name: 'Mark as ongoing' }),
    );
    await waitFor(() => expect(within(card).queryByText('Complete')).toBeNull());
    expect(api.novels.get(id)?.novel.publication.reader).toBeNull();
  }, 15_000);

  it('change the reading status, and ask before deleting', async () => {
    const api = fakeApi();
    const id = addNovel(api, { title: 'Invisible Dragon', library: { status: 'reading' } });
    const { user } = renderApp('/library');
    const card = await screen.findByRole('article', { name: 'Invisible Dragon' });

    fireEvent.contextMenu(card);
    await user.click(
      within(await menuOf('Invisible Dragon')).getByRole('menuitemradio', { name: 'On hold' }),
    );
    await waitFor(() => expect(api.library.get(id)?.status).toBe('on_hold'));

    fireEvent.contextMenu(card);
    await user.click(
      within(await menuOf('Invisible Dragon')).getByRole('menuitem', { name: 'Delete…' }),
    );
    expect(screen.getByRole('dialog', { name: 'Delete “Invisible Dragon”?' })).toBeVisible();
  }, 15_000);
});
