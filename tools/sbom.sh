#!/bin/sh
# Software Bill of Materials (CycloneDX JSON): every package in the lockfile and in the two images.
#   sh tools/sbom.sh            → sbom/source.cdx.json, sbom/api-image.cdx.json, sbom/web-image.cdx.json
# Needs Docker (uses the Trivy image). Build the images first: docker compose -f docker-compose.prod.yml build
set -eu
export MSYS_NO_PATHCONV=1 # Git Bash on Windows must not rewrite the container paths below
HERE=$(pwd -W 2>/dev/null || pwd)
mkdir -p sbom
T="aquasec/trivy:0.58.1"
docker run --rm -v "$HERE:/src" -w /src "$T" fs --format cyclonedx --output sbom/source.cdx.json --scanners license --skip-dirs node_modules,apps/api/data /src >/dev/null
for i in api web; do
  docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v "$HERE/sbom:/out" "$T" image --format cyclonedx --output /out/$i-image.cdx.json "imat-$i:latest" >/dev/null
done
ls -la sbom
