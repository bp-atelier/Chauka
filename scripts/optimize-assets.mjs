#!/usr/bin/env node
/**
 * Chauka GLB Asset Budget Validator & Optimization Guide
 * Checks optional external environment `.glb` packs against the 6.5 MB per-location budget
 * and prints the recommended `@gltf-transform/cli` optimization pipeline.
 */

import fs from 'node:fs';
import path from 'node:path';

const MAX_BYTES_PER_LOCATION = 6.5 * 1024 * 1024;
const MODELS_DIR = path.resolve(process.cwd(), 'public', 'assets', 'models');
const LOCATIONS = ['park', 'cafe', 'living_room', 'conference_hall', 'stadium'];

function formatMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function main() {
  console.log('Chauka 3D Asset Budget Validator (limit: 6.50 MB per location)\n');

  if (!fs.existsSync(MODELS_DIR)) {
    console.log(`Directory not found: ${MODELS_DIR}`);
    console.log('Using procedural Babylon.js PBR environments by default.');
  } else {
    let failed = false;
    for (const loc of LOCATIONS) {
      const glbPath = path.join(MODELS_DIR, `${loc}.glb`);
      if (!fs.existsSync(glbPath)) {
        console.log(`  [procedural] ${loc.padEnd(16)} (no external .glb override)`);
        continue;
      }
      const stat = fs.statSync(glbPath);
      const ok = stat.size <= MAX_BYTES_PER_LOCATION;
      if (!ok) failed = true;
      console.log(`  [${ok ? 'OK' : 'OVER BUDGET'}] ${loc.padEnd(14)} ${formatMB(stat.size)}`);
    }

    if (failed) {
      console.error('\nOne or more GLB packs exceed the 6.50 MB per-location budget.');
      process.exitCode = 1;
    }
  }

  console.log('\nRecommended @gltf-transform/cli optimization pipeline:');
  console.log('  1. npx @gltf-transform/cli dedup input.glb step1.glb');
  console.log('  2. npx @gltf-transform/cli prune step1.glb step2.glb');
  console.log('  3. npx @gltf-transform/cli etc1s step2.glb step3.glb --quality 128');
  console.log('  4. npx @gltf-transform/cli draco step3.glb public/assets/models/<location>.glb');
}

main();
