import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import * as fs from 'fs';
import * as path from 'path';
import { env } from '../config/env';
import { logger } from '../utils/logger';
import { siteSettingsService } from '../modules/settings/settings.service';

interface SendEmailOptions {
  to: string;
  subject: string;
  replyTo?: string;
  html: string;
  text: string;
}

interface SendEmailResult {
  success: boolean;
  messageId?: string;
  testMode: boolean;
}

interface SendCampaignEmailOptions {
  recipientEmail: string;
  recipientName?: string;
  recipientLevel?: string;
  userEmail: string;
  userName: string;
  postalCode: string;
  subject: string;
  message: string;
  campaignTitle: string;
}

// In-memory template cache
const templateCache = new Map<string, string>();

class EmailService {
  private transporter: Transporter;

  constructor() {
    this.transporter = this.createTransporter(env.SMTP_HOST, env.SMTP_PORT, env.SMTP_USER, env.SMTP_PASS);
  }

  private createTransporter(host: string, port: number, user: string, pass: string): Transporter {
    const config: Record<string, unknown> = { host, port };

    // Only set auth if user is provided (MailHog doesn't need auth)
    if (user) {
      config.auth = { user, pass };
    }

    return nodemailer.createTransport(config as nodemailer.TransportOptions);
  }

  /** Rebuild transporter from DB settings (with env fallback). Call after SMTP settings change. */
  async rebuildTransporter(): Promise<void> {
    try {
      const settings = await siteSettingsService.get();
      const provider = settings.smtpActiveProvider || 'mailhog';

      let host: string, port: number, user: string, pass: string;

      if (provider === 'mailhog') {
        host = 'mailhog-changemaker';
        port = 1025;
        user = '';
        pass = '';
      } else {
        host = settings.smtpHost || env.SMTP_HOST;
        port = settings.smtpPort || env.SMTP_PORT;
        user = settings.smtpUser || env.SMTP_USER;
        pass = settings.smtpPass || env.SMTP_PASS;
      }

      this.transporter = this.createTransporter(host, port, user, pass);
      logger.info(`SMTP transporter rebuilt: provider=${provider} ${host}:${port} (auth=${!!user})`);
    } catch (err) {
      logger.error('Failed to rebuild SMTP transporter, keeping current config:', err);
    }
  }

  async testConnection(): Promise<boolean> {
    try {
      await this.transporter.verify();
      logger.info('SMTP connection verified');
      return true;
    } catch (err) {
      logger.error('SMTP connection failed:', err);
      return false;
    }
  }

  loadTemplate(name: string, type: 'html' | 'txt'): string {
    const key = `${name}.${type}`;
    const cached = templateCache.get(key);
    if (cached) return cached;

    const templatePath = path.join(process.cwd(), 'src', 'templates', 'email', `${name}.${type}`);
    const content = fs.readFileSync(templatePath, 'utf-8');
    templateCache.set(key, content);
    return content;
  }

  processTemplate(template: string, vars: Record<string, string>): string {
    let result = template;

    // Handle {{#if VAR}}...{{/if}} conditionals
    result = result.replace(/\{\{#if (\w+)\}\}([\s\S]*?)\{\{\/if\}\}/g, (_match, varName, content) => {
      return vars[varName] ? content : '';
    });

    // Handle {{VAR}} replacements
    for (const [key, value] of Object.entries(vars)) {
      result = result.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), value);
    }

