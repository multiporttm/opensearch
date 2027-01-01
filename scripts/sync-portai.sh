#!/bin/sh
# Refresh the PortAI knowledge and tools. Usage: npm run sync -- ../portai
set -eu
src="${1:?path to a PortAI checkout}"
cp "$src"/lib/*.mjs "$(dirname "$0")/../lib/portai/"
echo "PortAI library updated. Run npm test, then deploy."
