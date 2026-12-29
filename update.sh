#!/bin/bash

# Exit immediately if a command exits with a non-zero status.
set -e

if [[ $# -gt 1 || ( $# -eq 1 && $1 != --no-start ) ]]; then
  echo "Usage: $0 [--no-start]" >&2
  exit 1
fi

echo "Updating to the latest version..."

# Stash any local changes
echo "Stashing local changes, if any..."
git stash

# Pull latest changes from git repository
echo "Pulling latest code..."
git pull

# Stop running containers
echo "Stopping current services..."
docker compose down

# Check if .env file exists
if [ ! -f .env ]; then
  echo "Error: .env file not found. Please run setup.sh first."
  echo "Usage: ./setup.sh <domain_name>"
  exit 1
fi

# Pull latest Docker images
echo "Pulling latest Docker images..."
docker compose pull

# Use the same command for automatic and manual starts.
source .env
start=(docker compose)
if [ "$USE_WEBSERVER" != "false" ]; then
  start+=(--profile with-webserver)
fi
start+=(up -d --force-recreate)

if [[ $1 == --no-start ]]; then
  echo "Update downloaded. Services remain stopped."
  echo "When ready, run ${start[*]}"
  exit 0
fi

echo "Rebuilding and starting updated services..."
"${start[@]}"

echo "Update complete. Services are running with the latest version."
echo "You can monitor logs with: docker compose logs -f" 
