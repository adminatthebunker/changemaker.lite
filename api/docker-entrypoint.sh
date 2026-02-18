#!/bin/sh
set -e

echo "Running Prisma schema sync..."
npx prisma db push --skip-generate 2>&1
echo "Schema sync complete."

echo "Running database seed..."
npx prisma db seed 2>&1
echo "Seed complete."

echo "Starting server..."
exec "$@"
