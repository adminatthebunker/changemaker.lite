/**
 * PornDB API Integration Service
 *
 * Wraps the PornDB API (porndb.me) for video metadata enrichment.
 * Used during digest pipeline and as a manual admin action.
 *
 * API: https://api.porndb.me/api
 * Auth: X-PORNDB-APIKEY header
 */

import { db, schema } from '../db/index.js';
import { eq } from 'drizzle-orm';
import { parsePerformerNames } from './performerNameLinker.js';

const BASE_URL = 'https://api.porndb.me/api';
const REQUEST_TIMEOUT_MS = 15_000;
const MIN_CALL_INTERVAL_MS = 2_000;
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const DEFAULT_CONFIDENCE_THRESHOLD = 0.6;

// Rate limiting
let lastCallTime = 0;

// In-memory cache
const searchCache = new Map<string, { data: unknown; expires: number }>();

// --- Types ---

export interface PornDBVideoResult {
  videoId: number;
  releaseTitle: string;
  videoTitle: string;
  siteId: number;
  siteName: string;
  releaseDate: string;
  pornstarName1: string;
  pornstarName2: string;
}

export interface PornDBVideoDetail {
  title: string;
  detailUrl: string;
  siteUrl: string;
  description: string;
}

export interface PornDBSiteResult {
  id: number;
  sitename: string;
  videoCount: number;
  url: string;
}

export interface LookupResult {
  matched: boolean;
  videoId?: number;
  siteId?: number;
  siteName?: string;
  performers: string[];
  releaseDate?: string;
  releaseTitle?: string;
  confidence: number;
  detailUrl?: string;
}

export interface EnrichmentResult {
  matched: boolean;
  siteName?: string;
  performers: string[];
  confidence: number;
  videoId?: number;
}

// --- Helpers ---

export function isPornDBConfigured(): boolean {
  return !!process.env.PORNDB_API_KEY;
}

function getCacheKey(prefix: string, params: Record<string, unknown>): string {
  return `${prefix}:${JSON.stringify(params)}`;
}

