import { z } from 'zod';
import servicesJson from '../data/services.json';
import projectsJson from '../data/projects.json';
import profileJson from '../data/profile.json';
import talksJson from '../data/talks.json';

// Dated homepage snapshot, shared by the project, pitches and service directory.
export const triviaMatches = '216,361';
export const triviaDate = '26 December 2026';
const datedCopy = z.string().transform(text =>
  text.replaceAll('{{triviaMatches}}', triviaMatches).replaceAll('{{triviaDate}}', triviaDate)
);

export const CATEGORIES = [
  { id: 'all', label: 'All', description: '' },
  {
    id: 'aerospace',
    label: 'Aerospace',
    description:
      'Track flights, predict satellite passes and plan drone routes.',
    hubLabel: 'Track flights ↗',
    hubUrl: 'https://aerospace.creativegrace.tech',
    hubExternal: true,
  },
  {
    id: 'systems',
    label: 'Systems',
    description:
      'Explore crash fixes and tools that run on your own device.',
    hubLabel: 'GitHub ↗',
    hubUrl: 'https://github.com/DrDanielGrace',
    hubExternal: true,
  },
  {
    id: 'ai-agents',
    label: 'AI & Agents',
    description:
      'See how software checks drafts and traces research back to its sources.',
    hubLabel: 'Review a draft ↗',
    hubUrl: 'https://jury.creativegrace.tech',
    hubExternal: true,
  },
  {
    id: 'blockchain',
    label: 'Networks',
    description:
      'Follow test networks, agent fleets and verification tools.',
    hubLabel: 'Network status ↗',
    hubUrl: 'https://testnet.creativegrace.tech',
    hubExternal: true,
  },
  {
    id: 'hackathons',
    label: 'Hackathons',
    description:
      'Try competition entries and inspect the evidence they produce.',
    hubLabel: 'Explore entries ↗',
    hubUrl: 'https://hackathon.creativegrace.tech',
    hubExternal: true,
  },
  {
    id: '3d-web',
    label: '3D & Web',
    description:
      'Explore 3D scenes, architectural visualisations and web portfolios.',
    hubLabel: 'View Studios →',
    hubUrl: '/#studios',
    hubExternal: false,
  },
] as const;

export type CategoryId = (typeof CATEGORIES)[number]['id'];

const categoryId = z.enum([
  'aerospace',
  'systems',
  'ai-agents',
  'blockchain',
  'hackathons',
  '3d-web',
]);

const serviceSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  subdomain: z.string().min(1),
  url: z.url(),
  healthUrl: z.url().nullable(),
  backend: z.string().min(1),
  endpoints: z.array(z.string().min(1)),
  probeInEdge: z.boolean(),
  category: categoryId,
  statusLabel: z.string(),
  fallbackMetric: datedCopy,
  summary: datedCopy,
  featuredInStrip: z.boolean(),
  order: z.number().int(),
});

const projectSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1),
  tagline: datedCopy.pipe(z.string().min(1)),
  categories: z.array(categoryId).min(1),
  tier: z.enum(['flagship', 'standard']),
  status: z.enum(['live', 'open-source', 'local']),
  year: z.number().int(),
  stack: z.array(z.string()),
  metrics: z.array(datedCopy),
  grantRelevance: z.array(z.enum(['ai-grants', 'aerospace', 'hackathons', 'systems'])),
  links: z.object({
    github: z.url().nullable(),
    live: z.url().nullable(),
    demo: z.url().nullable(),
    video: z.url().nullable(),
  }),
  media: z.object({
    type: z.enum(['image', 'terminal', 'youtube']).nullable(),
    fit: z.enum(['cover', 'contain']).optional(),
    lightArt: z.boolean().optional(),
    caption: z.string().nullable().optional(),
    preview: z.string().nullable(),
    src: z.string().nullable(),
    alt: z.string().nullable(),
    videoId: z.string().nullable(),
  }),
  caseStudy: z.object({
    problem: z.string(),
    architecture: z.string(),
    proof: datedCopy,
  }),
  highlights: z.array(datedCopy).optional(),
  serviceId: z.string().min(1).optional(),
});

const profileSchema = z.object({
  name: z.string(),
  brand: z.string(),
  brandAlt: z.string(),
  role: z.string(),
  location: z.string(),
  coordinates: z.string(),
  email: z.string(),
  bio: datedCopy,
  socials: z.object({
    github: z.url(),
    linkedin: z.url(),
    xPrimary: z.url(),
    xSecondary: z.url(),
    youtube: z.url(),
    medium: z.url(),
    mediumEssay: z.url(),
    instagram: z.array(
      z.object({ label: z.string(), title: z.string(), url: z.url() }),
    ),
  }),
  certifications: z.array(z.string()),
  aiEvaluation: z.array(z.string()),
  team: z.array(
    z.object({
      name: z.string(),
      role: z.string(),
      focus: z.string(),
      links: z.array(z.object({ label: z.string(), url: z.url() })),
    }),
  ),
  grantTracks: z.record(
    z.string(),
    z.object({
      label: z.string(),
      angle: datedCopy,
      customIntro: datedCopy,
      points: z.array(datedCopy),
    }),
  ),
});