    return result;
  }

  private async getFromField(): Promise<string> {
    try {
      const settings = await siteSettingsService.get();
      const name = settings.emailFromName || env.SMTP_FROM_NAME;
      const address = settings.smtpFromAddress || env.SMTP_FROM;
      return `${name} <${address}>`;
    } catch {
      return `${env.SMTP_FROM_NAME} <${env.SMTP_FROM}>`;
    }
  }

  private async getOrganizationName(): Promise<string> {
    try {
      const settings = await siteSettingsService.get();
      return settings.organizationName || 'Changemaker Lite';
    } catch {
      return 'Changemaker Lite';
    }
  }

  private async getEmailTestConfig(): Promise<{ testMode: boolean; testRecipient: string }> {
    try {
      const settings = await siteSettingsService.get();
      return {
        testMode: settings.emailTestMode,
        testRecipient: settings.testEmailRecipient || env.TEST_EMAIL_RECIPIENT,
      };
    } catch {
      return {
        testMode: env.EMAIL_TEST_MODE === 'true',
        testRecipient: env.TEST_EMAIL_RECIPIENT,
      };
    }
  }

  async sendEmail(options: SendEmailOptions): Promise<SendEmailResult> {
    const { testMode, testRecipient } = await this.getEmailTestConfig();
    const from = await this.getFromField();

    let to = options.to;
    let subject = options.subject;

    if (testMode) {
      subject = `[TEST - Original: ${options.to}] ${options.subject}`;
      to = testRecipient;
    }

    try {
      const info = await this.transporter.sendMail({
        from,
        to,
        subject,
        replyTo: options.replyTo,
        html: options.html,
        text: options.text,
      });

      logger.info(`Email sent: ${info.messageId} to=${to} testMode=${testMode}`);

      return {
        success: true,
        messageId: info.messageId,
        testMode,
      };
    } catch (err) {
      logger.error('Failed to send email:', err);
      return {
        success: false,
        testMode,
      };
    }
  }

  async sendCampaignEmail(options: SendCampaignEmailOptions): Promise<SendEmailResult> {
    const htmlTemplate = this.loadTemplate('campaign-email', 'html');
    const txtTemplate = this.loadTemplate('campaign-email', 'txt');
    const orgName = await this.getOrganizationName();

    const vars: Record<string, string> = {
      CAMPAIGN_TITLE: options.campaignTitle,
      MESSAGE: options.message,
      USER_NAME: options.userName,
      USER_EMAIL: options.userEmail,
      POSTAL_CODE: options.postalCode,
      RECIPIENT_NAME: options.recipientName || '',
      RECIPIENT_LEVEL: options.recipientLevel || '',
      ORGANIZATION_NAME: orgName,
      TIMESTAMP: new Date().toISOString(),
    };

    const html = this.processTemplate(htmlTemplate, vars);
    const text = this.processTemplate(txtTemplate, vars);

    return this.sendEmail({
      to: options.recipientEmail,
      subject: options.subject,
      replyTo: options.userEmail,
      html,
      text,
    });
  }

  async sendResponseVerification(options: {
    recipientEmail: string;
    campaignTitle: string;
    responseType: string;
    responseText: string;
    submitterName: string;
    verificationUrl: string;
    reportUrl: string;
  }): Promise<SendEmailResult> {
    const htmlTemplate = this.loadTemplate('response-verification', 'html');
    const txtTemplate = this.loadTemplate('response-verification', 'txt');
    const orgName = await this.getOrganizationName();

    const vars: Record<string, string> = {
      CAMPAIGN_TITLE: options.campaignTitle,
      RESPONSE_TYPE: options.responseType.replace(/_/g, ' '),
      RESPONSE_TEXT: options.responseText.length > 500
        ? options.responseText.slice(0, 500) + '...'
        : options.responseText,
      SUBMITTER_NAME: options.submitterName,
      SUBMITTED_DATE: new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' }),
      VERIFICATION_URL: options.verificationUrl,
      REPORT_URL: options.reportUrl,
      ORGANIZATION_NAME: orgName,
      TIMESTAMP: new Date().toISOString(),
    };

    const html = this.processTemplate(htmlTemplate, vars);
    const text = this.processTemplate(txtTemplate, vars);

    return this.sendEmail({
      to: options.recipientEmail,
      subject: `Verify Response — ${options.campaignTitle}`,
      html,
      text,
    });
  }
}

export const emailService = new EmailService();
