-- AlterEnum: Add GOOGLE to GeocodeProvider enum
-- This enables Google Maps API integration for Phase 2 geocoding improvements

ALTER TYPE "GeocodeProvider" ADD VALUE IF NOT EXISTS 'GOOGLE' BEFORE 'MAPBOX';
