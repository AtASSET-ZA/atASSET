import { publicFeatures } from './public-features';

const platforms = new Map([
  ['chatgpt.com', 'chatgpt'], ['chat.openai.com', 'chatgpt'],
  ['gemini.google.com', 'gemini'], ['claude.ai', 'claude'],
  ['copilot.microsoft.com', 'copilot'], ['perplexity.ai', 'perplexity'],
]);
const destinations = new Set(['/', '/valuation', '/pricing', '/about-us', ...publicFeatures.map(f => f.path)]);
const milestones = ['visit', 'valuation_start', 'valuation_result', 'registration', 'paid_plan_request'] as const;
export type Milestone = typeof milestones[number];

export function discoverySource(referrer: string, campaign: string | null) {
  let host = '';
  if (referrer) {
    try { host = new URL(referrer).hostname.replace(/^www\./, ''); }
    catch { return; }
  }
  const tag = campaign?.trim().toLowerCase() ?? '';
  return platforms.get(host) ?? platforms.get(tag) ?? [...platforms.values()].find(name => name === tag);
}

export function parseDiscovery(value: unknown) {
  if (!value || typeof value !== 'object') return null;
  const { source, landing, metric } = value as Record<string, unknown>;
  if (typeof source !== 'string' || ![...platforms.values()].includes(source)
    || typeof landing !== 'string' || !destinations.has(landing)
    || !milestones.some(name => name === metric)) return null;
  return { source, landing, metric: metric as Milestone };
}
