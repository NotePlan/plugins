#!/bin/sh
# Build np.Shared React bundles and install the plugin.
# Safe to run from anywhere; switches to the repo root.
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT" || exit 1
npc build:react np.Shared -nc
