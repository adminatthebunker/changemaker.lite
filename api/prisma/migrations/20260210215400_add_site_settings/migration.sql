-- CreateTable
CREATE TABLE "site_settings" (
    "id" TEXT NOT NULL,
    "organizationName" TEXT NOT NULL DEFAULT 'Changemaker Lite',
    "organizationShortName" TEXT NOT NULL DEFAULT 'CML',
    "organizationLogoUrl" TEXT,
    "organizationFaviconUrl" TEXT,
    "adminColorPrimary" TEXT NOT NULL DEFAULT '#9d4edd',
    "adminColorBgBase" TEXT NOT NULL DEFAULT '#1a1025',
    "publicColorPrimary" TEXT NOT NULL DEFAULT '#3498db',
    "publicColorBgBase" TEXT NOT NULL DEFAULT '#0d1b2a',
    "publicColorBgContainer" TEXT NOT NULL DEFAULT '#1b2838',
    "publicHeaderGradient" TEXT NOT NULL DEFAULT 'linear-gradient(135deg, #005a9c 0%, #007acc 100%)',
    "footerText" TEXT NOT NULL DEFAULT 'Powered by Changemaker Lite',
    "loginSubtitle" TEXT NOT NULL DEFAULT 'Admin',
    "emailFromName" TEXT NOT NULL DEFAULT 'Changemaker Lite',
    "enableInfluence" BOOLEAN NOT NULL DEFAULT true,
    "enableMap" BOOLEAN NOT NULL DEFAULT true,
    "enableNewsletter" BOOLEAN NOT NULL DEFAULT true,
    "enableLandingPages" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "site_settings_pkey" PRIMARY KEY ("id")
);
