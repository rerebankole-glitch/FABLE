import React, { useMemo, useState } from 'react';
import { audio } from '../game/audio/Audio';
import { mt, mn } from './market-i18n';
import { StoreIcon } from './StoreIcon';

const worldBackdrop = new URL('./assets/marketplace/world-sunset.webp', import.meta.url).href;
const cityArt = new URL('./assets/marketplace/city-sunset.webp', import.meta.url).href;
const skyblockArt = new URL('./assets/marketplace/skyblock.webp', import.meta.url).href;
const medievalArt = new URL('./assets/marketplace/medieval.webp', import.meta.url).href;
const rlcraftArt = new URL('./assets/marketplace/rlcraft.webp', import.meta.url).href;
const nightArt = new URL('../../site/assets/shot-night.webp', import.meta.url).href;
const creativeArt = new URL('../../site/assets/shot-creative.webp', import.meta.url).href;
const overworldArt = new URL('../../site/assets/shot-overworld.webp', import.meta.url).href;

export type MarketplaceCatalogTab = 'featured' | 'worlds' | 'packs' | 'modpacks' | 'skins' | 'library';
export type MarketplaceCatalogView = 'featured' | 'modpacks';

type FeaturedFilter = 'all' | 'adventure' | 'resource-packs' | 'modpacks' | 'skin-packs' | 'mini-games' | 'free';
type ModpackFilter = 'all' | 'adventure' | 'tech' | 'skyblock' | 'vanilla' | 'hardcore' | 'magic';
type ModLoader = 'all' | 'forge' | 'fabric' | 'complete';
type ListingKind = 'World Map' | 'Resource Pack' | 'Modpack' | 'Skin Pack' | 'Mini-Game';
type ListingCategory = 'Adventure Maps' | 'Resource Packs' | 'Modpacks (Exclusive!)' | 'Skin Packs' | 'Mini-Games' | 'Free Content';

export interface MarketplaceListing {
  id: string;
  title: string;
  creator: string;
  kind: ListingKind;
  rating: number;
  reviewCount: string;
  price: number;
  image: string;
  imageAlt: string;
  cardMark?: string;
  genre: string;
  categories: ListingCategory[];
  modpackTags?: ModpackFilter[];
  loader?: 'Forge' | 'Fabric' | 'Forge / Fabric';
  version?: string;
  tags: string[];
  description: string;
  bullets: string[];
  contentType: string;
  downloadSize: string;
  compatibility: string;
  recommendedRam: string;
  languages: string;
  gallery: string[];
  includes?: string;
}

const skyblock: MarketplaceListing = {
  id: 'skyblock-adventures',
  title: 'Skyblock Adventures',
  creator: 'Noxcrew',
  kind: 'World Map',
  rating: 4.9,
  reviewCount: '1,432',
  price: 830,
  image: skyblockArt,
  imageAlt: 'Floating grass islands linked by bridges beneath a bright Minecraft sky',
  cardMark: 'SKYBLOCK ADVENTURES',
  genre: 'Adventure / Survival World',
  categories: ['Adventure Maps', 'Mini-Games'],
  tags: ['Singleplayer / Multiplayer', 'Custom Quests', '12 Floating Islands', 'Java 1.21.x'],
  description: 'Take to the skies in this ultimate skyblock survival challenge.',
  bullets: [
    '12 uniquely themed floating islands to explore and conquer',
    'Custom quest book with over 50 achievements and rewards',
    'Custom Nether and End floating island dimensions',
    'Rare custom trades, hidden dungeon vaults, and custom mobs',
    'Full multiplayer support for you and your friends',
  ],
  contentType: 'Adventure World Map',
  downloadSize: '42.4 MB',
  compatibility: 'Minecraft Java 1.21.1+',
  recommendedRam: '2 GB+',
  languages: 'English, Spanish, German, French, Japanese',
  gallery: [skyblockArt, cityArt, medievalArt, rlcraftArt],
  includes: 'Includes Custom Resource Pack & 10 Skins',
};

const alcraft: MarketplaceListing = {
  id: 'alcraft-official',
  title: 'RLCraft Official',
  creator: 'Shivaxi',
  kind: 'Modpack',
  rating: 4.8,
  reviewCount: '24.1k',
  price: 1280,
  image: rlcraftArt,
  imageAlt: 'A ruined stone tower in a forested survival world',
  cardMark: 'RLCRAFT',
  genre: 'Survival RPG · 150+ mods',
  categories: ['Modpacks (Exclusive!)', 'Adventure Maps'],
  modpackTags: ['adventure', 'hardcore', 'magic'],
  loader: 'Forge',
  version: '1.21.x',
  tags: ['Hardcore Survival', '150+ Mods', 'Bosses & Dungeons', 'Forge 1.21.x'],
  description: 'A dangerous survival adventure where every expedition feels like a story.',
  bullets: [
    'Explore sprawling structures, dungeons, and ruined keeps',
    'Face new creatures, bosses, and challenging progression',
    'A curated survival RPG experience with 150+ compatible mods',
    'Includes a ready-to-play world and guided quest path',
  ],
  contentType: 'Complete Modpack',
  downloadSize: '1.8 GB',
  compatibility: 'Minecraft Java 1.21.x · Forge',
  recommendedRam: '6 GB+',
  languages: 'English',
  gallery: [rlcraftArt, medievalArt, cityArt, worldBackdrop],
  includes: '150+ mods · Quest book · Custom world',
};

