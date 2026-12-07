import { z } from 'zod';
import servicesJson from '../data/services.json';
import projectsJson from '../data/projects.json';
import profileJson from '../data/profile.json';
import talksJson from '../data/talks.json';

export const CATEGORIES = [
  { id: 'all', label: 'All', description: '' },
  {
    id: 'aerospace',
    label: 'Aerospace',
    description:
      'Offline orbital predictors, live ADS-B flight tracking, and drone mission planning.',
  },
  {
    id: 'systems',
    label: 'Systems',
    description:
      'Upstream C++ crash fixes, local-first engines, and zero-cloud developer tools.',
  },
  {
    id: 'ai-agents',
    label: 'AI & Agents',
    description:
      'Deterministic review APIs, agent guardrails, and autonomous workflows.',
  },
  {
    id: 'blockchain',
    label: 'Blockchain',
    description:
      'Multi-agent orchestration, whitelisted testnet validators, GPU hashing, and live games.',
  },
  {
    id: 'hackathons',
    label: 'Hackathons',
    description:
      'Autonomous evidence mining, rapid competition builds, and live hackathon hubs.',
  },
  {
    id: '3d-web',
    label: '3D & Web',
    description:
      'Unreal Engine 5 cinematics, archviz pipelines, and handcrafted web portfolios.',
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
  fallbackMetric: z.string(),
  summary: z.string(),
  featuredInStrip: z.boolean(),
  order: z.number().int(),
});

const projectSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1),
  tagline: z.string().min(1),
  categories: z.array(categoryId).min(1),
  tier: z.enum(['flagship', 'standard']),
  status: z.enum(['live', 'open-source', 'local']),
  year: z.number().int(),
  stack: z.array(z.string()),
  metrics: z.array(z.string()),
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
    proof: z.string(),
  }),
  highlights: z.array(z.string()).optional(),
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
  bio: z.string(),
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
      angle: z.string(),
      customIntro: z.string(),
      points: z.array(z.string()),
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
      return { label: 'Open Source', cls: 'oss' };
    case 'local':
      return { label: 'Local Build', cls: '' };
  }
}
