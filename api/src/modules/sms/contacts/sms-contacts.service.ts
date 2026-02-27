import { prisma } from '../../../config/database';
import { Prisma } from '@prisma/client';
import { termuxClient } from '../../../services/termux.client';
import type { CreateContactListInput, UpdateContactListInput, CreateContactEntryInput } from './sms-contacts.schemas';

/**
 * Normalize a phone number: strip non-digit characters, validate 10-11 digits.
 * Returns null if invalid.
 */
function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 11 && digits.startsWith('1')) return digits;
  return null;
}

/**
 * Parse CSV text into rows of objects. Supports comma and tab delimiters.
 * First row is treated as headers.
 */
function parseCsv(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];

  // Detect delimiter (tab vs comma)
  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  const headers = lines[0].split(delimiter).map((h) => h.trim().replace(/^["']|["']$/g, ''));
  const rows: Record<string, string>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].split(delimiter).map((v) => v.trim().replace(/^["']|["']$/g, ''));
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = values[idx] || '';
    });
    rows.push(row);
  }

  return rows;
}

/**
 * Detect which CSV column contains phone numbers by header name.
 */
function detectPhoneColumn(headers: string[]): string | null {
  const patterns = ['phone', 'mobile', 'cell', 'telephone', 'tel', 'number', 'sms'];
  const lower = headers.map((h) => h.toLowerCase());
  for (const pattern of patterns) {
    const idx = lower.findIndex((h) => h.includes(pattern));
    if (idx >= 0) return headers[idx];
  }
  return null;
}

/**
 * Detect which CSV column contains names by header name.
 */
function detectNameColumn(headers: string[]): string | null {
  const patterns = ['name', 'full_name', 'fullname', 'contact', 'first_name'];
  const lower = headers.map((h) => h.toLowerCase());
  for (const pattern of patterns) {
    const idx = lower.findIndex((h) => h.includes(pattern));
    if (idx >= 0) return headers[idx];
  }
  return null;
}

/**
 * Detect which CSV column contains email addresses by header name.
 */
function detectEmailColumn(headers: string[]): string | null {
  const patterns = ['email', 'e-mail', 'mail'];
  const lower = headers.map((h) => h.toLowerCase());
  for (const pattern of patterns) {
    const idx = lower.findIndex((h) => h.includes(pattern));
    if (idx >= 0) return headers[idx];
  }
  return null;
}

export const smsContactsService = {
  async createList(data: CreateContactListInput, userId?: string) {
    return prisma.smsContactList.create({
      data: {
        name: data.name,
        createdByUserId: userId,
      },
    });
  },

  async findAll(page = 1, limit = 50) {
    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      prisma.smsContactList.findMany({
        where: { status: 'ACTIVE' },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          createdByUser: { select: { id: true, name: true, email: true } },
          _count: { select: { entries: true, campaigns: true } },
        },
      }),
      prisma.smsContactList.count({ where: { status: 'ACTIVE' } }),
    ]);
    return { items, total, page, limit };
  },

  async findById(id: string) {
    return prisma.smsContactList.findUnique({
      where: { id },
      include: {
        createdByUser: { select: { id: true, name: true, email: true } },
        _count: { select: { entries: true, campaigns: true } },
      },
    });
  },

  async getEntries(listId: string, page = 1, limit = 100) {
    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      prisma.smsContactListEntry.findMany({
        where: { listId },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.smsContactListEntry.count({ where: { listId } }),
    ]);
    return { items, total, page, limit };
  },

  async updateList(id: string, data: UpdateContactListInput) {
    return prisma.smsContactList.update({
      where: { id },
      data,
    });
  },

  async archiveList(id: string) {
    return prisma.smsContactList.update({
      where: { id },
      data: { status: 'ARCHIVED' },
    });
  },

  async addEntry(listId: string, data: CreateContactEntryInput) {
    const phone = normalizePhone(data.phone);
    if (!phone) throw new Error('Invalid phone number');

    const entry = await prisma.smsContactListEntry.upsert({
      where: { listId_phone: { listId, phone } },
      create: {
        listId,
        phone,
        name: data.name,
        email: data.email,
        customFields: data.customFields as Prisma.InputJsonValue,
      },
      update: {
        name: data.name,
        email: data.email,
        customFields: data.customFields as Prisma.InputJsonValue,
      },
    });

    // Update total count
    const count = await prisma.smsContactListEntry.count({ where: { listId } });
    await prisma.smsContactList.update({ where: { id: listId }, data: { totalContacts: count } });

    return entry;
  },

  async deleteEntry(id: string) {
    const entry = await prisma.smsContactListEntry.delete({ where: { id } });
    // Update total count
    const count = await prisma.smsContactListEntry.count({ where: { listId: entry.listId } });
    await prisma.smsContactList.update({ where: { id: entry.listId }, data: { totalContacts: count } });
    return entry;
  },

  /**
   * Import contacts from CSV text into a list.
   * Normalizes phone numbers, deduplicates by phone within the list.
   */
  async importCsv(listId: string, csvText: string, filename?: string) {
    const rows = parseCsv(csvText);
    if (rows.length === 0) throw new Error('CSV file is empty or has no data rows');

    const headers = Object.keys(rows[0]);
    const phoneCol = detectPhoneColumn(headers);
    if (!phoneCol) throw new Error('Could not detect phone column in CSV. Expected a column named "phone", "mobile", "cell", etc.');

    const nameCol = detectNameColumn(headers);
    const emailCol = detectEmailColumn(headers);

    // Columns that aren't phone/name/email become custom fields
    const customCols = headers.filter((h) => h !== phoneCol && h !== nameCol && h !== emailCol);

    let imported = 0;
    let skipped = 0;
    let duplicates = 0;

    for (const row of rows) {
      const rawPhone = row[phoneCol];
      if (!rawPhone) { skipped++; continue; }

      const phone = normalizePhone(rawPhone);
      if (!phone) { skipped++; continue; }

      const customFields: Record<string, string> = {};
      for (const col of customCols) {
        if (row[col]) customFields[col] = row[col];
      }

      try {
        await prisma.smsContactListEntry.upsert({
          where: { listId_phone: { listId, phone } },
          create: {
            listId,
            phone,
            name: nameCol ? row[nameCol] || undefined : undefined,
            email: emailCol ? row[emailCol] || undefined : undefined,
            customFields: Object.keys(customFields).length > 0 ? customFields as unknown as Prisma.InputJsonValue : undefined,
          },
          update: {
            name: nameCol ? row[nameCol] || undefined : undefined,
            email: emailCol ? row[emailCol] || undefined : undefined,
            customFields: Object.keys(customFields).length > 0 ? customFields as unknown as Prisma.InputJsonValue : undefined,
          },
        });
        imported++;
      } catch {
        duplicates++;
      }
    }

    // Update total count + filename
    const count = await prisma.smsContactListEntry.count({ where: { listId } });
    await prisma.smsContactList.update({
      where: { id: listId },
      data: {
        totalContacts: count,
        ...(filename ? { originalFilename: filename } : {}),
      },
    });

    return { imported, skipped, duplicates, total: count };
  },

  /**
   * Import contacts from the phone's address book via Termux API
   */
  async importFromPhone(listId: string) {
    const contacts = await termuxClient.getContacts();
    if (contacts.length === 0) throw new Error('No contacts returned from phone');

    let imported = 0;
    let skipped = 0;

    for (const contact of contacts) {
      if (!contact.number) { skipped++; continue; }

      const phone = normalizePhone(contact.number);
      if (!phone) { skipped++; continue; }

      try {
        await prisma.smsContactListEntry.upsert({
          where: { listId_phone: { listId, phone } },
          create: { listId, phone, name: contact.name || undefined },
          update: { name: contact.name || undefined },
        });
        imported++;
      } catch {
        skipped++;
      }
    }

    const count = await prisma.smsContactListEntry.count({ where: { listId } });
    await prisma.smsContactList.update({ where: { id: listId }, data: { totalContacts: count } });

    return { imported, skipped, total: count };
  },

  /**
   * Find and count duplicate phone numbers within a list
   */
  async deduplicateList(listId: string) {
    // Since we have a unique constraint on [listId, phone], true duplicates
    // shouldn't exist. This method counts entries and returns stats.
    const count = await prisma.smsContactListEntry.count({ where: { listId } });
    return { totalEntries: count, duplicatesRemoved: 0 };
  },
};
