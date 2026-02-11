import { Prisma, SupportLevel } from '@prisma/client';
import { parse } from 'csv-parse/sync';
import { stringify } from 'csv-stringify/sync';
import proj4 from 'proj4';
import { prisma } from '../../../config/database';
import { AppError } from '../../../middleware/error-handler';
import { geocodingService } from '../geocoding/geocoding.service';
import { logger } from '../../../utils/logger';
import { recordLocationQuery } from '../../../utils/metrics';
import { isPointInPolygon, parseGeoJsonPolygon } from '../../../utils/spatial';
import type { CreateLocationInput, UpdateLocationInput, ListLocationsInput, BulkImportInput } from './locations.schemas';

// Statistics Canada Lambert Conformal Conic projection (EPSG:3347) → WGS84 (EPSG:4326)
proj4.defs('EPSG:3347', '+proj=lcc +lat_1=49 +lat_2=77 +lat_0=63.390675 +lon_0=-91.86666666666666 +x_0=6200000 +y_0=3000000 +ellps=GRS80 +units=m +no_defs');

interface ImportFilters {
  cutPolygon?: number[][][];
  bounds?: { north: number; south: number; east: number; west: number };
  city?: string;
  province?: string;
}

interface CsvRow {
  address?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  unitNumber?: string;
  supportLevel?: string;
  sign?: string;
  signSize?: string;
  notes?: string;
  latitude?: string;
  longitude?: string;
}

// Map CSV header names to our fields (case-insensitive, flexible)
const CSV_HEADER_MAP: Record<string, keyof CsvRow> = {
  'address': 'address',
  'street': 'address',
  'street address': 'address',
  'first name': 'firstName',
  'firstname': 'firstName',
  'first': 'firstName',
  'last name': 'lastName',
  'lastname': 'lastName',
  'last': 'lastName',
  'email': 'email',
  'e-mail': 'email',
  'phone': 'phone',
  'telephone': 'phone',
  'tel': 'phone',
  'phone number': 'phone',
  'unit': 'unitNumber',
  'unit number': 'unitNumber',
  'unitnumber': 'unitNumber',
  'apt': 'unitNumber',
  'apartment': 'unitNumber',
  'suite': 'unitNumber',
  'support level': 'supportLevel',
  'supportlevel': 'supportLevel',
  'support': 'supportLevel',
  'level': 'supportLevel',
  'sign': 'sign',
  'lawn sign': 'sign',
  'sign size': 'signSize',
  'signsize': 'signSize',
  'notes': 'notes',
  'note': 'notes',
  'comments': 'notes',
  'latitude': 'latitude',
  'lat': 'latitude',
  'longitude': 'longitude',
  'lng': 'longitude',
  'lon': 'longitude',
};

// NAR (National Address Register) column name mapping → internal keys
// Supports both 2025 NAR format (CIVIC_NO, OFFICIAL_STREET_NAME, BG_X/BG_Y)
// and legacy format (STR_NBR, STR_NME, LAT/LNG)
const NAR_HEADER_MAP: Record<string, string> = {
  // 2025 NAR Address file columns
  'civic_no': 'CIVIC_NO',
  'civic_no_suffix': 'CIVIC_NO_SUFFIX',
  'official_street_name': 'STREET_NAME',
  'official_street_type': 'STREET_TYPE',
  'official_street_dir': 'STREET_DIR',
  'apt_no_label': 'UNIT_NBR',
  'bg_x': 'BG_X',
  'bg_y': 'BG_Y',
  'bg_latitude': 'LAT',
  'bg_longitude': 'LNG',
  'mail_mun_name': 'CITY',
  'csd_eng_name': 'CSD_NAME',
  'mail_prov_abvn': 'PROV',
  'prov_code': 'PROV_CODE',
  'mail_postal_code': 'POSTAL_CODE',
  'fed_eng_name': 'FED_DISTRICT',
  'fed_code': 'FED_CODE',
  'bu_use': 'BU_USE',
  // Legacy column support (backward compatibility)
  'str_nbr': 'CIVIC_NO', 'street_number': 'CIVIC_NO', 'house_number': 'CIVIC_NO',
  'str_nme': 'STREET_NAME', 'street_name': 'STREET_NAME',
  'str_typ': 'STREET_TYPE', 'street_type': 'STREET_TYPE',
  'str_dir': 'STREET_DIR', 'street_direction': 'STREET_DIR',
  'unit_nbr': 'UNIT_NBR', 'unit': 'UNIT_NBR', 'suite': 'UNIT_NBR',
  'lat': 'LAT', 'latitude': 'LAT',
  'lng': 'LNG', 'lon': 'LNG', 'longitude': 'LNG', 'long': 'LNG',
  'city': 'CITY', 'mun_nme': 'CITY', 'municipality': 'CITY',
  'prov': 'PROV', 'province': 'PROV', 'prv_nme': 'PROV',
};