const featuredGrid: MarketplaceListing[] = [
  {
    id: 'faithful-32x', title: 'Faithful 32x', creator: 'Vattic & Team', kind: 'Resource Pack', rating: 4.9, reviewCount: '8,240', price: 480,
    image: worldBackdrop, imageAlt: 'Warm sunset falling across a block-built forest and river', cardMark: 'FAITHFUL 32x',
    genre: 'Resource Pack', categories: ['Resource Packs'], tags: ['32× Resolution', 'Vanilla+', 'Java 1.21.x'],
    description: 'The familiar block-world look, with twice the texture detail and a carefully faithful style.',
    bullets: ['Crisp 32× textures across blocks and items', 'Keeps the classic colour palette and familiar silhouettes', 'Optimized for everyday survival worlds'],
    contentType: 'Resource Pack', downloadSize: '18.6 MB', compatibility: 'Minecraft Java 1.21.x', recommendedRam: '2 GB+', languages: 'Language independent',
    gallery: [worldBackdrop, cityArt, overworldArt, nightArt], includes: '32× block and item textures',
  },
  {
    id: 'medieval-kingdom', title: 'Medieval Kingdom', creator: 'Spark Universe', kind: 'World Map', rating: 4.7, reviewCount: '932', price: 960,
    image: medievalArt, imageAlt: 'A bustling medieval village square with stalls and a stone castle', cardMark: 'MEDIEVAL KINGDOM',
    genre: 'World', categories: ['Adventure Maps', 'Mini-Games'], tags: ['Questing', 'Castle City', 'Multiplayer', 'Java 1.21.x'],
    description: 'Wander a lively medieval city filled with markets, hidden paths, and stories to uncover.',
    bullets: ['Explore a hand-built castle town and lively market district', 'Meet villagers and uncover side quests', 'Designed for solo play or a small group of friends'],
    contentType: 'Adventure World Map', downloadSize: '68.2 MB', compatibility: 'Minecraft Java 1.21.x', recommendedRam: '3 GB+', languages: 'English, German, French',
    gallery: [medievalArt, cityArt, skyblockArt, rlcraftArt], includes: 'Custom structures & quest route',
  },
  alcraft,
  {
    id: 'classic-steampunk', title: 'Classic Steampunk', creator: 'Genewode One', kind: 'Resource Pack', rating: 4.6, reviewCount: '678', price: 720,
    image: nightArt, imageAlt: 'A block-built world at night with warm lantern light', cardMark: 'CLASSIC STEAMPUNK',
    genre: 'Mash-up', categories: ['Resource Packs'], tags: ['Steampunk', 'Copper & Brass', 'Java 1.21.x'],
    description: 'Copper gears, brass fittings, and industrial details bring a warm steampunk mood to your world.',
    bullets: ['A coordinated copper-and-brass block palette', 'Reworked tools, utility blocks, and decorative details', 'Made to pair with exploration and builder worlds'],
    contentType: 'Resource Pack', downloadSize: '24.7 MB', compatibility: 'Minecraft Java 1.21.x', recommendedRam: '2 GB+', languages: 'Language independent',
    gallery: [nightArt, worldBackdrop, medievalArt, cityArt], includes: 'Blocks, items & themed UI textures',
  },
  {
    id: 'city-life-java', title: 'City Life Java', creator: 'Blookception', kind: 'World Map', rating: 4.5, reviewCount: '812', price: 640,
    image: cityArt, imageAlt: 'A village street, garden plots, wooden houses, and sunset sky', cardMark: 'CITY LIFE',
    genre: 'World', categories: ['Adventure Maps'], tags: ['Open City', 'Roleplay', 'Multiplayer', 'Java 1.21.x'],
    description: 'Build a new routine in a welcoming block-built town, from the market street to the riverside homes.',
    bullets: ['Explore a compact town with homes, shops, and gardens', 'Play in roleplay, creative, or relaxed survival sessions', 'Includes scenic routes for screenshots and multiplayer visits'],
    contentType: 'Town World Map', downloadSize: '51.3 MB', compatibility: 'Minecraft Java 1.21.x', recommendedRam: '2 GB+', languages: 'English',
    gallery: [cityArt, medievalArt, skyblockArt, worldBackdrop], includes: 'Town map & scenic build tour',
  },
  {
    id: 'ultimate-hd-skins', title: 'Ultimate HD Skins', creator: 'PixelHeads', kind: 'Skin Pack', rating: 4.8, reviewCount: '1,105', price: 310,
    image: creativeArt, imageAlt: 'A colorful creative build scene in a block world', cardMark: 'HD SKINS',
    genre: 'Skin Pack', categories: ['Skin Packs'], tags: ['24 Character Skins', 'HD', 'Java 1.21.x'],
    description: 'A colourful collection of character looks, ready for your next world or multiplayer session.',
    bullets: ['24 coordinated character designs', 'Classic and slim arm options included', 'PNG exports stay on your device'],
    contentType: 'Skin Pack', downloadSize: '3.2 MB', compatibility: 'FABLE Browser Edition', recommendedRam: 'Any device', languages: 'Language independent',
    gallery: [creativeArt, cityArt, medievalArt, skyblockArt], includes: '24 character skins',
  },
];

