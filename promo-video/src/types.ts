export interface Brand {
  id: string;
  gymName: string;
  appName: string;
  tagline: string;
  logo: string | null;
  /** Set by make.mjs: the logo copied into public/. */
  logoFile?: string;
  colors: { primary: string; accent: string; dark: string; light: string };
  trainerName?: string;
  memberName?: string;
  city?: string;
  contact?: { phone?: string; website?: string; instagram?: string };
  cta?: string;
  voice?: string;
  voiceSpeed?: number;
  lines?: Record<string, string>;
}

export interface SceneTiming {
  id: string;
  start: number;
  length: number;
  voStart: number;
  voLength: number;
  text: string;
}

export interface Timings {
  total: number;
  drop: number;
  scenes: SceneTiming[];
}

export interface PromoProps {
  brand: Brand;
  timings: Timings;
  [key: string]: unknown;
}
