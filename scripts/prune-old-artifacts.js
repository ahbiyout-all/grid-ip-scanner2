/**
 * Grid IP Scanner2 - GitHub Actions Artifact Storage Retention Helper
 * Deletes old (or all post-release) GitHub Actions workflow artifacts so
 * artifact storage quota (500 MB / 90-day default retention) is never exhausted.
 */

const { execFileSync } = require('child_process');

function parseNonNegativeInt(val, fallback) {
  const n = Number.parseInt(String(val ?? ''), 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function getArtifactTimestamp(artifact) {
  const ts = Date.parse(artifact?.updated_at || artifact?.created_at || '');
  return Number.isFinite(ts) ? ts : 0;
}

function selectArtifactsToDelete(artifacts, options = {}) {
  const mode = options.mode === 'purge-all' ? 'purge-all' : 'keep-current';
  const excludeRunId = options.excludeRunId ? String(options.excludeRunId).trim() : '';
  const keepRecentCount = parseNonNegativeInt(options.keepCount, 0);

  const valid = (Array.isArray(artifacts) ? artifacts : [])
    .filter((a) => a && a.id)
    .slice()
    .sort((a, b) => {
      const diff = getArtifactTimestamp(b) - getArtifactTimestamp(a);
      if (diff !== 0) return diff;
      return (Number(b.id) || 0) - (Number(a.id) || 0);
    });

  const keepIds = new Set();
  if (mode === 'keep-current' && excludeRunId) {
    for (const art of valid) {
      const runId = art.workflow_run?.id ? String(art.workflow_run.id) : '';
      if (runId === excludeRunId) {
        keepIds.add(art.id);
      }
    }
  }

  let keptExtra = 0;
  for (const art of valid) {
    if (keepIds.has(art.id)) continue;
    if (keptExtra < keepRecentCount) {
      keepIds.add(art.id);
      keptExtra++;
    }
  }

  const kept = [];
  const pruned = [];
  for (const art of valid) {
    if (keepIds.has(art.id)) {
      kept.push(art);
    } else {
      pruned.push(art);
    }
  }
  return { kept, pruned };
}

function fetchAllArtifacts(repo) {
  const raw = execFileSync(
    'gh',
    ['api', '--paginate', '--slurp', `repos/${repo}/actions/artifacts?per_page=100`],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }
  );
  const parsed = JSON.parse(raw || '[]');
  const pages = Array.isArray(parsed) ? parsed : [parsed];
  return pages.flatMap((page) => (Array.isArray(page?.artifacts) ? page.artifacts : []));
}

function deleteArtifact(repo, artifactId) {
  execFileSync(
    'gh',
    ['api', '-X', 'DELETE', `repos/${repo}/actions/artifacts/${artifactId}`],
    { stdio: 'pipe', encoding: 'utf8' }
  );
}

function formatMB(bytes) {
  return (Number(bytes || 0) / (1024 * 1024)).toFixed(2);
}

function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run') || process.env.DRY_RUN === '1';
  const repo = (process.env.GITHUB_REPOSITORY || '').trim();
  const mode = (process.env.MODE || '').trim().toLowerCase() === 'purge-all' ? 'purge-all' : 'keep-current';
  const excludeRunId = (process.env.EXCLUDE_RUN_ID || process.env.GITHUB_RUN_ID || '').trim();
  const keepCount = parseNonNegativeInt(process.env.KEEP_ARTIFACTS, 0);

  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
    console.error(`❌ Invalid or missing GITHUB_REPOSITORY: "${repo}"`);
    process.exit(1);
  }

  console.log(`🧹 Checking GitHub Actions artifact storage for ${repo} (mode=${mode}, keepCount=${keepCount})...`);

  let artifacts;
  try {
    artifacts = fetchAllArtifacts(repo);
  } catch (err) {
    console.warn(`⚠️ Notice: Unable to query Actions artifacts (${err.message}). Continuing workflow.`);
    return;
  }

  const totalBytes = artifacts.reduce((sum, a) => sum + Number(a.size_in_bytes || 0), 0);
  console.log(`   - Found ${artifacts.length} artifact(s) totaling ${formatMB(totalBytes)} MB.`);

  const { kept, pruned } = selectArtifactsToDelete(artifacts, { mode, excludeRunId, keepCount });
  if (pruned.length === 0) {
    console.log(`✅ No stale artifacts to prune (kept ${kept.length}).`);
    return;
  }

  let deletedCount = 0;
  let reclaimedBytes = 0;
  let failedCount = 0;

  for (const art of pruned) {
    const sizeBytes = Number(art.size_in_bytes || 0);
    if (dryRun) {
      console.log(`   [DRY-RUN] Would delete artifact "${art.name}" (id=${art.id}, ${formatMB(sizeBytes)} MB)`);
      deletedCount++;
      reclaimedBytes += sizeBytes;
      continue;
    }
    try {
      deleteArtifact(repo, art.id);
      console.log(`   🗑️ Deleted artifact: ${art.name} (id=${art.id}, ${formatMB(sizeBytes)} MB)`);
      deletedCount++;
      reclaimedBytes += sizeBytes;
    } catch (err) {
      failedCount++;
      console.warn(`   ⚠️ Could not delete artifact "${art.name}" (id=${art.id}): ${err.message}`);
    }
  }

  console.log(
    `🎉 Artifact cleanup complete: deleted ${deletedCount}/${pruned.length} artifact(s) (~${formatMB(reclaimedBytes)} MB reclaimed, ${failedCount} failure(s), ${kept.length} kept).`
  );
}

if (require.main === module) {
  main();
}

module.exports = {
  selectArtifactsToDelete,
  parseNonNegativeInt,
};