const featuredFree: MarketplaceListing = {
  id: 'pixelmon-reforged', title: 'Pixelmon Reforged', creator: 'Pixelmon Team', kind: 'Modpack', rating: 4.9, reviewCount: '3,160', price: 0,
  image: creativeArt, imageAlt: 'A colorful creative world ready for a collection adventure', cardMark: 'CREATURE CATCHING',
  genre: 'Creature Catching', categories: ['Modpacks (Exclusive!)', 'Free Content'], modpackTags: ['adventure'], loader: 'Forge', version: '1.21.x',
  tags: ['Creature Catching', 'Free Claim', 'Forge 1.21.x'], description: 'A free community showcase listing for creature-catching adventures.',
  bullets: ['Explore and collect in a creature-focused world', 'A free community showcase entry', 'Third-party mod files are not installed by FABLE'],
  contentType: 'Community Modpack Showcase', downloadSize: 'Preview only', compatibility: 'Java Forge · compatibility varies', recommendedRam: '4 GB+', languages: 'Community translations',
  gallery: [creativeArt, worldBackdrop, cityArt, medievalArt], includes: 'Marketplace preview listing',
};

const modpackGrid: MarketplaceListing[] = [
  {
    id: 'vault-hunters', title: 'Vault Hunters', creator: 'Iskall85 & Team', kind: 'Modpack', rating: 4.9, reviewCount: '12.8k', price: 1120,
    image: nightArt, imageAlt: 'A torch-lit stone tower in a shadowed forest', cardMark: 'VAULT HUNTERS',
    genre: 'Loot & Dungeon RPG', categories: ['Modpacks (Exclusive!)', 'Adventure Maps'], modpackTags: ['adventure', 'hardcore'], loader: 'Forge', version: '1.21.x',
    tags: ['Loot & Dungeons', 'Progression', 'Forge 1.21.x'], description: 'Push deeper into a series of vaults, collect loot, and tune your build as the challenge grows.',
    bullets: ['Procedurally varied vault runs', 'RPG progression with loot and skills', 'Designed for replayable group sessions'],
    contentType: 'Complete Modpack', downloadSize: '1.4 GB', compatibility: 'Minecraft Java 1.21.x · Forge', recommendedRam: '6 GB+', languages: 'English',
    gallery: [nightArt, rlcraftArt, worldBackdrop, medievalArt], includes: 'Quest book · Loot progression · Co-op',
  },
  {
    id: 'better-minecraft-java', title: 'Better Minecraft [Java]', creator: 'SHARKIE', kind: 'Modpack', rating: 4.7, reviewCount: '9,812', price: 960,
    image: cityArt, imageAlt: 'A bright village and farms beneath a blue sky', cardMark: 'BETTER MINECRAFT',
    genre: 'Overhaul Vanilla+', categories: ['Modpacks (Exclusive!)'], modpackTags: ['vanilla', 'adventure'], loader: 'Fabric', version: '1.21.x',
    tags: ['Vanilla+', 'Exploration', 'Fabric 1.21.x'], description: 'A familiar block-world adventure with extra biomes, structures, and quality-of-life additions.',
    bullets: ['Expanded exploration with new places to discover', 'Keeps the familiar survival loop intact', 'Curated quality-of-life and performance options'],
    contentType: 'Complete Modpack', downloadSize: '1.2 GB', compatibility: 'Minecraft Java 1.21.x · Fabric', recommendedRam: '5 GB+', languages: 'English',
    gallery: [cityArt, skyblockArt, worldBackdrop, medievalArt], includes: 'Exploration · Vanilla+ · QoL',
  },
  {
    id: 'stoneblock-3', title: 'Stoneblock 3', creator: 'FTB Team', kind: 'Modpack', rating: 4.8, reviewCount: '6,540', price: 880,
    image: rlcraftArt, imageAlt: 'Stone fortress rising above a rugged forest valley', cardMark: 'STONEBLOCK 3',
    genre: 'Underground Tech', categories: ['Modpacks (Exclusive!)'], modpackTags: ['tech', 'skyblock', 'hardcore'], loader: 'Forge', version: '1.21.x',
    tags: ['Underground', 'Automation', 'Forge 1.21.x'], description: 'Start surrounded by stone and turn a tiny underground base into an automated world.',
    bullets: ['A progression-led underground start', 'Tech, magic, and automation pathways', 'Quest book helps guide the next build'],
    contentType: 'Complete Modpack', downloadSize: '1.1 GB', compatibility: 'Minecraft Java 1.21.x · Forge', recommendedRam: '5 GB+', languages: 'English',
    gallery: [rlcraftArt, nightArt, cityArt, skyblockArt], includes: 'Quests · Automation · Exploration',
  },
  featuredFree,
  {
    id: 'create-astral', title: 'Create: Astral', creator: 'Astral Team', kind: 'Modpack', rating: 4.6, reviewCount: '2,407', price: 750,
    image: overworldArt, imageAlt: 'A sunlit green valley in the FABLE block world', cardMark: 'CREATE: ASTRAL',
    genre: 'Space Tech & Automation', categories: ['Modpacks (Exclusive!)'], modpackTags: ['tech', 'skyblock'], loader: 'Fabric', version: '1.21.x',
    tags: ['Space Tech', 'Create', 'Fabric 1.21.x'], description: 'Build clever machinery, follow a spacefaring quest line, and automate your path to the stars.',
    bullets: ['Create-inspired mechanical progression', 'A guided route from a small base to space', 'Designed around building and automation'],
    contentType: 'Complete Modpack', downloadSize: '1.6 GB', compatibility: 'Minecraft Java 1.21.x · Fabric', recommendedRam: '6 GB+', languages: 'English',
    gallery: [overworldArt, skyblockArt, worldBackdrop, rlcraftArt], includes: 'Quest path · Space · Automation',
  },
  {
    id: 'dawncraft', title: 'DawnCraft', creator: 'bstylia14', kind: 'Modpack', rating: 4.5, reviewCount: '1,908', price: 980,
    image: medievalArt, imageAlt: 'A medieval market street framed by a stone castle', cardMark: 'DAWNCRAFT',
    genre: 'Action RPG & Quests', categories: ['Modpacks (Exclusive!)', 'Adventure Maps'], modpackTags: ['adventure', 'hardcore', 'magic'], loader: 'Forge / Fabric', version: '1.21.x',
    tags: ['Action RPG', 'Quests', 'Forge / Fabric'], description: 'A quest-heavy fantasy journey with a world built for exploration, combat, and discovery.',
    bullets: ['Follow a branching quest-led adventure', 'Discover dungeons, bosses, and handcrafted locations', 'Play solo or invite friends into the journey'],
    contentType: 'Complete Modpack', downloadSize: '1.5 GB', compatibility: 'Minecraft Java 1.21.x · Forge / Fabric', recommendedRam: '6 GB+', languages: 'English, community translations',
    gallery: [medievalArt, rlcraftArt, cityArt, worldBackdrop], includes: 'Quests · RPG progression · Bosses',
  },
];

