import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SRG_SET_ID, type CardDefinition, type CardSet, type CardVariant, type Ownership } from '../domain';
import { CardTile } from './App';

const card: CardDefinition = { id: 'set:final-fantasy:01-001', setId: 'set:final-fantasy', number: '01-001', name: 'Sample Hero', rarity: 'L' };
const sets: CardSet[] = [{ id: SRG_SET_ID, seriesId: 'series:srg-switch', name: 'Nintendo Switch releases', tracked: true }];
const variants: CardVariant[] = [
  { id: `${card.id}:normal`, cardId: card.id, name: 'Normal', treatment: 'normal', imageUrls: [{ url: 'https://example.com/normal.jpg', source: 'verified-remote' }] },
  { id: `${card.id}:foil`, cardId: card.id, name: 'Foil', treatment: 'foil', imageUrls: [{ url: 'https://example.com/foil.jpg', source: 'verified-remote' }], imageNote: 'Foil finish is not shown in this image.' },
  { id: `${card.id}:full-art`, cardId: card.id, name: 'Full Art', treatment: 'full-art', imageUrls: [{ url: 'https://example.com/full-art.jpg', source: 'verified-remote' }] },
];

afterEach(cleanup);

describe('Boolean ownership controls across views', () => {
  it.each(['gallery', 'list', 'checklist'] as const)('toggles Owned immediately in %s view', (view) => {
    const onOwnershipChange = vi.fn();
    render(<CardTile card={card} inventory={[]} variants={variants} sets={sets} view={view} itemLabel="card" onOpen={vi.fn()} onOwnershipChange={onOwnershipChange}/>);
    const tile = screen.getByRole('article');
    const owned = within(tile).getByRole('checkbox', { name: 'Owned' });
    expect(owned).not.toBeChecked();
    fireEvent.click(owned);
    expect(onOwnershipChange).toHaveBeenCalledWith(card, 'owned', true);
    expect(within(tile).queryByText(/Personal|Dupes|Incoming|Duplicate/i)).not.toBeInTheDocument();
  });

  it('lets a non-finish artwork selector change the image without changing ownership', () => {
    const onOwnershipChange = vi.fn();
    const onOpen = vi.fn();
    render(<CardTile card={card} inventory={[]} variants={variants} sets={sets} view="gallery" itemLabel="card" onOpen={onOpen} onOwnershipChange={onOwnershipChange}/>);
    const tile = screen.getByRole('article');
    const finishes = within(tile).getByRole('group', { name: 'Sample Hero owned finish' });
    expect(within(finishes).getByRole('button', { name: 'Set owned finish to Normal' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(finishes).getByRole('button', { name: 'Set owned finish to Foil' })).toHaveAttribute('aria-pressed', 'false');
    expect(within(tile).getByRole('img')).toHaveAttribute('alt', 'Sample Hero · Normal');
    expect(within(tile).getByRole('img')).toHaveAttribute('referrerpolicy', 'no-referrer');
    const versions = within(tile).getByRole('group', { name: 'Sample Hero image version' });
    fireEvent.click(within(versions).getByRole('button', { name: 'Show Full Art image' }));
    expect(within(tile).getByRole('img')).toHaveAttribute('src', 'https://example.com/full-art.jpg');
    expect(onOwnershipChange).not.toHaveBeenCalled();
    fireEvent.click(within(tile).getByRole('button', { name: 'Open card: Sample Hero, showing Full Art' }));
    expect(onOpen).toHaveBeenCalledWith(`${card.id}:full-art`);
  });

  it('saves a selected Normal or Foil finish and restores it from persisted inventory', () => {
    const onFinishChange = vi.fn();
    const { unmount } = render(<CardTile card={card} inventory={[]} variants={variants} sets={sets} view="gallery" itemLabel="card" onOpen={vi.fn()} onOwnershipChange={vi.fn()} onFinishChange={onFinishChange}/>);
    const tile = screen.getByRole('article');
    const foil = within(tile).getByRole('button', { name: 'Set owned finish to Foil' });
    fireEvent.click(foil);
    expect(onFinishChange).toHaveBeenCalledWith(card, 'foil');
    expect(foil).toHaveAttribute('aria-pressed', 'true');
    expect(within(tile).getByText('Selected finish: Foil')).toBeInTheDocument();
    expect(within(tile).getByRole('img')).toHaveAttribute('src', 'https://example.com/foil.jpg');
    unmount();

    render(<CardTile card={card} inventory={[{ cardId: card.id, owned: true, ownedFinish: 'foil', updatedAt: 'saved' }]} variants={variants} sets={sets} view="gallery" itemLabel="card" onOpen={vi.fn()} onOwnershipChange={vi.fn()} onFinishChange={onFinishChange}/>);
    const restored = screen.getByRole('article');
    expect(within(restored).getByRole('button', { name: 'Set owned finish to Foil' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(restored).getByRole('img')).toHaveAttribute('alt', 'Sample Hero · Foil');
    expect(within(restored).getByRole('checkbox', { name: 'Owned' })).toBeChecked();
  });

  it('defaults legacy owned cards with no recorded finish to Normal while explaining the value is unsaved', () => {
    render(<CardTile card={card} inventory={[{ cardId: card.id, owned: true, updatedAt: 'legacy' }]} variants={variants} sets={sets} view="gallery" itemLabel="card" onOpen={vi.fn()} onOwnershipChange={vi.fn()}/>);
    const tile = screen.getByRole('article');
    const finishes = within(tile).getByRole('group', { name: 'Sample Hero owned finish' });
    expect(within(finishes).getByRole('button', { name: 'Set owned finish to Normal' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(finishes).getByRole('button', { name: 'Set owned finish to Foil' })).toHaveAttribute('aria-pressed', 'false');
    expect(within(tile).getByText('Finish not recorded · Normal is selected by default; choose Foil if applicable.')).toBeInTheDocument();
  });

  it('renders HTML-encoded ampersands in existing collectible names as ampersands', () => {
    const encodedCard = { ...card, name: 'Ovjang &amp; Mnejing' };
    render(<CardTile card={encodedCard} inventory={[]} variants={variants} sets={sets} view="gallery" itemLabel="card" onOpen={vi.fn()} onOwnershipChange={vi.fn()}/>);
    const tile = screen.getByRole('article');
    expect(within(tile).getByRole('button', { name: 'Ovjang & Mnejing' })).toBeInTheDocument();
    expect(within(tile).queryByText(/&amp;/)).not.toBeInTheDocument();
  });

  it('keeps official art first and moves to an exact private fallback after its retry fails', () => {
    const fallback = 'https://cdn.example.com/exact-printing.png';
    render(<CardTile card={card} personalCardFallback={fallback} inventory={[]} variants={variants} sets={sets} view="gallery" itemLabel="card" onOpen={vi.fn()} onOwnershipChange={vi.fn()}/>);
    const article = screen.getByRole('article');
    const primary = within(article).getByRole('img', { name: 'Sample Hero · Normal' });
    expect(primary).toHaveAttribute('src', 'https://example.com/normal.jpg');
    fireEvent.error(primary);
    fireEvent.error(within(article).getByRole("img"));
    expect(within(article).getByRole('img')).toHaveAttribute('src', fallback);
    expect(within(article).getByRole('checkbox', { name: 'Owned' })).not.toBeChecked();
  });

  it('retries an unavailable remote card image once and then shows an accessible placeholder', () => {
    render(<CardTile card={card} inventory={[]} variants={variants} sets={sets} view="gallery" itemLabel="card" onOpen={vi.fn()} onOwnershipChange={vi.fn()}/>);
    const image = screen.getByRole('img', { name: 'Sample Hero · Normal' });
    fireEvent.error(image);
    const retry = screen.getByRole('img', { name: 'Sample Hero · Normal' });
    expect(retry.getAttribute('src')).toContain('__ce_image_retry=');
    fireEvent.error(retry);
    expect(screen.getByRole('img', { name: 'IMAGE UNAVAILABLE: Sample Hero · Normal' })).toBeInTheDocument();
  });

  it('displays only the two requested independent checkboxes on SRG card 5', () => {
    const srgCard: CardDefinition = { id: `${SRG_SET_ID}:game-one:5`, setId: SRG_SET_ID, number: '5', name: 'Card 5', slot: 'numbered' };
    const onOwnershipChange = vi.fn();
    const { rerender } = render(<CardTile card={srgCard} inventory={[]} variants={[]} sets={sets} view="gallery" itemLabel="card" onOpen={vi.fn()} onOwnershipChange={onOwnershipChange}/>);
    const tile = screen.getByRole('article');
    const owned = within(tile).getByRole('checkbox', { name: 'Owned' });
    const holo = within(tile).getByRole('checkbox', { name: 'Holo' });
    expect(owned).not.toBeChecked();
    expect(holo).not.toBeChecked();
    fireEvent.click(holo);
    expect(onOwnershipChange).toHaveBeenCalledWith(srgCard, 'holo', true);
    rerender(<CardTile card={srgCard} inventory={[{ cardId: srgCard.id, owned: false, variantOwnership: { 'variant:super-rare-games:holo': true }, updatedAt: 'now' }]} variants={[]} sets={sets} view="gallery" itemLabel="card" onOpen={vi.fn()} onOwnershipChange={onOwnershipChange}/>);
    expect(within(screen.getByRole('article')).getByRole('checkbox', { name: 'Owned' })).not.toBeChecked();
    expect(within(screen.getByRole('article')).getByRole('checkbox', { name: 'Holo' })).toBeChecked();
  });

  it('does not render Holo for another Super Rare card or an unrelated set', () => {
    const srgCard: CardDefinition = { id: `${SRG_SET_ID}:game-one:4`, setId: SRG_SET_ID, number: '4', name: 'Card 4', slot: 'numbered' };
    const onOwnershipChange = vi.fn();
    const { rerender } = render(<CardTile card={srgCard} inventory={[]} variants={[]} sets={sets} view="list" itemLabel="card" onOpen={vi.fn()} onOwnershipChange={onOwnershipChange}/>);
    expect(screen.getAllByRole('checkbox').map((input) => input.getAttribute('aria-label'))).toEqual(['Owned']);
    rerender(<CardTile card={card} inventory={[]} variants={[]} sets={sets} view="list" itemLabel="card" onOpen={vi.fn()} onOwnershipChange={onOwnershipChange}/>);
    expect(screen.getAllByRole('checkbox').map((input) => input.getAttribute('aria-label'))).toEqual(['Owned']);
  });

  it('persists the controlled checkbox state through a JSON reload', () => {
    const original: Ownership[] = [{ cardId: card.id, owned: true, updatedAt: '2026-11-27T00:00:00.000Z' }];
    const reloaded = JSON.parse(JSON.stringify(original)) as Ownership[];
    render(<CardTile card={card} inventory={reloaded} variants={[]} sets={sets} view="checklist" itemLabel="card" onOpen={vi.fn()} onOwnershipChange={vi.fn()}/>);
    expect(screen.getByRole('checkbox', { name: 'Owned' })).toBeChecked();
  });
});
