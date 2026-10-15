-- Additive only: creates the ProjectComponent table and its index. Touches no existing table.
-- Generated with `prisma migrate diff` from main's schema to this branch's schema.
BEGIN;

CREATE TABLE IF NOT EXISTS "ProjectComponent" (
    "id" TEXT NOT NULL,
    "projectNumber" TEXT NOT NULL,
    "manufacturer" TEXT NOT NULL,
    "partNumber" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "tag" TEXT,
    "section" TEXT,
    "rowNumber" INTEGER NOT NULL,
    "sourceFile" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectComponent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ProjectComponent_projectNumber_idx" ON "ProjectComponent"("projectNumber");

COMMIT;
