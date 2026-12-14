#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$(pwd)/.node/bin:$PATH"

if ! command -v node >/dev/null 2>&1; then
  echo "The local Node runtime is missing from .node/bin."
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "Installing dependencies…"
  npm install
fi

npm run app