function getCached<T>(key: string): T | null {
  const entry = searchCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expires) {
    searchCache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCache(key: string, data: unknown): void {
  searchCache.set(key, { data, expires: Date.now() + CACHE_TTL_MS });
}

export function getCacheStats(): { size: number; keys: string[] } {
  // Prune expired entries
  for (const [key, entry] of searchCache) {
    if (Date.now() > entry.expires) searchCache.delete(key);
  }
  return { size: searchCache.size, keys: [...searchCache.keys()] };
}

async function rateLimitedFetch(url: string, body: Record<string, unknown>): Promise<Response | null> {
  const apiKey = process.env.PORNDB_API_KEY;
  if (!apiKey) return null;

  // Enforce minimum interval between calls
  const now = Date.now();
  const elapsed = now - lastCallTime;
  if (elapsed < MIN_CALL_INTERVAL_MS) {
    await new Promise(resolve => setTimeout(resolve, MIN_CALL_INTERVAL_MS - elapsed));
  }
  lastCallTime = Date.now();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-PORNDB-APIKEY': apiKey,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    return res;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      console.error('[PornDB] Request timed out');
    } else {
      console.error('[PornDB] Request failed:', err instanceof Error ? err.message : String(err));
    }
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

// --- API Methods ---

export async function searchVideos(
  searchword: string,
  take = 20,
  page = 1
): Promise<PornDBVideoResult[]> {
  const cacheKey = getCacheKey('videos', { searchword, take, page });
  const cached = getCached<PornDBVideoResult[]>(cacheKey);
  if (cached) return cached;

  const res = await rateLimitedFetch(`${BASE_URL}/Video/Get`, { searchword, take, page });
  if (!res || !res.ok) return [];

  try {
    const data = await res.json();
    const results = Array.isArray(data) ? data : (data.data || data.results || []);
    setCache(cacheKey, results);
    return results;
  } catch {
    return [];
  }
}

export async function getVideoDetail(
  videoId: number,
  releaseId?: number
): Promise<PornDBVideoDetail | null> {
  const cacheKey = getCacheKey('detail', { videoId, releaseId });
  const cached = getCached<PornDBVideoDetail>(cacheKey);
  if (cached) return cached;

  const body: Record<string, unknown> = { videoId };
  if (releaseId) body.releaseId = releaseId;

  const res = await rateLimitedFetch(`${BASE_URL}/Video/GetDetail`, body);
  if (!res || !res.ok) return null;

  try {
    const data = await res.json();
    const detail = data.data || data;
    setCache(cacheKey, detail);
    return detail;
  } catch {
    return null;
  }
}

export async function searchSites(searchword: string): Promise<PornDBSiteResult[]> {
  const cacheKey = getCacheKey('sites', { searchword });
  const cached = getCached<PornDBSiteResult[]>(cacheKey);
  if (cached) return cached;

  const res = await rateLimitedFetch(`${BASE_URL}/Pornsite/GetByFilter`, { searchword });
  if (!res || !res.ok) return [];

  try {
    const data = await res.json();
    const results = Array.isArray(data) ? data : (data.data || data.results || []);
    setCache(cacheKey, results);
    return results;
  } catch {
    return [];
  }
}

// --- Fuzzy Matching ---

function normalizeString(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function fuzzyNameMatch(a: string, b: string): number {
  const na = normalizeString(a);
  const nb = normalizeString(b);
  if (na === nb) return 1.0;
  if (na.includes(nb) || nb.includes(na)) return 0.85;

  // Simple character overlap scoring
  const setA = new Set(na.split(''));
  const setB = new Set(nb.split(''));
  let overlap = 0;
  for (const c of setA) if (setB.has(c)) overlap++;
  const union = new Set([...setA, ...setB]).size;
  return union > 0 ? overlap / union : 0;
}

function dateProximityScore(dateA: string, dateB: string): number {
  try {
    const a = new Date(dateA).getTime();
    const b = new Date(dateB).getTime();
    if (isNaN(a) || isNaN(b)) return 0;
    const daysDiff = Math.abs(a - b) / (1000 * 60 * 60 * 24);
    if (daysDiff === 0) return 1.0;
    if (daysDiff <= 7) return 0.8;
    if (daysDiff <= 30) return 0.5;
    if (daysDiff <= 90) return 0.3;
    return 0;
  } catch {
    return 0;
  }
}

function scoreResult(
  result: PornDBVideoResult,
  studio?: string,
  performers?: string[],
  date?: string
): number {
  let score = 0;
  let factors = 0;

  // Studio match (weight: 0.3)
  if (studio && result.siteName) {
    score += fuzzyNameMatch(studio, result.siteName) * 0.3;
    factors += 0.3;
  }

  // Performer match (weight: 0.5)
  if (performers && performers.length > 0) {
    const porndbPerformers = [result.pornstarName1, result.pornstarName2].filter(Boolean);
    if (porndbPerformers.length > 0) {
      let bestPerformerScore = 0;
      for (const local of performers) {
        for (const remote of porndbPerformers) {
          bestPerformerScore = Math.max(bestPerformerScore, fuzzyNameMatch(local, remote));
        }
      }
      score += bestPerformerScore * 0.5;
      factors += 0.5;
    }
  }

  // Date match (weight: 0.2)
  if (date && result.releaseDate) {
    score += dateProximityScore(date, result.releaseDate) * 0.2;
    factors += 0.2;
  }

  // Normalize by number of factors used
  return factors > 0 ? score / factors : 0;
}

// --- Lookup ---

export async function lookupScene(
  filename: string,
  studio?: string,
  performers?: string[],
  date?: string,
  confidenceThreshold = DEFAULT_CONFIDENCE_THRESHOLD
): Promise<LookupResult> {
  const noMatch: LookupResult = { matched: false, performers: [], confidence: 0 };

  if (!isPornDBConfigured()) return noMatch;

  const allResults: PornDBVideoResult[] = [];

  // Strategy 1: Studio + performer name(s)
  if (studio && performers && performers.length > 0) {
    const query = `${studio} ${performers[0]}`;
    const results = await searchVideos(query, 10);
    allResults.push(...results);
  }

  // Strategy 2: Performer names + title keywords
  if (performers && performers.length > 0) {
    const titleWords = filename
      .replace(/\[.*?\]/g, '')
      .replace(/\.(mp4|mkv|avi|mov|wmv)$/i, '')
      .split(/[-_\s]+/)
      .filter(w => w.length > 3)
      .slice(0, 3);

    if (titleWords.length > 0) {
      const query = `${performers.join(' ')} ${titleWords.join(' ')}`;
      const results = await searchVideos(query, 10);
      for (const r of results) {
        if (!allResults.some(e => e.videoId === r.videoId)) {
          allResults.push(r);
        }
      }
    }
  }

  // Strategy 3: Studio + date
  if (studio && date) {
    const results = await searchVideos(`${studio} ${date}`, 10);
    for (const r of results) {
      if (!allResults.some(e => e.videoId === r.videoId)) {
        allResults.push(r);
      }
    }
  }

  if (allResults.length === 0) return noMatch;

  // Score all results
  let bestResult: PornDBVideoResult | null = null;
  let bestScore = 0;

  for (const result of allResults) {
    const score = scoreResult(result, studio, performers, date);
    if (score > bestScore) {
      bestScore = score;
      bestResult = result;
    }
  }

  if (!bestResult || bestScore < confidenceThreshold) return noMatch;

  // Get detail URL if we have a good match
  let detailUrl: string | undefined;
  try {
    const detail = await getVideoDetail(bestResult.videoId);
    if (detail) detailUrl = detail.detailUrl;
  } catch {
    // non-blocking
  }

  const matchedPerformers = [bestResult.pornstarName1, bestResult.pornstarName2].filter(Boolean);

  return {
    matched: true,
    videoId: bestResult.videoId,
    siteId: bestResult.siteId,
    siteName: bestResult.siteName,
    performers: matchedPerformers,
    releaseDate: bestResult.releaseDate,
    releaseTitle: bestResult.releaseTitle || bestResult.videoTitle,
    confidence: Math.round(bestScore * 100) / 100,
    detailUrl,
  };
}

// --- Enrichment ---

export async function enrichVideoFromPornDB(
  videoId: number,
  digestId?: number,
  log?: (msg: string) => void
): Promise<EnrichmentResult> {
  const noMatch: EnrichmentResult = { matched: false, performers: [], confidence: 0 };
  const _log = log || ((msg: string) => console.log(`[PornDB] ${msg}`));

  if (!isPornDBConfigured()) {
    _log('PornDB API key not configured');
    return noMatch;
  }

  // Get video record
  const video = await db.query.videos.findFirst({
    where: eq(schema.videos.id, videoId),
    columns: {
      id: true,
      filename: true,
      studio: true,
      performer: true,
      title: true,
      porndbVideoId: true,
    },
  });

  if (!video) {
    _log(`Video ${videoId} not found`);
    return noMatch;
  }

  // Skip if already matched
  if (video.porndbVideoId) {
    _log(`Video ${videoId} already has PornDB match (videoId: ${video.porndbVideoId})`);
    return noMatch;
  }

  const performers = parsePerformerNames(video.performer);
  _log(`Looking up: studio="${video.studio || ''}", performers=[${performers.join(', ')}], filename="${video.filename}"`);

  // Extract date from filename if present (format: [DD-MM-YYYY])
  const dateMatch = video.filename.match(/\[(\d{2}-\d{2}-\d{4})\]/);
  let date: string | undefined;
  if (dateMatch) {
    const [dd, mm, yyyy] = dateMatch[1].split('-');
    date = `${yyyy}-${mm}-${dd}`;
  }

  const result = await lookupScene(
    video.filename,
    video.studio || undefined,
    performers.length > 0 ? performers : undefined,
    date
  );

  if (!result.matched) {
    _log('No PornDB match found');
    return noMatch;
  }

  _log(`Match found: ${result.siteName} - ${result.performers.join(', ')} (confidence: ${result.confidence})`);

  // Update video with PornDB data
  await db.update(schema.videos)
    .set({
      porndbVideoId: result.videoId,
      porndbSiteId: result.siteId,
      porndbSiteName: result.siteName,
      porndbMatchConfidence: result.confidence,
      porndbMatchedAt: new Date(),
    })
    .where(eq(schema.videos.id, videoId));

  // Update performers with PornDB names if we can match them
  if (result.performers.length > 0) {
    for (const porndbName of result.performers) {
      // Try to find matching local performer
      const localPerformers = await db.query.performers.findMany({
        columns: { id: true, name: true, porndbName: true },
      });

      let bestMatch: { id: number; name: string } | null = null;
      let bestScore = 0.7; // minimum threshold for performer name matching

      for (const local of localPerformers) {
        const score = fuzzyNameMatch(local.name, porndbName);
        if (score > bestScore) {
          bestScore = score;
          bestMatch = local;
        }
      }

      if (bestMatch) {
        await db.update(schema.performers)
          .set({
            porndbName,
            updatedAt: new Date(),
          })
          .where(eq(schema.performers.id, bestMatch.id));
        _log(`Updated performer "${bestMatch.name}" with PornDB name "${porndbName}"`);
      }
    }
  }

  return {
    matched: true,
    siteName: result.siteName,
    performers: result.performers,
    confidence: result.confidence,
    videoId: result.videoId,
  };
}
