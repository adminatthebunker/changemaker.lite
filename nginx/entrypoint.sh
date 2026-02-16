#!/bin/sh
set -e

# Default domain if not set
export DOMAIN=${DOMAIN:-cmlite.org}

echo "Configuring nginx for domain: $DOMAIN"

# Template nginx configuration files with environment variables
envsubst '${DOMAIN}' < /etc/nginx/conf.d/default.conf.template > /etc/nginx/conf.d/default.conf
envsubst '${DOMAIN}' < /etc/nginx/conf.d/api.conf.template > /etc/nginx/conf.d/api.conf
envsubst '${DOMAIN}' < /etc/nginx/conf.d/services.conf.template > /etc/nginx/conf.d/services.conf

echo "Nginx configuration templated successfully"

# Test configuration
nginx -t

# Execute the original nginx entrypoint
exec /docker-entrypoint.sh "$@"