// Columns that indicate NAR format (match 3+ = NAR)
const NAR_DETECT_COLUMNS = [
  'CIVIC_NO', 'OFFICIAL_STREET_NAME', 'OFFICIAL_STREET_TYPE',  // 2025 NAR
  'BG_X', 'BG_Y', 'MAIL_POSTAL_CODE', 'MAIL_PROV_ABVN',      // 2025 NAR
  'BG_LATITUDE', 'BG_LONGITUDE',                                // 2025 NAR Location files
  'STR_NBR', 'STR_NME', 'STR_TYP', 'LAT', 'LNG',             // Legacy
];

function detectNarFormat(headers: string[]): boolean {
  const normalizedHeaders = headers.map((h) => h.trim().toUpperCase());
  let matchCount = 0;
  const matched = new Set<string>();
  for (const col of NAR_DETECT_COLUMNS) {
    if (normalizedHeaders.includes(col) && !matched.has(col)) {
      matched.add(col);
      matchCount++;
    }
  }
  // Also check via aliases (lowercase header → uppercase target)
  for (const h of normalizedHeaders) {
    const alias = NAR_HEADER_MAP[h.toLowerCase()];
    if (alias && !matched.has(h)) {
      matched.add(h);
      matchCount++;
    }
  }
  return matchCount >= 3;
}

/** Convert BG_X/BG_Y (EPSG:3347 Lambert) to [lat, lng] (WGS84) */
function lambertToLatLng(bgX: number, bgY: number): [number, number] {
  const [lng, lat] = proj4('EPSG:3347', 'EPSG:4326', [bgX, bgY]);
  return [lat, lng];
}

function roundCoord(val: number, decimals: number = 5): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

function parseSupportLevel(value: string): SupportLevel | undefined {
  const v = value.trim();
  if (v === '1' || v.toLowerCase() === 'level_1') return SupportLevel.LEVEL_1;
  if (v === '2' || v.toLowerCase() === 'level_2') return SupportLevel.LEVEL_2;
  if (v === '3' || v.toLowerCase() === 'level_3') return SupportLevel.LEVEL_3;
  if (v === '4' || v.toLowerCase() === 'level_4') return SupportLevel.LEVEL_4;
  return undefined;
}

function parseBoolean(value: string): boolean {
  const v = value.trim().toLowerCase();
  return v === 'true' || v === 'yes' || v === '1' || v === 'y';
}

