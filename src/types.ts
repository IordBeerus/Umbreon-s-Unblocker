export type GameCategory =
  | 'Arcade'
  | 'Puzzle'
  | 'Strategy'
  | 'Action'
  | 'Ports'
  | 'Flash'
  | 'Retro'
  | 'Custom';

export interface GameItem {
  id: string;
  title: string;
  slug: string;
  category: GameCategory;
  description: string;
  controls: string;
  source: 'builtin' | 'uploaded' | 'gnmath';
  accentColor: string;
  artVariant: 'prism' | 'grid' | 'mines' | 'orbit' | 'bricks' | 'hexa' | 'custom';
  coverUrl?: string;
  playUrl?: string;
  /** Inline, self-contained game HTML (built-in games); rendered with srcDoc. */
  htmlContent?: string;
  author?: string;
  featured?: boolean;
  sizeBytes: number;
  createdAt: string;
}

export interface SearchResult {
  title: string;
  url: string;
  displayUrl: string;
  snippet: string;
}

export interface SearchResponse {
  query: string;
  engine: string;
  results: SearchResult[];
  directUrl?: string;
}

export type ThemeId = 'paper' | 'slate' | 'midnight' | 'matcha' | 'nordic';

export interface ThemePreset {
  id: ThemeId;
  name: string;
  description: string;
  isDark: boolean;
  bgCanvas: string;
  bgSurface: string;
  bgSubtle: string;
  borderHairline: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  defaultAccent: string;
}

export interface ThemeSettings {
  themeId: ThemeId;
  customAccent: string | null;
}

export interface CloakPreset {
  id: string;
  name: string;
  title: string;
  iconSvg: string;
  decoyTitle: string;
  decoySubject: string;
}

export interface CloakSettings {
  enabled: boolean;
  presetId: string;
  customTitle: string;
  customFavicon: string;
  panicKey: string;
}
