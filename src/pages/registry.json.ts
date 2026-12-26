import type { APIRoute } from 'astro';
import { CATEGORIES, profile, projects, services, UNIVERSE_GROUPS } from '../lib/data';

export const GET: APIRoute = () => {
  const registry = {
    schemaVersion: '1.0',
    generated: new Date().toISOString().slice(0, 10),
    brand: {
      name: 'Creative Grace',
      site: 'https://creativegrace.tech',
      tokensCss: 'https://creativegrace.tech/tokens/cg-tokens.css',
      themeCookie: 'cg-theme',
      assets: {
        scriptLogo: 'https://creativegrace.tech/brand/creative-grace-script.svg',
        studiosLogo: 'https://creativegrace.tech/brand/creative-grace-studios.svg',
        monogram: 'https://creativegrace.tech/brand/cg-mark.svg',
        favicon: 'https://creativegrace.tech/favicon.svg',
        ogImage: 'https://creativegrace.tech/images/creative-grace-og.png',
      },
    },
    team: profile.team.map((m) => ({
      name: m.name,
      role: m.role,
      focus: m.focus,
      links: m.links,
    })),
    universe: [
      {
        id: 'hub',
        name: 'Creative Grace Hub',
        url: 'https://creativegrace.tech',
        current: true,
      },
      ...services.map((s) => ({
        id: s.id,
        name: s.name,
        url: s.url,
        subdomain: s.subdomain,
        healthUrl: s.healthUrl,
        endpoints: s.endpoints,
        category: s.category,
        statusLabel: s.statusLabel,
        metric: s.fallbackMetric,
        summary: s.summary,
        live: s.probeInEdge,
        featuredInStrip: s.featuredInStrip,
        order: s.order,
      })),
    ],
    universeGroups: UNIVERSE_GROUPS.map((g) => ({
      id: g.id,
      label: g.label,
      items: g.items.map((i) => ({
        name: i.name,
        url: i.url.startsWith('http') ? i.url : `https://creativegrace.tech${i.url}`,
        external: i.external,
      })),
    })),
    categories: CATEGORIES.filter((c) => c.id !== 'all').map((c) => {
      const inCat = projects.filter((p) => p.categories.includes(c.id));
      return {
        id: c.id,
        label: c.label,
        description: c.description,
        total: inCat.length,
        live: inCat.filter((p) => p.status === 'live').length,
        filterUrl: `https://creativegrace.tech/work?cat=${c.id}#projects`,
      };
    }),
    projects: projects.map((p) => ({
      slug: p.slug,
      title: p.title,
      tagline: p.tagline,
      categories: p.categories,
      tier: p.tier,
      status: p.status,
      year: p.year,
      url: `https://creativegrace.tech/work/${p.slug}`,
      links: p.links,
      metrics: p.metrics,
      ...(p.serviceId ? { serviceId: p.serviceId } : {}),
    })),
  };
  return new Response(JSON.stringify(registry, null, 2), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400',
      'access-control-allow-origin': '*',
    },
  });
};