const talksSchema = z.object({
  talks: z.array(
    z.object({
      title: z.string(),
      event: z.string(),
      date: z.string(),
      url: z.url().optional(),
    }),
  ),
});

export const services = z.object({ services: z.array(serviceSchema) }).parse(servicesJson).services
  .sort((a, b) => a.order - b.order);

export const projects = z.object({ projects: z.array(projectSchema) }).parse(projectsJson).projects;

export const profile = profileSchema.parse(profileJson);

export const talks = talksSchema.parse(talksJson).talks;

export type Service = (typeof services)[number];
export type Project = (typeof projects)[number];

export const serviceById = new Map(services.map((s) => [s.id, s]));

export function isProbedService(id?: string): boolean {
  const s = id ? serviceById.get(id) : undefined;
  return Boolean(s && s.probeInEdge && s.healthUrl);
}
export type Profile = typeof profile;
export type GrantTrackId = keyof Profile['grantTracks'];

export const flagshipProjects = projects.filter((p) => p.tier === 'flagship');
export const stripServices = services.filter((s) => s.featuredInStrip);

export interface UniverseItem {
  name: string;
  url: string;
  meta: string;
  external: boolean;
}
export interface UniverseGroup {
  id: string;
  label: string;
  items: UniverseItem[];
}

export const UNIVERSE_GROUPS: UniverseGroup[] = [
  {
    id: 'live-products',
    label: 'Live Products',
    items: [
      { name: 'CG Trivia', url: 'https://cgtrivia.creativegrace.tech', meta: 'cgtrivia.creativegrace.tech', external: true },
      { name: 'Covenant Jury Guide', url: 'https://jury.creativegrace.tech', meta: 'jury.creativegrace.tech', external: true },
      { name: 'Aerospace Command', url: 'https://aerospace.creativegrace.tech', meta: 'aerospace.creativegrace.tech', external: true },
    ],
  },
  {
    id: 'hackathon-consoles',
    label: 'Hackathon Consoles',
    items: [
      { name: 'Hackathon Command Center', url: 'https://hackathon.creativegrace.tech', meta: 'hackathon.creativegrace.tech', external: true },
      { name: 'Concordium Trust Console', url: 'https://hackathon.creativegrace.tech/concordium', meta: 'hackathon.creativegrace.tech/concordium', external: true },
      { name: 'Delphi Evidence Arena', url: 'https://hackathon.creativegrace.tech/delphi', meta: 'hackathon.creativegrace.tech/delphi', external: true },
      { name: 'RunwayGuard-RT', url: 'https://hackathon.creativegrace.tech/runwayguard/', meta: 'hackathon.creativegrace.tech/runwayguard', external: true },
      { name: 'HoldShort-SOL', url: 'https://hackathon.creativegrace.tech/holdshort-sol/', meta: 'hackathon.creativegrace.tech/holdshort-sol', external: true },
    ],
  },
  {
    id: 'network-monitors',
    label: 'Network Monitors',
    items: [
      { name: 'Testnet Hub', url: 'https://testnet.creativegrace.tech', meta: 'testnet.creativegrace.tech', external: true },
      { name: 'PoA Fleet Console', url: 'https://poa.creativegrace.tech', meta: 'poa.creativegrace.tech', external: true },
    ],
  },
  {
    id: 'company-index',
    label: 'Company & Index',
    items: [
      { name: `All ${projects.length} projects`, url: '/work', meta: '/work', external: false },
      { name: 'Aviation & Orbital Lab', url: '/lab', meta: '/lab', external: false },
      { name: 'Service status', url: '/systems', meta: '/systems', external: false },
      { name: 'Quick pitch', url: '/grants', meta: '/grants', external: false },
      { name: 'Contact', url: '/contact', meta: '/contact', external: false },
      { name: 'Registry JSON', url: '/registry.json', meta: '/registry.json', external: false },
    ],
  },
];

export function getProject(slug: string): Project | undefined {
  return projects.find((p) => p.slug === slug);
}

export function categoryLabel(id: CategoryId): string {
  return CATEGORIES.find((c) => c.id === id)?.label ?? id;
}

export function statusChip(status: Project['status']): { label: string; cls: string } {
  switch (status) {
    case 'live':
      return { label: '● Live', cls: 'live' };
    case 'open-source':
      return { label: 'Open source', cls: 'oss' };
    case 'local':
      return { label: 'Local build', cls: '' };
  }
}
