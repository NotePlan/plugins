#!/bin/sh
# Build Dashboard React bundles, install the plugin, then open Demo Dashboard.
# Safe to run from anywhere; switches to the repo root.
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT" || exit 1
npc build:react jgclark.Dashboard -nc --open "Show Demo Dashboard"
