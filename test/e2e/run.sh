#!/usr/bin/env bash
# End-to-end test: install the packed npm tarball into a real n8n (as a community package),
# import a credential and a workflow (LLM Chain + AI Agent with a Calculator tool), run it with
# `n8n execute`, and check the outputs.
#
#   NVIDIA_API_KEY=nvapi-... npm run test:e2e
#   Optional: N8N_IMAGE=docker.n8n.io/n8nio/n8n:<version>  NVIDIA_TEST_MODEL=<vendor/model>
set -euo pipefail

: "${NVIDIA_API_KEY:?Set NVIDIA_API_KEY to run the end-to-end test}"
IMAGE="${N8N_IMAGE:-docker.n8n.io/n8nio/n8n:2.50.9}"
MODEL="${NVIDIA_TEST_MODEL:-mistralai/mistral-large-4-1t-a52b}"
CONTAINER="n8n-nvidia-nim-e2e-$$"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="$ROOT/test/e2e/.work"

cleanup() {
	docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
	rm -rf "$WORK"
}
trap cleanup EXIT

rm -rf "$WORK" && mkdir -p "$WORK"
(cd "$ROOT" && npm run build >/dev/null && npm pack --silent --pack-destination "$WORK" >/dev/null)
TARBALL="$(basename "$(ls "$WORK"/*.tgz)")"
sed "s#__MODEL__#$MODEL#g" "$ROOT/test/e2e/workflow.json" >"$WORK/workflow.json"
# The credential file holds the key, so it lives only in the temporary work dir.
node -e '
const fs = require("fs");
fs.writeFileSync(process.argv[1], JSON.stringify([{
  id: "nimE2eCredential", name: "NVIDIA NIM e2e", type: "nvidiaNimApi",
  data: { apiKey: process.env.NVIDIA_API_KEY, url: "https://integrate.api.nvidia.com/v1" },
}]));' "$WORK/credentials.json"

echo "Starting $IMAGE"
docker run -d --name "$CONTAINER" -v "$WORK:/e2e" \
	-e N8N_ENCRYPTION_KEY=e2e-only-encryption-key -e N8N_DIAGNOSTICS_ENABLED=false \
	--entrypoint sh "$IMAGE" -c 'sleep infinity' >/dev/null

run() { docker exec "$CONTAINER" sh -c "$1"; }

echo "Installing $TARBALL as a community package"
run "mkdir -p ~/.n8n/nodes && cd ~/.n8n/nodes && npm init -y >/dev/null && \
	npm install /e2e/$TARBALL --omit=peer --ignore-scripts --no-audit --no-fund --loglevel=error >/dev/null"

run "n8n import:credentials --input=/e2e/credentials.json >/dev/null 2>&1"
run "n8n import:workflow --input=/e2e/workflow.json >/dev/null 2>&1"

echo "Executing the workflow (model: $MODEL)"
# --rawOutput prints the execution JSON on stdout; n8n's startup warnings go to stderr.
run "n8n execute --id=nimE2eWorkflow01 --rawOutput" >"$WORK/output.txt" 2>"$WORK/stderr.txt" || {
	cat "$WORK/output.txt" "$WORK/stderr.txt"
	exit 1
}

node - "$WORK/output.txt" <<'EOF'
const fs = require('fs');
const raw = fs.readFileSync(process.argv[2], 'utf8');
const start = raw.indexOf('{');
if (start < 0) { console.error(raw); process.exit(1); }
const out = JSON.parse(raw.slice(start));
const runData = out.data?.resultData?.runData ?? out.resultData?.runData ?? out.runData;
if (!runData) { console.error(raw.slice(0, 2000)); process.exit(1); }
const first = (name) => runData[name]?.[0]?.data?.main?.[0]?.[0]?.json;
const fail = (msg) => { console.error('FAIL:', msg); process.exit(1); };
const err = out.data?.resultData?.error;
if (err) fail(`workflow error: ${err.message}`);

const chain = first('LLM Chain');
console.log('LLM Chain output:', JSON.stringify(chain));
if (!/pong/i.test(chain?.text ?? '')) fail('LLM Chain did not answer "pong"');

const agent = first('AI Agent');
console.log('AI Agent output:', JSON.stringify(agent?.output));
if (!String(agent?.output ?? '').replace(/[,\s]/g, '').includes('7006652')) fail('AI Agent did not return 7006652');
const steps = agent?.intermediateSteps ?? [];
const usedCalculator = steps.some((s) => /calculator/i.test(s?.action?.tool ?? ''));
console.log('Tools used:', steps.map((s) => s?.action?.tool));
if (!usedCalculator) fail('AI Agent did not call the Calculator tool');

const modelRuns = ['NIM Model (chain)', 'NIM Model (agent)'].map((n) => runData[n]?.length ?? 0);
console.log('NVIDIA NIM model calls (chain, agent):', modelRuns);
if (modelRuns.some((n) => n < 1)) fail('a NIM model node did not run');
console.log('PASS: end-to-end test in', process.env.N8N_IMAGE || 'n8n 2.50.9');
EOF