export const locationsService = {
  async findAll(filters: ListLocationsInput) {
    const { page, limit, search, supportLevel, hasSign, sortBy, sortOrder } = filters;
    const skip = (page - 1) * limit;

    const where: Prisma.LocationWhereInput = {};

    if (search) {
      where.OR = [
        { address: { contains: search, mode: 'insensitive' } },
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (supportLevel) where.supportLevel = supportLevel;
    if (hasSign !== undefined) where.sign = hasSign;

    const orderBy: Prisma.LocationOrderByWithRelationInput = { [sortBy]: sortOrder };

    const [locations, total] = await Promise.all([
      prisma.location.findMany({
        where,
        skip,
        take: limit,
        orderBy,
      }),
      prisma.location.count({ where }),
    ]);

    return {
      locations,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  },

  async findById(id: string) {
    const location = await prisma.location.findUnique({ where: { id } });
    if (!location) {
      throw new AppError(404, 'Location not found', 'LOCATION_NOT_FOUND');
    }
    return location;
  },

  async create(data: CreateLocationInput, userId: string) {
    const createData: Prisma.LocationUncheckedCreateInput = {
      address: data.address,
      firstName: data.firstName,
      lastName: data.lastName,
      email: data.email || undefined,
      phone: data.phone,
      unitNumber: data.unitNumber,
      supportLevel: data.supportLevel,
      sign: data.sign,
      signSize: data.signSize,
      notes: data.notes,
      latitude: data.latitude,
      longitude: data.longitude,
      createdByUserId: userId,
    };

    // Auto-geocode if address provided and no lat/lng
    if (data.address && data.latitude == null && data.longitude == null) {
      const result = await geocodingService.geocode(data.address);
      if (result) {
        createData.latitude = result.latitude;
        createData.longitude = result.longitude;
        createData.geocodeConfidence = result.confidence;
        createData.geocodeProvider = result.provider;
      }
    }

    const location = await prisma.location.create({ data: createData });
    return location;
  },

  async update(id: string, data: UpdateLocationInput, userId: string) {
    const existing = await prisma.location.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Location not found', 'LOCATION_NOT_FOUND');
    }

    const updateData: Prisma.LocationUncheckedUpdateInput = {
      ...data,
      email: data.email === '' ? null : data.email,
      updatedByUserId: userId,
    };

    // Re-geocode if address changed and no explicit lat/lng provided
    if (data.address && data.address !== existing.address && data.latitude === undefined && data.longitude === undefined) {
      const result = await geocodingService.geocode(data.address);
      if (result) {
        updateData.latitude = result.latitude;
        updateData.longitude = result.longitude;
        updateData.geocodeConfidence = result.confidence;
        updateData.geocodeProvider = result.provider;
      }
    }

    const location = await prisma.location.update({
      where: { id },
      data: updateData,
    });

    return location;
  },

  async delete(id: string) {
    const existing = await prisma.location.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Location not found', 'LOCATION_NOT_FOUND');
    }
    await prisma.location.delete({ where: { id } });
  },

  async bulkDelete(ids: string[]) {
    const result = await prisma.location.deleteMany({
      where: { id: { in: ids } },
    });
    return { deleted: result.count };
  },

  async geocodeAddress(address: string) {
    const result = await geocodingService.geocode(address);
    if (!result) {
      throw new AppError(404, 'Could not geocode address', 'GEOCODE_FAILED');
    }
    return result;
  },

  async geocodeMissing() {
    const missing = await prisma.location.findMany({
      where: {
        address: { not: null },
        OR: [
          { latitude: null },
          { longitude: null },
        ],
      },
      select: { id: true, address: true },
    });

    let geocoded = 0;
    let failed = 0;

    for (const loc of missing) {
      if (!loc.address) continue;
      try {
        const result = await geocodingService.geocode(loc.address);
        if (result) {
          await prisma.location.update({
            where: { id: loc.id },
            data: {
              latitude: result.latitude,
              longitude: result.longitude,
              geocodeConfidence: result.confidence,
              geocodeProvider: result.provider,
            },
          });
          geocoded++;
        } else {
          failed++;
        }
      } catch (err) {
        logger.warn(`Failed to geocode location ${loc.id}:`, err);
        failed++;
      }
    }

    return { total: missing.length, geocoded, failed };
  },

  async getStats() {
    const [
      total,
      level1,
      level2,
      level3,
      level4,
      noLevel,
      withSign,
      geocoded,
    ] = await Promise.all([
      prisma.location.count(),
      prisma.location.count({ where: { supportLevel: SupportLevel.LEVEL_1 } }),
      prisma.location.count({ where: { supportLevel: SupportLevel.LEVEL_2 } }),
      prisma.location.count({ where: { supportLevel: SupportLevel.LEVEL_3 } }),
      prisma.location.count({ where: { supportLevel: SupportLevel.LEVEL_4 } }),
      prisma.location.count({ where: { supportLevel: null } }),
      prisma.location.count({ where: { sign: true } }),
      prisma.location.count({ where: { latitude: { not: null }, longitude: { not: null } } }),
    ]);

    return {
      total,
      supportLevels: {
        LEVEL_1: level1,
        LEVEL_2: level2,
        LEVEL_3: level3,
        LEVEL_4: level4,
        NONE: noLevel,
      },
      signs: withSign,
      geocoded,
      ungeocoded: total - geocoded,
    };
  },

  async getAllForMap(bounds?: { minLat: number; maxLat: number; minLng: number; maxLng: number }) {
    const startTime = Date.now();
    const where: Prisma.LocationWhereInput = {
      latitude: { not: null },
      longitude: { not: null },
    };

    if (bounds) {
      where.latitude = { gte: bounds.minLat, lte: bounds.maxLat, not: null };
      where.longitude = { gte: bounds.minLng, lte: bounds.maxLng, not: null };
    }

    const locations = await prisma.location.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 5000, // Safety limit
    });

    const durationSeconds = (Date.now() - startTime) / 1000;
    recordLocationQuery('admin_all', !!bounds, locations.length, durationSeconds);

    return locations;
  },

  async getPublicLocations(bounds?: { minLat: number; maxLat: number; minLng: number; maxLng: number }) {
    const startTime = Date.now();
    const where: Prisma.LocationWhereInput = {
      latitude: { not: null },
      longitude: { not: null },
    };

    if (bounds) {
      where.latitude = { gte: bounds.minLat, lte: bounds.maxLat, not: null };
      where.longitude = { gte: bounds.minLng, lte: bounds.maxLng, not: null };
    }

    const locations = await prisma.location.findMany({
      where,
      select: {
        id: true,
        latitude: true,
        longitude: true,
        supportLevel: true,
        sign: true,
        signSize: true,
        unitNumber: true,
        address: true,
      },
      take: 5000, // Safety limit
    });

    const durationSeconds = (Date.now() - startTime) / 1000;
    recordLocationQuery('public', !!bounds, locations.length, durationSeconds);

    return locations;
  },

  async importFromCsv(buffer: Buffer, userId: string) {
    let records: Record<string, string>[];
    try {
      records = parse(buffer, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
        bom: true,
      }) as Record<string, string>[];
    } catch {
      throw new AppError(400, 'Invalid CSV file format', 'INVALID_CSV');
    }

    if (!records.length) {
      throw new AppError(400, 'CSV file is empty', 'EMPTY_CSV');
    }

    // Detect column mapping from headers
    const headers = Object.keys(records[0]!);
    const columnMap: Record<string, keyof CsvRow> = {};
    for (const header of headers) {
      const normalized = header.toLowerCase().trim();
      const mapped = CSV_HEADER_MAP[normalized];
      if (mapped) {
        columnMap[header] = mapped;
      }
    }

    let success = 0;
    let warnings = 0;
    let failed = 0;
    const errors: string[] = [];

    for (let i = 0; i < records.length; i++) {
      const record = records[i]!;
      try {
        const row: CsvRow = {};
        for (const [header, field] of Object.entries(columnMap)) {
          const value = record[header];
          if (value !== undefined && value !== '') {
            row[field] = value;
          }
        }

        if (!row.address) {
          errors.push(`Row ${i + 2}: Missing address`);
          failed++;
          continue;
        }

        const createData: Prisma.LocationUncheckedCreateInput = {
          address: row.address,
          firstName: row.firstName || undefined,
          lastName: row.lastName || undefined,
          email: row.email || undefined,
          phone: row.phone || undefined,
          unitNumber: row.unitNumber || undefined,
          supportLevel: row.supportLevel ? parseSupportLevel(row.supportLevel) : undefined,
          sign: row.sign ? parseBoolean(row.sign) : false,
          signSize: row.signSize || undefined,
          notes: row.notes || undefined,
          createdByUserId: userId,
        };

        // Use provided lat/lng or geocode
        if (row.latitude && row.longitude) {
          const lat = parseFloat(row.latitude);
          const lng = parseFloat(row.longitude);
          if (!isNaN(lat) && !isNaN(lng)) {
            createData.latitude = lat;
            createData.longitude = lng;
          }
        } else {
          const result = await geocodingService.geocode(row.address);
          if (result) {
            createData.latitude = result.latitude;
            createData.longitude = result.longitude;
            createData.geocodeConfidence = result.confidence;
            createData.geocodeProvider = result.provider;
          } else {
            warnings++;
          }
        }

        await prisma.location.create({ data: createData });
        success++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unknown error';
        errors.push(`Row ${i + 2}: ${msg}`);
        failed++;
      }
    }

    return { total: records.length, success, warnings, failed, errors: errors.slice(0, 50) };
  },

  async reverseGeocode(latitude: number, longitude: number) {
    const result = await geocodingService.reverseGeocode(latitude, longitude);
    if (!result) {
      throw new AppError(404, 'Could not reverse geocode coordinates', 'REVERSE_GEOCODE_FAILED');
    }
    return result;
  },

  async importBulk(
    buffer: Buffer,
    userId: string,
    options: BulkImportInput,
    filters?: ImportFilters,
  ) {
    let records: Record<string, string>[];
    try {
      records = parse(buffer, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
        bom: true,
      }) as Record<string, string>[];
    } catch {
      throw new AppError(400, 'Invalid CSV file format', 'INVALID_CSV');
    }

    if (!records.length) {
      throw new AppError(400, 'CSV file is empty', 'EMPTY_CSV');
    }

    const headers = Object.keys(records[0]!);
    const isNar = options.format === 'nar' || detectNarFormat(headers);

    // Build header mapping for NAR (map original CSV header → internal key)
    const headerMap: Record<string, string> = {};
    if (isNar) {
      for (const header of headers) {
        const lower = header.trim().toLowerCase();
        const alias = NAR_HEADER_MAP[lower];
        if (alias) {
          headerMap[header] = alias;
        }
      }
    }

    // Load existing coordinates for deduplication
    const existingCoords = new Set<string>();
    if (options.deduplicateRadius > 0) {
      const existing = await prisma.location.findMany({
        where: { latitude: { not: null }, longitude: { not: null } },
        select: { latitude: true, longitude: true },
      });
      for (const loc of existing) {
        const key = `${roundCoord(Number(loc.latitude))}:${roundCoord(Number(loc.longitude))}`;
        existingCoords.add(key);
      }
    }

    const inFileCoords = new Set<string>();
    let created = 0;
    let skippedDuplicate = 0;
    let skippedOutOfBounds = 0;
    let skippedInvalid = 0;
    const errors: string[] = [];
    const batch: Prisma.LocationCreateManyInput[] = [];

    for (let i = 0; i < records.length; i++) {
      const record = records[i]!;

      try {
        let address: string | undefined;
        let unitNumber: string | undefined;
        let lat: number | undefined;
        let lng: number | undefined;
        let postalCode: string | undefined;
        let province: string | undefined;
        let federalDistrict: string | undefined;
        let buildingUse: number | undefined;

        if (isNar) {
          // Build address from NAR fields (supports 2025 + legacy format)
          const getValue = (narKey: string): string => {
            for (const [header, mapped] of Object.entries(headerMap)) {
              if (mapped === narKey) return (record[header] ?? '').trim();
            }
            return '';
          };

          // Build civic address: "123A Main ST W"
          const civicNo = getValue('CIVIC_NO');
          const civicSuffix = getValue('CIVIC_NO_SUFFIX');
          const streetName = getValue('STREET_NAME');
          const streetType = getValue('STREET_TYPE');
          const streetDir = getValue('STREET_DIR');

          const streetParts = [
            civicNo + (civicSuffix || ''),
            streetName,
            streetType,
            streetDir,
          ].filter(Boolean);
          address = streetParts.join(' ');

          const city = getValue('CITY') || getValue('CSD_NAME');
          province = getValue('PROV') || undefined;

          // City/province filters (fast string check before coordinate work)
          if (filters?.city && city.toLowerCase() !== filters.city.toLowerCase()) {
            skippedOutOfBounds++;
            continue;
          }
          if (filters?.province && province && province.toLowerCase() !== filters.province.toLowerCase()) {
            skippedOutOfBounds++;
            continue;
          }

          if (city) address += `, ${city}`;
          if (province) address += `, ${province}`;

          unitNumber = getValue('UNIT_NBR') || undefined;
          postalCode = getValue('POSTAL_CODE') || undefined;
          federalDistrict = getValue('FED_DISTRICT') || undefined;

          const buUse = getValue('BU_USE');
          if (buUse) {
            const parsed = parseInt(buUse, 10);
            if (!isNaN(parsed)) buildingUse = parsed;
          }

          // Residential filter: skip non-residential (BU_USE 3) if filtering
          if (options.residentialOnly && buildingUse === 3) {
            skippedOutOfBounds++;
            continue;
          }

          // Coordinates: prefer BG_LATITUDE/BG_LONGITUDE, fallback to BG_X/BG_Y (Lambert→WGS84), then LAT/LNG
          const bgLatStr = getValue('LAT');
          const bgLngStr = getValue('LNG');
          if (bgLatStr && bgLngStr) {
            lat = parseFloat(bgLatStr);
            lng = parseFloat(bgLngStr);
            if (isNaN(lat) || isNaN(lng)) { lat = undefined; lng = undefined; }
          }

          if (lat === undefined || lng === undefined) {
            const bgXStr = getValue('BG_X');
            const bgYStr = getValue('BG_Y');
            if (bgXStr && bgYStr) {
              const bgX = parseFloat(bgXStr);
              const bgY = parseFloat(bgYStr);
              if (!isNaN(bgX) && !isNaN(bgY)) {
                [lat, lng] = lambertToLatLng(bgX, bgY);
              }
            }
          }
        } else {
          // Standard CSV - use existing header mapping
          const row: CsvRow = {};
          for (const [header, field] of Object.entries(CSV_HEADER_MAP)) {
            for (const h of headers) {
              if (h.toLowerCase().trim() === header) {
                const value = record[h];
                if (value !== undefined && value !== '') {
                  row[field] = value;
                }
              }
            }
          }
          address = row.address;
          unitNumber = row.unitNumber;
          if (row.latitude && row.longitude) {
            lat = parseFloat(row.latitude);
            lng = parseFloat(row.longitude);
            if (isNaN(lat) || isNaN(lng)) { lat = undefined; lng = undefined; }
          }
        }

        if (!address) {
          skippedInvalid++;
          if (i < 20) errors.push(`Row ${i + 2}: Missing address`);
          continue;
        }

        // Geocode if needed and not skipping
        if (lat === undefined && lng === undefined && !options.skipGeocoding) {
          const result = await geocodingService.geocode(address);
          if (result) {
            lat = result.latitude;
            lng = result.longitude;
          }
        }

        // Skip if no coordinates
        if (lat === undefined || lng === undefined) {
          skippedInvalid++;
          if (i < 20) errors.push(`Row ${i + 2}: No coordinates`);
          continue;
        }

        // Cut boundary filter
        if (filters?.cutPolygon && filters.cutPolygon.length > 0) {
          const inside = filters.cutPolygon.some((ring) => isPointInPolygon(lat!, lng!, ring));
          if (!inside) {
            skippedOutOfBounds++;
            continue;
          }
        }

        // Bounding box filter (map area)
        if (filters?.bounds) {
          const { north, south, east, west } = filters.bounds;
          if (lat! < south || lat! > north || lng! < west || lng! > east) {
            skippedOutOfBounds++;
            continue;
          }
        }

        // Deduplication
        if (options.deduplicateRadius > 0) {
          const coordKey = `${roundCoord(lat)}:${roundCoord(lng)}`;
          if (existingCoords.has(coordKey) || inFileCoords.has(coordKey)) {
            skippedDuplicate++;
            continue;
          }
          inFileCoords.add(coordKey);
        }

        batch.push({
          address,
          unitNumber,
          latitude: lat,
          longitude: lng,
          postalCode,
          province,
          federalDistrict,
          buildingUse,
          createdByUserId: userId,
        });

        // Flush batch
        if (batch.length >= options.batchSize) {
          const result = await prisma.location.createMany({ data: [...batch], skipDuplicates: true });
          created += result.count;
          batch.length = 0;
        }
      } catch (err) {
        skippedInvalid++;
        if (errors.length < 50) {
          const msg = err instanceof Error ? err.message : 'Unknown error';
          errors.push(`Row ${i + 2}: ${msg}`);
        }
      }
    }

    // Flush remaining
    if (batch.length > 0) {
      const result = await prisma.location.createMany({ data: batch, skipDuplicates: true });
      created += result.count;
    }

    return {
      total: records.length,
      created,
      skippedDuplicate,
      skippedOutOfBounds,
      skippedInvalid,
      errors: errors.slice(0, 50),
    };
  },

  async exportToCsv(filters?: { supportLevel?: SupportLevel; hasSign?: boolean }) {
    const where: Prisma.LocationWhereInput = {};
    if (filters?.supportLevel) where.supportLevel = filters.supportLevel;
    if (filters?.hasSign !== undefined) where.sign = filters.hasSign;

    const locations = await prisma.location.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });

    const rows = locations.map((loc) => ({
      address: loc.address || '',
      firstName: loc.firstName || '',
      lastName: loc.lastName || '',
      email: loc.email || '',
      phone: loc.phone || '',
      unitNumber: loc.unitNumber || '',
      supportLevel: loc.supportLevel || '',
      sign: loc.sign ? 'Yes' : 'No',
      signSize: loc.signSize || '',
      notes: loc.notes || '',
      latitude: loc.latitude?.toString() || '',
      longitude: loc.longitude?.toString() || '',
      geocodeConfidence: loc.geocodeConfidence?.toString() || '',
      geocodeProvider: loc.geocodeProvider || '',
      createdAt: loc.createdAt.toISOString(),
    }));

    return stringify(rows, { header: true });
  },
};
