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

export interface PangolinExitNode {
  exitNodeId: string;
  name: string;
  location?: string;
  region?: string;
  online: boolean;
  capacity?: number;
  latency?: number;
}

export interface PangolinResource {
  siteResourceId: string;  // Fixed: Pangolin API uses "siteResourceId", not "resourceId"
  resourceId?: string;     // Legacy alias for backwards compatibility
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
  subnet?: string; // CIDR notation subnet (e.g., "100.90.128.0/24")
  exitNodeId?: string; // Exit node ID for tunneled sites
}

// HTTP Resource (for web services) - Correct Pangolin API schema for CREATE
// Uses endpoint: PUT /org/{orgId}/site-resource
// The 'http: true' field differentiates HTTP resources from client-only resources
export interface CreateHttpResourcePayload {
  name: string;
  type: 'http';  // Internal routing flag only, not sent to API
  domainId: string;  // Domain ID from listDomains()
  subdomain: string;  // Subdomain only (e.g., "app") or empty string for root
  http: true;  // REQUIRED: Set to true to create HTTP proxy resource (shows in Public Resources)
  ssl?: boolean;  // Enable SSL/TLS (default: false)
  enabled?: boolean;  // Enable the resource (default: false)
  // To make resource publicly accessible (not protected), use updateResource() with blockAccess: false
}

// Raw TCP/UDP Resource
export interface CreateRawResourcePayload {
  name: string;
  type: 'tcp' | 'udp';
  proxyPort: number;
  stickySession?: boolean;
  enabled?: boolean;
}

export type CreateResourcePayload = CreateHttpResourcePayload | CreateRawResourcePayload;

export interface CreateTargetPayload {
  method: 'http' | 'https';
  host: string;
  port: number;
}

export interface PangolinDomain {
  domainId: string;
  baseDomain: string; // Fixed: was "domain"
  verified: boolean;
  type?: string;
  failed?: boolean;
  configManaged?: boolean;
}

export interface UpdateResourcePayload {
  name?: string;
  subdomain?: string;
  fullDomain?: string;
  ssl?: boolean;
  active?: boolean;
  blockAccess?: boolean;
  proxyPort?: number;
  protocol?: string;
  domainBindings?: string[];
}

export interface PangolinCertificate {
  certId: string;
  domainId: string;
  domain: string;
  status: 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'FAILED';
  issuedAt?: string;
  expiresAt?: string;
  autoRenew?: boolean;
  issuer?: string;
}

export interface UpdateCertificatePayload {
  autoRenew?: boolean;
}

export interface PangolinConnectedClient {
  clientId: string;
  resourceId: string;
  ipAddress: string;
  connectedAt: string;
  lastSeen: string;
  bytesIn: number;
  bytesOut: number;
  online: boolean;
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
          'Authorization': `Bearer ${this.apiKey}`,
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
          headers: { 'Authorization': `Bearer ${this.apiKey}` },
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
    const res = await this.request<unknown>('GET', `/org/${this.orgId}/sites`);

    // Handle direct array (edge case)
    if (Array.isArray(res)) {
      logger.info('listSites: received direct array');
      return res as PangolinSite[];
    }

    const obj = res as Record<string, unknown>;

    // Official Pangolin format: { data: { sites: [...], pagination: {...} } }
    if (obj.data && typeof obj.data === 'object') {
      const dataObj = obj.data as Record<string, unknown>;
      if (Array.isArray(dataObj.sites)) {
        logger.info(`listSites: extracted ${dataObj.sites.length} sites from data.sites`);
        return dataObj.sites as PangolinSite[];
      }
    }

    // Fallback: { sites: [...] } or { data: [...] }
    if (Array.isArray(obj.sites)) {
      logger.info(`listSites: extracted ${obj.sites.length} sites from sites`);
      return obj.sites as PangolinSite[];
    }
    if (Array.isArray(obj.data)) {
      logger.info(`listSites: extracted ${obj.data.length} sites from data`);
      return obj.data as PangolinSite[];
    }

