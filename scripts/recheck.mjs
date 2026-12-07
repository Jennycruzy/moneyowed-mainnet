// Rechecks every MONEY OWED mainnet transaction from public sources only: no key, no account.
// Each proof file is recomputed by the MONEY OWED engine (installed from GitHub) from an empty data folder and matched
// to its Solana mainnet stamp; each payment is read from Solana or Base; Steady's signed verdict is checked by Steady.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ev = (f) => path.join(root, 'evidence', f);
const run = JSON.parse(fs.readFileSync(ev('run.json'), 'utf8'));
const steady = JSON.parse(fs.readFileSync(ev('P18Q0z2a.steady.json'), 'utf8'));
const SOL_RPCS = ['https://api.mainnet-beta.solana.com', 'https://solana-rpc.publicnode.com'];
const BASE_RPCS = ['https://mainnet.base.org', 'https://base-rpc.publicnode.com'];
const STEADY_API = 'https://steady-api-production-df2c081e.up.railway.app';
const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'moneyowed-recheck-'));
const bin = path.join(root, 'node_modules', 'moneyowed', 'bin', 'moneyowed.js');
if (!fs.existsSync(bin)) { console.error('Run `npm install` first: it installs the MONEY OWED engine from GitHub.'); process.exit(1); }

async function rpcAny(urls, method, params) {
  let last;
  for (const u of urls) {
    try {
      const j = await (await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(20000) })).json();
      if (j.result) return j.result;
      last = new Error(`${u}: ${j.error?.message || 'no result'}`);
    } catch (e) { last = e; }
  }
  throw last;
}

// the engine recomputes the proof (no saved data, so only the file decides) and reads the stamp from Solana mainnet
function verifyProof(file, stampTx) {
  let out = '';
  for (const rpc of SOL_RPCS) {
    const r = spawnSync(process.execPath, [bin, 'verify', ev(file), '--stamp', stampTx, '--rpc', rpc], { encoding: 'utf8', env: { ...process.env, MONEYOWED_DATA: empty }, timeout: 120000 });
    out = `${r.stdout}${r.stderr}`;
    if (r.status === 0 && out.includes('STAMPED')) break;
  }
  if (!out.includes('VERIFIED: same verdict') || !out.includes('STAMPED')) throw new Error(`proof ${file} did not verify against stamp ${stampTx}:\n${out.slice(-400)}`);
  return (out.match(/written to Solana at (\S+?)\.?$/m) || [])[1];
}

const results = [];
async function step(name, fn) {
  try { const detail = await fn(); results.push(true); console.log(`ok   ${name}\n     ${detail}`); }
  catch (e) { results.push(false); console.log(`FAIL ${name}\n     ${e.message}`); }
}
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };

for (const r of run.runs) {
  const label = r.kind === 'sale' ? `x402 sale on ${r.chain} mainnet, check ${r.check_id}` : `USDC bill read from Base mainnet, check ${r.check_id}`;
  await step(label, async () => {
    const at = verifyProof(r.proof, r.stamp_tx);
    if (r.kind === 'usdc_bill') {
      const rc = await rpcAny(BASE_RPCS, 'eth_getTransactionReceipt', [r.bill_tx]);
      expect(rc.status === '0x1', 'bill transaction failed');
      const usdc = rc.logs.filter((l) => l.address.toLowerCase() === run.usdc.base.toLowerCase()).reduce((t, l) => t + Number(BigInt(l.data)) / 1e6, 0);
      expect(Math.abs(usdc - r.bill_usdc) < 1e-6, `bill moved ${usdc} USDC, record says ${r.bill_usdc}`);
      return `bill ${r.bill_usdc} USDC read from Base; credit ${r.credit_usdc} USDC; proof VERIFIED and STAMPED at ${at}`;
    }
    if (r.chain === 'solana') {
      const tx = await rpcAny(SOL_RPCS, 'getTransaction', [r.payment_tx, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 1, commitment: 'finalized' }]);
      expect(!tx.meta.err, 'Solana payment failed');
      const bal = (list, owner) => Number(list.find((b) => b.owner === owner && b.mint === run.usdc.solana)?.uiTokenAmount.uiAmountString || 0);
      const got = bal(tx.meta.postTokenBalances, r.seller) - bal(tx.meta.preTokenBalances, r.seller);
      expect(Math.abs(got - r.amount_usd) < 1e-6, `seller received ${got} USDC`);
    } else {
      const rc = await rpcAny(BASE_RPCS, 'eth_getTransactionReceipt', [r.payment_tx]);
      expect(rc.status === '0x1', 'Base payment failed');
      const topic = (a) => `0x${'0'.repeat(24)}${a.slice(2).toLowerCase()}`;
      const log = rc.logs.find((l) => l.address.toLowerCase() === run.usdc.base.toLowerCase() && l.topics[1] === topic(r.buyer) && l.topics[2] === topic(r.seller));
      expect(log && Number(BigInt(log.data)) / 1e6 === r.amount_usd, 'no USDC transfer from buyer to seller');
    }
    return `${r.amount_usd} USDC from ${r.buyer.slice(0, 8)}… to ${r.seller.slice(0, 8)}…, read from the chain; proof VERIFIED and STAMPED at ${at}`;
  });
}

await step(`proof stamp checked by Steady before it was sent, check ${steady.check_id}`, async () => {
  const at = verifyProof(`${steady.check_id}.proof.json`, steady.stamp.signature);
  const v = await (await fetch(`${STEADY_API}/verify`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ memo: steady.steady.memo }), signal: AbortSignal.timeout(30000) })).json();
  expect(v.valid && v.fromSteady, `Steady's /verify said ${JSON.stringify(v)}`);
  const body = steady.steady.memo.body;
  // the verdict is about this exact stamp: Steady's own trial run logged our memo with this proof's fingerprint
  expect(body.result.cluster === 'mainnet', 'verdict was not on mainnet');
  expect(body.result.simulation.logsTail.some((l) => l.includes(`sha256:${steady.stamp.proof_sha256} check:${steady.check_id}`)), 'Steady\'s trial run does not carry this proof');
  return `Steady verdict "${body.result.verdict}" on mainnet, signature valid (signer ${v.steadySigner}); proof VERIFIED and STAMPED at ${at}`;
});

fs.rmSync(empty, { recursive: true, force: true });
const bad = results.filter((x) => !x).length;
console.log(`\n${results.length - bad} of ${results.length} rechecked${bad ? `; ${bad} failed` : ''}`);
process.exit(bad ? 1 : 0);
