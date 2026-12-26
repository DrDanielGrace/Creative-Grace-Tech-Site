import type { APIRoute } from 'astro';
import { flagshipProjects, profile, projects, services, UNIVERSE_GROUPS } from '../lib/data';

const stripOrigin = (url: string | null): string | null => {
  if (!url) return null;
  try {
    return new URL(url).pathname;
  } catch {
    return null;
  }
};

export const GET: APIRoute = () => {
  const s = profile.socials;
  const strip = services.filter((v) => v.featuredInStrip);
  const secondary = services.filter((v) => !v.featuredInStrip);
  const flagship = flagshipProjects;
  const standard = projects.filter((p) => p.tier !== 'flagship');

  const lines: string[] = [
    '# Creative Grace - Software, AI, and Aerospace Product Company',
    '',
    `> Creative Grace is a software, AI, and aerospace product company in ${profile.location} (WAT / UTC+1), founded by Daniel Ayobamidele Grace, a trained flight dispatcher, with Promise Oluwatosin Grace as CFO. The company ships production software across AI systems and agents, aerospace and flight tools, low-level systems, distributed systems and verification, live hackathons, and 3D studios.`,
    '',
    'Site: https://creativegrace.tech',
    `Email: ${profile.email}`,
    `Location: ${profile.location} (${profile.coordinates} / UTC+1)`,
    '',
    '## Team',
    '',
    ...profile.team.map(
      (m) =>
        `- ${m.name} - ${m.role}: ${m.focus} (${m.links
          .map((l) => l.url.replace(/^https?:\/\/(www\.)?/, ''))
          .join(' · ')})`,
    ),
    '',
    '## Verified Socials',
    '',
    `- GitHub: ${s.github}`,
    `- LinkedIn: ${s.linkedin}`,
    `- X (primary / engineering): ${s.xPrimary}`,
    `- X (PoA / CG Trivia): ${s.xSecondary}`,
    `- YouTube: ${s.youtube}`,
    `- Medium: ${s.medium}`,
    `- Instagram (Creative Grace Studios): ${s.instagram.map((i) => i.url).join(' · ')}`,
    '',
    '## Live Products (in production)',
    '',
    ...strip.map(
      (v) =>
        `- ${v.url} - ${v.name}: ${v.summary} (health: ${stripOrigin(v.healthUrl) ?? 'n/a'}; endpoints: ${v.endpoints.join(', ')})`,
    ),
    '',
    '## Infrastructure (secondary)',
    '',
    ...secondary.map(
      (v) =>
        `- ${v.url} - ${v.name}: ${v.summary}${stripOrigin(v.healthUrl) ? ` (status: ${stripOrigin(v.healthUrl)})` : ''}`,
    ),
    '',
    '## Hackathon Consoles',
    '',
    ...(UNIVERSE_GROUPS.find((g) => g.id === 'hackathon-consoles')?.items ?? []).map(
      (i) => `- ${i.url} - ${i.name}`,
    ),
    '',
    '## Engineering Proof Points',
    '',
    ...flagship.map((p) => {
      const link = p.links.github ?? p.links.live;
      return `- ${p.title}: ${p.tagline} (${p.metrics.slice(0, 3).join(' · ')})${link ? ` ${link.replace(/^https?:\/\//, '')}` : ''}`;
    }),
    ...standard.map((p) => {
      const link = p.links.github ?? p.links.live;
      return `- ${p.title}: ${p.tagline}${link ? ` ${link.replace(/^https?:\/\//, '')}` : ''}`;
    }),
    '',
    '## Aviation & AI Evaluation Credentials',
    '',
    ...profile.certifications.map((c) => `- ${c}`),
    ...profile.aiEvaluation.map((e) => `- ${e}`),
    '',
    '## Reviewer Fast Paths',
    '',
    '- /work - searchable catalogue of all 16 shipped systems (?cat= and ?q= filters)',
    '- /lab - interactive flight fuel reserve and SkyPass visibility calculators',
    '- /grants?track=ai-grants - 60-second quick pitch (AI & agent grants; works for Cognition, Anthropic, OpenAI, Google, xAI)',
    '- /grants?track=aerospace - quick pitch (aerospace, aviation, drones, defense)',
    '- /grants?track=hackathons - quick pitch (hackathons, accelerators, rapid-shipping teams)',
    '- /grants?track=systems - quick pitch (systems engineering, infrastructure, low-level)',
    '- /grants?track=cognition|anthropic|openai - legacy track params, mapped to ai-grants',
    '- /systems - live subdomain directory & telemetry',
    '- /contact - email card + inquiry builder + verified socials',
    `- ${flagship.map((p) => `/work/${p.slug}`).join(' · ')} - flagship case studies`,
    '',
    '## Machine-Readable Ecosystem',
    '',
    '- /registry.json - structured universe registry: brand assets, services, categories, projects',
    '- /tokens/cg-tokens.css - shared design tokens for all *.creativegrace.tech surfaces',
    '- /brand/creative-grace-script.svg + /brand/creative-grace-studios.svg + /brand/cg-mark.svg - vector brand marks (currentColor)',
    '- /favicon.svg - CG monogram favicon',
    '',
  ];

  return new Response(lines.join('\n'), {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=300, s-maxage=3600',
      'access-control-allow-origin': '*',
    },
  });
};