const modpackListings: MarketplaceListing[] = [alcraft, ...modpackGrid];
const featuredFilters: { id: FeaturedFilter; label: string }[] = [
  { id: 'all', label: 'All Creations' },
  { id: 'adventure', label: 'Adventure Maps' },
  { id: 'resource-packs', label: 'Resource Packs' },
  { id: 'modpacks', label: 'Modpacks (Exclusive!)' },
  { id: 'skin-packs', label: 'Skin Packs' },
  { id: 'mini-games', label: 'Mini-Games' },
  { id: 'free', label: 'Free Content' },
];
const modpackFilters: { id: ModpackFilter; label: string }[] = [
  { id: 'all', label: 'All Modpacks' },
  { id: 'adventure', label: 'Adventure & RPG' },
  { id: 'tech', label: 'Tech & Automation' },
  { id: 'skyblock', label: 'Skyblock & Progression' },
  { id: 'vanilla', label: 'Vanilla+ / Enhanced' },
  { id: 'hardcore', label: 'Hardcore Survival' },
  { id: 'magic', label: 'Magic & Fantasy' },
];

function Stars({ rating, reviews }: { rating: number; reviews: string }) {
  return (
    <span className="mk-ref-rating" aria-label={`${rating} out of 5 stars, ${reviews} reviews`}>
      <span className="mk-ref-stars" aria-hidden="true">
        {Array.from({ length: 5 }, (_, index) => (
          <svg key={index} viewBox="0 0 20 20" focusable="false"><path d="m10 1.2 2.45 5.25 5.78.66-4.25 3.97 1.13 5.72L10 13.9l-5.11 2.9 1.13-5.72L1.77 7.1l5.78-.66L10 1.2Z" /></svg>
        ))}
      </span>
      <span className="mk-ref-rating-value">{rating.toFixed(1)} <span className="mk-ref-review-count">({reviews})</span></span>
    </span>
  );
}

function TokenGem() {
  return (
    <svg className="mk-ref-token-gem" viewBox="0 0 16 16" aria-hidden="true" focusable="false" shapeRendering="crispEdges">
      <path fill="#174b2b" d="M5 1h6v1h3v3h1v6h-1v3h-3v1H5v-1H2v-3H1V5h1V2h3z" />
      <path fill="#36d65f" d="M5 2h6v2h2v2h1v4h-2v3h-3v1H6v-1H4v-2H2V6h2V4h1z" />
      <path fill="#9aff9b" d="M5 3h3v2H6v2H4V5h1z" />
      <path fill="#58ed72" d="M8 3h3v1h2v2h-3V5H8z" />
      <path fill="#27b94f" d="M6 7h4v1h2v2h-2v2H8v-2H6z" />
      <path fill="#16803b" d="M11 7h2v3h-2v2H9v2H6v-1h3v-2h2v-2h2V8h-2z" />
      <path fill="#c6ffc0" d="M5 3h2v2H5z" />
    </svg>
  );
}