    logger.warn('listSites: could not extract sites array from response, returning empty');
    return [];
  }

  async listExitNodes(): Promise<PangolinExitNode[]> {
    try {
      const res = await this.request<unknown>(
        'GET',
        `/org/${this.orgId}/exit-nodes`,
      );

      // Handle direct array (edge case)
      if (Array.isArray(res)) {
        logger.info('listExitNodes: received direct array');
        return res.filter(node =>
          node &&
          typeof node.exitNodeId === 'string' &&
          typeof node.name === 'string' &&
          typeof node.online === 'boolean'
        ) as PangolinExitNode[];
      }

      const obj = res as Record<string, unknown>;

      // Official Pangolin format: { data: { exitNodes: [...], pagination: {...} } }
      if (obj.data && typeof obj.data === 'object') {
        const dataObj = obj.data as Record<string, unknown>;
        if (Array.isArray(dataObj.exitNodes)) {
          logger.info(`listExitNodes: extracted ${dataObj.exitNodes.length} exit nodes from data.exitNodes`);
          return dataObj.exitNodes.filter(node =>
            node &&
            typeof node.exitNodeId === 'string' &&
            typeof node.name === 'string' &&
            typeof node.online === 'boolean'
          ) as PangolinExitNode[];
        }
      }

      // Fallback: { exitNodes: [...] } or { data: [...] }
      if (Array.isArray(obj.exitNodes)) {
        logger.info(`listExitNodes: extracted ${obj.exitNodes.length} exit nodes from exitNodes`);
        return obj.exitNodes.filter(node =>
          node &&
          typeof node.exitNodeId === 'string' &&
          typeof node.name === 'string' &&
          typeof node.online === 'boolean'
        ) as PangolinExitNode[];
      }
      if (Array.isArray(obj.data)) {
        logger.info(`listExitNodes: extracted ${obj.data.length} exit nodes from data`);
        return obj.data.filter(node =>
          node &&
          typeof node.exitNodeId === 'string' &&
          typeof node.name === 'string' &&
          typeof node.online === 'boolean'
        ) as PangolinExitNode[];
      }

      logger.warn('listExitNodes: could not extract exit nodes array from response, returning empty');
      return [];
    } catch (err) {
      // Exit nodes endpoint not available (404) - this is OK for self-hosted
      if (err instanceof Error && err.message.includes('404')) {
        logger.info('Pangolin exit-nodes endpoint not available (self-hosted mode without separate exit nodes)');
        return [];
      }
      // Other errors - log but don't fail
      logger.warn('Failed to fetch exit nodes:', err);
      return [];
    }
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
    const res = await this.request<unknown>(
      'GET',
      `/org/${this.orgId}/site-resources`,
    );

    // DEBUG: Log full response structure
    logger.info(`listResources raw response: ${JSON.stringify(res, null, 2)}`);

    // Handle direct array (edge case)
    if (Array.isArray(res)) {
      logger.info(`listResources: received direct array with ${res.length} items`);
      if (res.length > 0) {
        logger.info(`First resource: ${JSON.stringify(res[0], null, 2)}`);
      }
      return res as PangolinResource[];
    }

    const obj = res as Record<string, unknown>;

    // Official Pangolin format: { data: { siteResources: [...], pagination: {...} } }
    if (obj.data && typeof obj.data === 'object') {
      const dataObj = obj.data as Record<string, unknown>;
      if (Array.isArray(dataObj.siteResources)) {
        logger.info(`listResources: extracted ${dataObj.siteResources.length} resources from data.siteResources`);
        if (dataObj.siteResources.length > 0) {
          logger.info(`First resource from data.siteResources: ${JSON.stringify(dataObj.siteResources[0], null, 2)}`);
        }
        return dataObj.siteResources as PangolinResource[];
      }
    }

    // Fallback: { resources: [...] } or { data: [...] }
    if (Array.isArray(obj.resources)) {
      logger.info(`listResources: extracted ${obj.resources.length} resources from .resources`);
      if (obj.resources.length > 0) {
        logger.info(`First resource from .resources: ${JSON.stringify(obj.resources[0], null, 2)}`);
      }
      return obj.resources as PangolinResource[];
    }
    if (Array.isArray(obj.data)) {
      logger.info(`listResources: extracted ${obj.data.length} resources from .data`);
      if (obj.data.length > 0) {
        logger.info(`First resource from .data: ${JSON.stringify(obj.data[0], null, 2)}`);
      }
      return obj.data as PangolinResource[];
    }

    logger.warn('listResources: could not extract resources array from response, returning empty');
    return [];
  }

  async getResource(resourceId: string): Promise<PangolinResource> {
    return this.request<PangolinResource>('GET', `/site-resource/${resourceId}`);
  }

  async createResource(siteId: string, data: CreateResourcePayload): Promise<PangolinResource> {
    // All resources use the same endpoint: PUT /org/{orgId}/site-resource
    // HTTP resources are differentiated by the 'http: true' field in the payload
    const endpoint = `/org/${this.orgId}/site-resource`;

    // Remove 'type' from payload - it's only for internal routing logic, not sent to API
    const { type, ...payload } = data;

    const isHttpResource = (data as CreateHttpResourcePayload).http === true;
    logger.info(`createResource endpoint: ${endpoint} (${isHttpResource ? 'HTTP' : 'CLIENT'} resource)`);
    logger.info(`createResource payload: ${JSON.stringify(payload, null, 2)}`);

    const result = await this.request<PangolinResource>(
      'PUT',
      endpoint,
      payload,
    );

    // DEBUG: Log the response to see what fields are returned
    logger.info(`createResource response: ${JSON.stringify(result, null, 2)}`);

    return result;
  }

  async updateResource(resourceId: string, data: UpdateResourcePayload): Promise<PangolinResource> {
    return this.request<PangolinResource>('POST', `/site-resource/${resourceId}`, data);
  }

  async deleteResource(resourceId: string): Promise<void> {
    await this.request<void>('DELETE', `/site-resource/${resourceId}`);
  }

  async createTarget(resourceId: string, data: CreateTargetPayload): Promise<unknown> {
    // Try the standard endpoint first
    return this.request<unknown>(
      'POST',
      `/resource/${resourceId}/target`,
      data,
    );
  }

  /**
   * Alternative target creation method that tries different endpoint formats
   * Used for debugging target creation failures
   */
  async createTargetAlt(resourceId: string, data: CreateTargetPayload, format: 'standard' | 'site-resource' = 'standard'): Promise<{ success: boolean; endpoint: string; response: unknown; error?: string }> {
    const endpoints = {
      'standard': `/resource/${resourceId}/target`,
      'site-resource': `/site-resource/${resourceId}/target`,
    };

    const endpoint = endpoints[format];
    logger.info(`Trying target creation with format "${format}" at ${endpoint}`);

    try {
      const response = await this.request<unknown>('POST', endpoint, data);
      logger.info(`✅ Target creation succeeded at ${endpoint}`);
      return {
        success: true,
        endpoint,
        response,
      };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      logger.warn(`❌ Target creation failed at ${endpoint}: ${error}`);
      return {
        success: false,
        endpoint,
        response: null,
        error,
      };
    }
  }

  // --- Domains ---

  async listDomains(): Promise<PangolinDomain[]> {
    const res = await this.request<unknown>(
      'GET',
      `/org/${this.orgId}/domains`,
    );

    // Handle direct array
    if (Array.isArray(res)) {
      return res as PangolinDomain[];
    }

    const obj = res as Record<string, unknown>;

    // Check nested data.domains
    if (obj.data && typeof obj.data === 'object') {
      const dataObj = obj.data as Record<string, unknown>;
      if (Array.isArray(dataObj.domains)) {
        return dataObj.domains as PangolinDomain[];
      }
    }

    // Fallback
    if (Array.isArray(obj.domains)) {
      return obj.domains as PangolinDomain[];
    }
    if (Array.isArray(obj.data)) {
      return obj.data as PangolinDomain[];
    }

    logger.warn('listDomains: could not extract domains array, returning empty');
    return [];
  }

  async listResourcesForSite(siteId: string): Promise<PangolinResource[]> {
    const res = await this.request<{ data: PangolinResource[] } | PangolinResource[]>(
      'GET',
      `/org/${this.orgId}/site/${siteId}/resources`,
    );
    return Array.isArray(res) ? res : (res.data || []);
  }

  async getResourceByNiceId(siteId: string, niceId: string): Promise<PangolinResource> {
    return this.request<PangolinResource>(
      'GET',
      `/org/${this.orgId}/site/${siteId}/resource/nice/${niceId}`,
    );
  }

  // --- Certificates ---

  async getCertificate(domainId: string, domain: string): Promise<PangolinCertificate> {
    return this.request<PangolinCertificate>(
      'GET',
      `/org/${this.orgId}/certificate/${domainId}/${domain}`,
    );
  }

  async updateCertificate(certId: string, data: UpdateCertificatePayload): Promise<PangolinCertificate> {
    return this.request<PangolinCertificate>('POST', `/certificate/${certId}`, data);
  }

  // --- Clients ---

  async listClients(siteResourceId: string): Promise<PangolinConnectedClient[]> {
    const res = await this.request<{ data: PangolinConnectedClient[] } | PangolinConnectedClient[]>(
      'GET',
      `/site-resource/${siteResourceId}/clients`,
    );
    return Array.isArray(res) ? res : (res.data || []);
  }
}

export const pangolinClient = new PangolinClient();
