import { env } from '../config/env';
import { logger } from '../utils/logger';

// --- Types ---

export interface PangolinSite {
  siteId: string;
  name: string;
  orgId: string;
  niceId: string;
  pubKey?: string;
  subnet?: string;
  megabytesIn?: number;
  megabytesOut?: number;
  lastSeen?: string;
  online?: boolean;
  type?: string;
}

export interface PangolinResource {
  resourceId: string;
  siteId: string;
  orgId: string;
  name: string;
  subdomain?: string;
  fullDomain?: string;
  ssl?: boolean;
  blockAccess?: boolean;
  active?: boolean;
  proxyPort?: number;
  protocol?: string;
  domainBindings?: string[];
}

export interface PangolinNewt {
  newtId: string;
  secret: string;
  siteId: string;
}

export interface CreateSitePayload {
  name: string;
  type?: string;
}

export interface CreateResourcePayload {
  name: string;
  siteId: string;
  subdomain?: string;
  fullDomain?: string;
  ssl?: boolean;
  http?: boolean;
  protocol?: string;
  domainBindings?: string[];
  proxyPort?: number;
}

export interface UpdateResourcePayload {
  name?: string;
  subdomain?: string;
  fullDomain?: string;
  ssl?: boolean;
  active?: boolean;
  proxyPort?: number;
  protocol?: string;
}

// --- Client ---

class PangolinClient {
  private get baseUrl(): string {
    return env.PANGOLIN_API_URL;
  }

  private get apiKey(): string {
    return env.PANGOLIN_API_KEY;
  }

  private get orgId(): string {
    return env.PANGOLIN_ORG_ID;
  }

  get configured(): boolean {
    return !!(this.baseUrl && this.apiKey && this.orgId);
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    if (!this.baseUrl || !this.apiKey) {
      throw new Error('Pangolin API not configured. Set PANGOLIN_API_URL and PANGOLIN_API_KEY.');
    }

    const url = `${this.baseUrl}${path}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    try {
      const res = await fetch(url, {
        method,
        headers: {
          'x-api-key': this.apiKey,
          'Content-Type': 'application/json',
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Pangolin API ${method} ${path} returned ${res.status}: ${text}`);
      }

      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        return await res.json() as T;
      }
      return {} as T;
    } finally {
      clearTimeout(timeout);
    }
  }

  async healthCheck(): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(`${this.baseUrl}/`, {
          headers: { 'x-api-key': this.apiKey },
          signal: controller.signal,
        });
        return res.ok;
      } finally {
        clearTimeout(timeout);
      }
    } catch (err) {
      logger.warn('Pangolin health check failed:', err instanceof Error ? err.message : err);
      return false;
    }
  }

  // --- Sites ---

  async listSites(): Promise<PangolinSite[]> {
    const res = await this.request<{ data: PangolinSite[] } | PangolinSite[]>(
      'GET',
      `/org/${this.orgId}/sites`,
    );
    return Array.isArray(res) ? res : (res.data || []);
  }

  async getSite(siteId: string): Promise<PangolinSite> {
    return this.request<PangolinSite>('GET', `/site/${siteId}`);
  }

  async createSite(data: CreateSitePayload): Promise<PangolinSite & { newt?: PangolinNewt }> {
    return this.request<PangolinSite & { newt?: PangolinNewt }>(
      'PUT',
      `/org/${this.orgId}/site`,
      data,
    );
  }

  async deleteSite(siteId: string): Promise<void> {
    await this.request<void>('DELETE', `/site/${siteId}`);
  }

  // --- Resources ---

  async listResources(): Promise<PangolinResource[]> {
    const res = await this.request<{ data: PangolinResource[] } | PangolinResource[]>(
      'GET',
      `/org/${this.orgId}/resources`,
    );
    return Array.isArray(res) ? res : (res.data || []);
  }

  async getResource(resourceId: string): Promise<PangolinResource> {
    return this.request<PangolinResource>('GET', `/resource/${resourceId}`);
  }

  async createResource(data: CreateResourcePayload): Promise<PangolinResource> {
    return this.request<PangolinResource>(
      'PUT',
      `/org/${this.orgId}/resource`,
      data,
    );
  }

  async updateResource(resourceId: string, data: UpdateResourcePayload): Promise<PangolinResource> {
    return this.request<PangolinResource>('POST', `/resource/${resourceId}`, data);
  }

  async deleteResource(resourceId: string): Promise<void> {
    await this.request<void>('DELETE', `/resource/${resourceId}`);
  }
}

export const pangolinClient = new PangolinClient();