function TokenBadge({ price, compact = false }: { price: number; compact?: boolean }) {
  return (
    <span className={'mk-ref-price' + (compact ? ' compact' : '')}>
      {price === 0 ? 'Free / Claim' : <><TokenGem />{mn(price)} Tokens</>}
    </span>
  );
}

function TokenControls({ coins, onCoins }: { coins: number; onCoins: () => void }) {
  return (
    <div className="mk-ref-token-controls">
      <button className="mk-ref-token-balance" type="button" onClick={onCoins} title="Local FABLE token balance">
        <TokenGem />
        <span>{mn(coins)} Tokens</span>
      </button>
      <button className="mk-ref-token-add" type="button" onClick={onCoins} aria-label="Get free tokens" title="Get free tokens">
        <StoreIcon name="plus" size={17} />
      </button>
    </div>
  );
}

function MarketplaceRoot({ children, view, className = '' }: { children: React.ReactNode; view: string; className?: string }) {
  return (
    <div
      className={`menu-screen mk mk-reference ${className}`}
      data-view={view}
      style={{ '--mk-reference-world': `url("${worldBackdrop}")` } as React.CSSProperties}
      onClick={(event) => {
        const target = (event.target as HTMLElement).closest('button, a');
        if (!target) return;
        audio.init();
        audio.play('click', { volume: 0.45 });
      }}
    >
      <div className="mk-reference-backdrop" aria-hidden="true" />
      {children}
    </div>
  );
}

function ProductArt({ listing, className = '' }: { listing: MarketplaceListing; className?: string }) {
  return (
    <span className={`mk-ref-art ${className}`}>
      <img src={listing.image} alt={listing.imageAlt} loading="lazy" />
      {listing.cardMark && <span className="mk-ref-art-mark">{listing.cardMark}</span>}
    </span>
  );
}

function MarketCard({ listing, compact = false, onOpen }: { listing: MarketplaceListing; compact?: boolean; onOpen: (listing: MarketplaceListing) => void }) {
  return (
    <button type="button" className={`mk-ref-card${compact ? ' compact' : ''}`} onClick={() => onOpen(listing)}>
      <ProductArt listing={listing} />
      <span className="mk-ref-card-copy">
        <strong>{listing.title}</strong>
        <small>by {listing.creator} · {listing.genre}</small>
      </span>
      <span className="mk-ref-card-foot">
        <Stars rating={listing.rating} reviews={listing.reviewCount} />
        <TokenBadge price={listing.price} compact />
      </span>
    </button>
  );
}

