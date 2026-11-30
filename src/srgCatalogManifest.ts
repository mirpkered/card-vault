export type SrgPlatformId = 'nintendo-switch' | 'nintendo-switch-2';

export type SrgReleaseSeed = {
  platformId: SrgPlatformId;
  releaseNumber: string;
  gameTitle: string;
  sourceUrl: string;
  releaseDate?: string;
};

/** Official individual trading-card product listings checked on 2026-11-30. */
export const initialSrgReleaseSeeds: SrgReleaseSeed[] = [
  { platformId: 'nintendo-switch', releaseNumber: '152', gameTitle: 'Out of Sight', sourceUrl: 'https://superraregames.com/products/tc-152-out-of-sight-trading-card-booster-pack', releaseDate: '2026-03-12' },
  { platformId: 'nintendo-switch', releaseNumber: '153', gameTitle: 'Savant - Ascent REMIX', sourceUrl: 'https://superraregames.com/products/tc-153-savant-ascent-remix-trading-card-booster-pack', releaseDate: '2026-03-26' },
  { platformId: 'nintendo-switch', releaseNumber: '154', gameTitle: 'Toree & Friends Collection', sourceUrl: 'https://superraregames.com/products/tc-154-toree-friends-collection-trading-card-booster-pack', releaseDate: '2026-04-09' },
  { platformId: 'nintendo-switch', releaseNumber: '155', gameTitle: 'Home Safety Hotline', sourceUrl: 'https://superraregames.com/products/tc-155-home-safety-hotline-trading-card-booster-pack', releaseDate: '2026-05-07' },
  { platformId: 'nintendo-switch', releaseNumber: '156', gameTitle: 'Bloodshed', sourceUrl: 'https://superraregames.com/products/tc-156-bloodshed-trading-card-booster-pack', releaseDate: '2026-05-21' },
  { platformId: 'nintendo-switch', releaseNumber: '157', gameTitle: 'Platypus Reclayed', sourceUrl: 'https://superraregames.com/products/tc-157-platypus-reclayed-trading-card-booster-pack', releaseDate: '2026-06-04' },
  { platformId: 'nintendo-switch', releaseNumber: '158', gameTitle: 'Chained Echoes Complete Edition', sourceUrl: 'https://superraregames.com/products/tc-158-chained-echoes-trading-card-booster-pack', releaseDate: '2026-06-18' },
  { platformId: 'nintendo-switch', releaseNumber: '159', gameTitle: 'Sticky Business', sourceUrl: 'https://superraregames.com/products/tc-159-sticky-business-trading-card-booster-pack', releaseDate: '2026-07-09' },
  { platformId: 'nintendo-switch', releaseNumber: '160', gameTitle: 'Little Misfortune', sourceUrl: 'https://superraregames.com/products/tc-160-little-misfortune-trading-card-booster-pack', releaseDate: '2026-07-23' },
  { platformId: 'nintendo-switch', releaseNumber: '161', gameTitle: 'The Golden Idol Saga', sourceUrl: 'https://superraregames.com/products/tc-161-the-golden-idol-saga-trading-card-booster-pack', releaseDate: '2026-08-27' },
  { platformId: 'nintendo-switch', releaseNumber: '162', gameTitle: 'Escape from Ever After', sourceUrl: 'https://superraregames.com/products/tc-162-escape-from-ever-after-trading-card-booster-pack', releaseDate: '2026-09-10' },
  { platformId: 'nintendo-switch', releaseNumber: '163', gameTitle: 'Wax Heads', sourceUrl: 'https://superraregames.com/products/tc-163-wax-heads-trading-card-booster-pack', releaseDate: '2026-10-08' },
  { platformId: 'nintendo-switch', releaseNumber: '164', gameTitle: 'KILL KNIGHT', sourceUrl: 'https://superraregames.com/products/tc-164-kill-knight-trading-card-booster-pack', releaseDate: '2026-11-12' },
  { platformId: 'nintendo-switch-2', releaseNumber: '001', gameTitle: "Minishoot' Adventures", sourceUrl: 'https://superraregames.com/products/switch-2-tc-001-toree-friends-collection-trading-card-pack', releaseDate: '2026-04-23' },
  { platformId: 'nintendo-switch-2', releaseNumber: '002', gameTitle: 'The Midnight Walk', sourceUrl: 'https://superraregames.com/products/sw2-tc-02-the-midnight-walk-trading-card-pack', releaseDate: '2026-08-13' },
  { platformId: 'nintendo-switch-2', releaseNumber: '003', gameTitle: 'Haste', sourceUrl: 'https://superraregames.com/products/sw2-tc-03-haste-trading-card-pack', releaseDate: '2026-10-29' },
  { platformId: 'nintendo-switch-2', releaseNumber: '004', gameTitle: 'Little Rocket Lab', sourceUrl: 'https://superraregames.com/products/sw2-tc-04-little-rocket-lab-trading-card-pack', releaseDate: '2026-11-26' },
];
