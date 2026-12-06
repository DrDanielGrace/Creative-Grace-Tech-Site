/**
 * Cloudflare Pages Function: GET /api/telemetry
 *
 * Concurrently probes the lightweight health endpoints of the live
 * creativegrace.tech subdomains and returns one tiny JSON payload.
 * Results are cached at the edge for 60s so visitors never hit the
 * VPS directly (no CORS issues, no traffic amplification).
 *
 * Probe list is derived from src/data/services.json — the single
 * source of truth. Services with `probeInEdge: false` (e.g. `poa`,
 * whose stats payload is ~247KB) are returned as `static` and never
 * fetched.
 */
import servicesJson from '../../src/data/services.json';

interface ServiceEntry {
  id: string;
  healthUrl: string | null;
  probeInEdge: boolean;
}

interface ServiceStatus {
  status: 'live' | 'degraded' | 'static';
  latencyMs?: number;
  detail?: string;
}

interface TelemetryResponse {
  checkedAt: string;
  services: Record<string, ServiceStatus>;
}

const SERVICE_ENTRIES = (servicesJson as { services: ServiceEntry[] }).services;
const PROBE_TIMEOUT_MS = 4500;

async function probe(id: string, url: string): Promise<ServiceStatus> {
  const started = Date.now();
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      headers: { 'user-agent': 'creativegrace-telemetry/1.0' },
    });
    const latencyMs = Date.now() - started;
    if (res.ok) {
      return { status: 'live', latencyMs };
    }
    return { status: 'degraded', latencyMs, detail: `HTTP ${res.status}` };
  } catch (err) {
    const isTimeout =
      err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return {
      status: 'degraded',
      detail: isTimeout ? `timeout ${PROBE_TIMEOUT_MS}ms` : 'unreachable',
    };
  }
}

export async function onRequestGet(): Promise<Response> {
  const probed = SERVICE_ENTRIES.filter((s) => s.probeInEdge && s.healthUrl);
  const statuses = await Promise.all(probed.map((s) => probe(s.id, s.healthUrl as string)));

  const services: Record<string, ServiceStatus> = {};
  let probedIndex = 0;
  for (const entry of SERVICE_ENTRIES) {
    if (entry.probeInEdge && entry.healthUrl) {
      services[entry.id] = statuses[probedIndex++];
    } else {
      services[entry.id] = {
        status: 'static',
        detail: 'Infrastructure active - static status',
      };
    }
  }

  const body: TelemetryResponse = {
    checkedAt: new Date().toISOString(),
    services,
  };

  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=60, s-maxage=60, stale-while-revalidate=300',
    },
  });
}