export function MarketplaceCatalog({
  view,
  coins,
  search,
  onSearchChange,
  onNavigate,
  onOpen,
  onExit,
  onCoins,
  onCreator,
  onSettings,
}: {
  view: MarketplaceCatalogView;
  coins: number;
  search: string;
  onSearchChange: (value: string) => void;
  onNavigate: (tab: MarketplaceCatalogTab) => void;
  onOpen: (listing: MarketplaceListing) => void;
  onExit: () => void;
  onCoins: () => void;
  onCreator: () => void;
  onSettings: () => void;
}) {
  const [featuredFilter, setFeaturedFilter] = useState<FeaturedFilter>('all');
  const [modpackFilter, setModpackFilter] = useState<ModpackFilter>('all');
  const [modLoader, setModLoader] = useState<ModLoader>('all');
  const [version, setVersion] = useState('1.21.x');
  const [sortMode, setSortMode] = useState('popular');
  const tabItems: { id: MarketplaceCatalogTab; label: string }[] = [
    { id: 'featured', label: mt('featured') },
    { id: 'worlds', label: mt('nav_worlds') },
    { id: 'packs', label: mt('nav_packs') },
    { id: 'modpacks', label: mt('nav_modpacks') },
    { id: 'skins', label: mt('skins') },
    { id: 'library', label: mt('nav_library') },
  ];
  const query = search.trim().toLowerCase();
  const featuredMode = view === 'featured';
  const filterId = featuredMode ? featuredFilter : modpackFilter;
  const filterLabel = featuredMode
    ? featuredFilters.find((filter) => filter.id === featuredFilter)?.label ?? 'All Creations'
    : modpackFilters.find((filter) => filter.id === modpackFilter)?.label ?? 'All Modpacks';

  const filtered = useMemo(() => {
    const source = featuredMode
      ? featuredFilter === 'free' ? [featuredFree] : featuredGrid
      : modpackListings;
    let result = source.filter((listing) => {
      const matchesCategory = featuredMode
        ? featuredFilter === 'all' || listing.categories.some((category) => {
          if (featuredFilter === 'adventure') return category === 'Adventure Maps';
          if (featuredFilter === 'resource-packs') return category === 'Resource Packs';
          if (featuredFilter === 'modpacks') return category === 'Modpacks (Exclusive!)';
          if (featuredFilter === 'skin-packs') return category === 'Skin Packs';
          if (featuredFilter === 'mini-games') return category === 'Mini-Games';
          return category === 'Free Content';
        })
        : modpackFilter === 'all' || listing.modpackTags?.includes(modpackFilter);
      const normalized = `${listing.title} ${listing.creator} ${listing.kind} ${listing.genre} ${listing.tags.join(' ')}`.toLowerCase();
      const matchesSearch = !query || normalized.includes(query);
      const matchesLoader = featuredMode || modLoader === 'all' ||
        (modLoader === 'complete' ? !!listing.tags.some((tag) => /quest|world|multiplayer|complete/i.test(tag)) : listing.loader?.toLowerCase().includes(modLoader) ?? false);
      const matchesVersion = featuredMode || version === 'all' || listing.version?.startsWith(version.slice(0, 4)) || !listing.version;
      return matchesCategory && matchesSearch && matchesLoader && matchesVersion;
    });
    if (sortMode === 'rating') result = [...result].sort((a, b) => b.rating - a.rating);
    if (sortMode === 'name') result = [...result].sort((a, b) => a.title.localeCompare(b.title));
    return result;
  }, [featuredMode, featuredFilter, modpackFilter, modLoader, query, sortMode, version]);

  const showHero = !query && filterId === 'all';
  const heroListing = featuredMode ? skyblock : alcraft;
  const cards = showHero ? filtered.filter((listing) => listing.id !== heroListing.id) : filtered;
  const pageTitle = featuredMode ? (showHero ? 'WEEKLY FEATURED' : 'BROWSE CREATIONS') : 'BROWSE MODPACKS';

  return (
    <MarketplaceRoot view={view}>
      <header className="mk-ref-topbar">
        <div className="mk-ref-logo" aria-label="FABLE Marketplace">
          <strong>MARKETPLACE</strong>
          <small>FABLE BROWSER EDITION</small>
        </div>
        <div className="mk-ref-header-actions">
          <TokenControls coins={coins} onCoins={onCoins} />
          <label className="mk-ref-search">
            <StoreIcon name="search" size={17} />
            <input
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder={featuredMode ? 'Search marketplace…' : 'Search modpacks…'}
              aria-label={featuredMode ? 'Search marketplace' : 'Search modpacks'}
              autoComplete="off"
            />
            {!!search && (
              <button className="mk-ref-search-clear" type="button" aria-label="Clear search" onClick={() => onSearchChange('')}>
                <StoreIcon name="close" size={13} />
              </button>
            )}
          </label>
        </div>
      </header>

      <nav className="mk-ref-tabs" aria-label="Marketplace sections">
        {tabItems.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`mk-ref-tab${view === tab.id ? ' active' : ''}`}
            aria-current={view === tab.id ? 'page' : undefined}
            onClick={() => onNavigate(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <div className="mk-ref-market-body" data-view={view}>
        <aside className="mk-ref-sidebar">
          <h2>{featuredMode ? 'CATEGORIES' : 'MODPACK CATEGORIES'}</h2>
          <nav className="mk-ref-category-list" aria-label={featuredMode ? 'Creation categories' : 'Modpack categories'}>
            {(featuredMode ? featuredFilters : modpackFilters).map((filter) => (
              <button
                key={filter.id}
                type="button"
                className={filter.id === filterId ? 'active' : ''}
                aria-pressed={filter.id === filterId}
                onClick={() => featuredMode
                  ? setFeaturedFilter(filter.id as FeaturedFilter)
                  : setModpackFilter(filter.id as ModpackFilter)}
              >
                <span className="mk-ref-bullet" aria-hidden="true">•</span>
                <span>{filter.label}</span>
              </button>
            ))}
          </nav>
          <div className="mk-ref-filters">
            <h3>{featuredMode ? 'SORT & FILTER' : 'FILTERS'}</h3>
            {featuredMode ? (
              <label className="mk-ref-select-row">
                <span className="sr-only">Sort creations</span>
                <select value={sortMode} onChange={(event) => setSortMode(event.target.value)} aria-label="Sort creations">
                  <option value="popular">Filter: Featured</option>
                  <option value="rating">Sort: Highest Rated</option>
                  <option value="name">Sort: A–Z</option>
                </select>
              </label>
            ) : (
              <>
                <label className="mk-ref-select-row">
                  <span className="sr-only">Mod loader</span>
                  <select value={modLoader} onChange={(event) => setModLoader(event.target.value as ModLoader)} aria-label="Mod loader">
                    <option value="all">Mod Loader: Forge / Fabric</option>
                    <option value="forge">Mod Loader: Forge</option>
                    <option value="fabric">Mod Loader: Fabric</option>
                    <option value="complete">Complete Modpacks</option>
                  </select>
                </label>
                <label className="mk-ref-select-row">
                  <span className="sr-only">Game version</span>
                  <select value={version} onChange={(event) => setVersion(event.target.value)} aria-label="Game version">
                    <option value="1.21.x">Game Version: 1.21.x</option>
                    <option value="1.20.x">Game Version: 1.20.x</option>
                    <option value="all">Game Version: All</option>
                  </select>
                </label>
                <label className="mk-ref-select-row">
                  <span className="sr-only">Sort modpacks</span>
                  <select value={sortMode} onChange={(event) => setSortMode(event.target.value)} aria-label="Sort modpacks">
                    <option value="popular">Sort: Most Popular</option>
                    <option value="rating">Sort: Highest Rated</option>
                    <option value="name">Sort: A–Z</option>
                  </select>
                </label>
              </>
            )}
          </div>
          <div className="mk-ref-sidebar-note">LOCAL PROFILE · NO REAL-MONEY PAYMENTS</div>
        </aside>

        <main className="mk-ref-catalog" aria-label={featuredMode ? 'Featured creations' : 'Browse modpacks'}>
          <div className="mk-ref-catalog-scroll">
            <div className="mk-ref-catalog-heading">
              <h1>{pageTitle}</h1>
              {!featuredMode && (
                <div className="mk-ref-quick-filters" role="group" aria-label="Modpack type">
                  {(['forge', 'fabric', 'complete'] as ModLoader[]).map((filter) => (
                    <button
                      key={filter}
                      type="button"
                      className={modLoader === filter ? 'active' : ''}
                      aria-pressed={modLoader === filter}
                      onClick={() => setModLoader((current) => current === filter ? 'all' : filter)}
                    >
                      {filter === 'complete' ? 'Complete Modpacks' : filter[0].toUpperCase() + filter.slice(1)}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {showHero && (
              <>
                {!featuredMode && <h2 className="mk-ref-subheading">FEATURED MODPACK</h2>}
                <button type="button" className="mk-ref-featured" onClick={() => onOpen(heroListing)}>
                  <ProductArt listing={heroListing} className="featured" />
                  <span className="mk-ref-featured-copy">
                    <strong>{heroListing.title.toUpperCase()}</strong>
                    <small>by {heroListing.creator}{featuredMode ? ' ✓' : ''}</small>
                    <span className="mk-ref-featured-genre">{heroListing.genre.toUpperCase()}</span>
                    <Stars rating={heroListing.rating} reviews={heroListing.reviewCount} />
                    <span className="mk-ref-featured-price"><TokenBadge price={heroListing.price} /></span>
                  </span>
                </button>
              </>
            )}

            {!showHero && (
              <div className="mk-ref-results-line">
                <span>{query ? `SEARCH RESULTS FOR “${search.trim()}”` : filterLabel.toUpperCase()}</span>
                <small>{mn(filtered.length)} CREATIONS</small>
              </div>
            )}

            {cards.length ? (
              <div className={`mk-ref-grid${featuredMode ? '' : ' modpacks'}`}>
                {cards.map((listing) => <MarketCard key={listing.id} listing={listing} compact={!featuredMode} onOpen={onOpen} />)}
              </div>
            ) : (
              <div className="mk-ref-empty" role="status">
                <StoreIcon name="search" size={28} />
                <strong>No creations found</strong>
                <span>Try a different search or category filter.</span>
              </div>
            )}
          </div>
        </main>
      </div>

      <footer className="mk-ref-footer">
        <span className="mk-ref-footer-caption">FABLE BROWSER EDITION · MARKETPLACE BETA</span>
        <div className="mk-ref-footer-actions">
          <button className="mk-ref-footer-btn" type="button" onClick={onExit}><StoreIcon name="back" size={15} />Back to Title</button>
          <button className="mk-ref-footer-btn" type="button" onClick={onCoins}><StoreIcon name="gift" size={15} />Redeem Code</button>
          <button className="mk-ref-footer-btn" type="button" onClick={onCreator}><StoreIcon name="dressing" size={15} />Creator Center</button>
          <button className="mk-ref-footer-btn" type="button" onClick={onSettings}><StoreIcon name="theme" size={15} />Settings</button>
        </div>
        <span className="mk-ref-footer-version">FABLE · LOCAL PROFILE</span>
      </footer>
    </MarketplaceRoot>
  );
}

export function MarketplaceCreationDetails({
  listing,
  coins,
  toast,
  onBack,
  onCoins,
  onToast,
}: {
  listing: MarketplaceListing;
  coins: number;
  toast: string;
  onBack: () => void;
  onCoins: () => void;
  onToast: (message: string) => void;
}) {
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [wishlisted, setWishlisted] = useState(() => {
    try { return JSON.parse(localStorage.getItem('fable-marketplace-wishlist-v1') || '[]').includes(listing.id); }
    catch { return false; }
  });
  const gallery = listing.gallery.length ? listing.gallery : [listing.image];
  const galleryImage = gallery[galleryIndex % gallery.length];
  const breadcrumbCategory = listing.kind === 'Modpack' ? 'Modpacks' : listing.kind === 'Resource Pack' ? 'Resource Packs' : listing.kind === 'Skin Pack' ? 'Skins' : 'Worlds & Maps';

  const toggleWishlist = () => {
    try {
      const current = JSON.parse(localStorage.getItem('fable-marketplace-wishlist-v1') || '[]') as string[];
      const next = current.includes(listing.id) ? current.filter((id) => id !== listing.id) : [...current, listing.id];
      localStorage.setItem('fable-marketplace-wishlist-v1', JSON.stringify(next));
      setWishlisted(next.includes(listing.id));
      onToast(next.includes(listing.id) ? `${listing.title} added to your wishlist.` : `${listing.title} removed from your wishlist.`);
    } catch {
      onToast('Wishlist is unavailable in this browser session.');
    }
  };

  const requestPurchase = () => {
    if (listing.price > 0 && coins < listing.price) {
      onToast(`You need ${mn(listing.price - coins)} more local tokens. Claim a free gift or earn coins in Survival.`);
      return;
    }
    onToast('Marketplace purchases and third-party downloads are disabled in this FABLE preview.');
  };

  return (
    <MarketplaceRoot view="details" className="mk-reference-details">
      <header className="mk-ref-detail-topbar">
        <nav className="mk-ref-breadcrumb" aria-label="Breadcrumb">
          <button type="button" onClick={onBack}>Marketplace</button>
          <span>›</span>
          <button type="button" onClick={onBack}>{breadcrumbCategory}</button>
          <span>›</span>
          <strong>{listing.title}</strong>
        </nav>
        <TokenControls coins={coins} onCoins={onCoins} />
      </header>

      <main className="mk-ref-detail-frame">
        <div className="mk-ref-detail-panel">
          <section className="mk-ref-detail-gallery" aria-label={`${listing.title} images`}>
            <div className="mk-ref-detail-main-image">
              <img src={galleryImage} alt={listing.imageAlt} />
              <span className={`mk-ref-detail-image-title${listing.id === 'skyblock-adventures' ? ' skyblock' : ''}`}>
                {listing.id === 'skyblock-adventures' ? <>SKYBLOCK<br />ADVENTURES</> : listing.cardMark ?? listing.title.toUpperCase()}
              </span>
            </div>
            <div className="mk-ref-detail-thumbnails" role="group" aria-label="Product screenshots">
              {gallery.map((image, index) => (
                <button
                  key={`${listing.id}-${image}-${index}`}
                  type="button"
                  className={galleryIndex === index ? 'active' : ''}
                  aria-label={`Show screenshot ${index + 1}`}
                  aria-pressed={galleryIndex === index}
                  onClick={() => setGalleryIndex(index)}
                >
                  <img src={image} alt="" loading="lazy" />
                </button>
              ))}
            </div>
            <span className="mk-ref-includes">{listing.includes ?? `Includes ${listing.kind} content`}</span>
          </section>

          <section className="mk-ref-detail-copy">
            <div className="mk-ref-detail-scroll">
              <h1>{listing.title.toUpperCase()}</h1>
              <p className="mk-ref-creator">By {listing.creator} <span className="mk-ref-verified" aria-label="Creator">✓</span></p>
              <Stars rating={listing.rating} reviews={`${listing.reviewCount} reviews`} />
              <p className="mk-ref-genre">{listing.genre}</p>
              <div className="mk-ref-detail-tags">
                {listing.tags.map((tag, index) => (
                  <React.Fragment key={tag}>
                    {listing.tags.length > 3 && index === listing.tags.length - 1 && <span className="mk-ref-tag-break" aria-hidden="true" />}
                    <span>{tag}</span>
                  </React.Fragment>
                ))}
              </div>

              <button className="mk-ref-buy-wide" type="button" onClick={requestPurchase}>
                {listing.price === 0 ? 'Claim Free Creation' : <>Buy: {mn(listing.price)} Tokens</>}
              </button>
              <div className="mk-ref-detail-actions">
                <button type="button" onClick={toggleWishlist}>{wishlisted ? '✓ In Wishlist' : 'Add to Wishlist'}</button>
                <button type="button" onClick={() => onToast('Ratings are not available in the local Marketplace preview.')}>Rate Creation</button>
              </div>

              <section className="mk-ref-description-panel">
                <p>{listing.description}</p>
                <ul>{listing.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}</ul>
              </section>
              <section className="mk-ref-spec-panel">
                <p><strong>Content Type:</strong> {listing.contentType}</p>
                <p><strong>Download Size:</strong> {listing.downloadSize}</p>
                <p><strong>Compatibility:</strong> {listing.compatibility}</p>
                <p><strong>Recommended RAM:</strong> {listing.recommendedRam}</p>
                <p><strong>Language Support:</strong> {listing.languages}</p>
              </section>
              <p className="mk-ref-preview-note">Marketplace Beta preview. FABLE does not process payments or install third-party Java content.</p>
            </div>
          </section>
        </div>
      </main>

      {!!toast && <div className="mk-ref-toast" role="status">{toast}</div>}

      <footer className="mk-ref-detail-footer">
        <button className="mk-ref-footer-btn" type="button" onClick={onBack}><StoreIcon name="back" size={16} />Back to Browse</button>
        <button className="mk-ref-footer-btn mk-ref-more-by" type="button" onClick={() => onToast(`More creations by ${listing.creator} are not available in this preview.`)}>
          More by {listing.creator}
        </button>
        <button className="mk-ref-purchase-btn" type="button" onClick={requestPurchase}>
          {listing.price === 0 ? 'Claim Free Creation' : <>Purchase: {mn(listing.price)} Tokens</>}
        </button>
        <span className="mk-ref-footer-caption">FABLE BROWSER EDITION · MARKETPLACE BETA</span>
        <span className="mk-ref-footer-version">FABLE · LOCAL PROFILE</span>
      </footer>
    </MarketplaceRoot>
  );
}
