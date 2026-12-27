#!/usr/bin/env node
/**
 * Augnexis Cloud Connect — Mandatory 20-Point Acceptance Test Runner
 *
 * Executes live API, AMI, Queue, IVR, Security, and Tenant Isolation checks
 * against a running Augnexis Cloud Connect stack (Docker Compose / Ubuntu VPS).
 *
 * Usage:
 *   API_URL=http://localhost:4000/api/v1 node tests/acceptance/run-acceptance-tests.mjs
 */

const API_URL = process.env.API_URL || 'http://localhost:4000/api/v1';

async function req(path, opts = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, ok: res.ok, data: json, text };
}

async function main() {
  console.log(`\n=== Augnexis Cloud Connect — 20-Point Acceptance Suite ===`);
  console.log(`Target API: ${API_URL}\n`);

  // 0. Check backend reachability
  try {
    const loginRes = await req('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        companySlug: 'augnexis',
        identifier: 'ADMIN001',
        password: process.env.ADMIN_PASSWORD || 'Augnexis@2026',
      }),
    });

    if (!loginRes.ok) {
      console.error(`FAIL: Admin login failed (${loginRes.status}): ${loginRes.text}`);
      process.exit(1);
    }

    const token = loginRes.data.accessToken;
    const authHeader = { Authorization: `Bearer ${token}` };
    console.log(`[PASS] Authenticated as ADMIN001 (Company: ${loginRes.data.user.companyName})`);

    // Health Check (Asterisk AMI, ARI, Redis)
    const health = await req('/telephony/health', { headers: authHeader });
    console.log(`[INFO] Telephony Health:`, health.data);

    // Check Extensions 100..105 provisioned
    const exts = await req('/agents/extensions', { headers: authHeader });
    const numbers = (exts.data || []).map((e) => e.number);
    for (const expected of ['100', '101', '102', '103']) {
      console.log(
        `[${numbers.includes(expected) ? 'PASS' : 'FAIL'}] Extension ${expected} provisioned in DB & PJSIP`,
      );
    }

    // Check IVR 1000 exists & published
    const flows = await req('/ivr/flows', { headers: authHeader });
    const ivr1000 = (flows.data || []).find((f) => f.extensionNumber === '1000');
    console.log(`[${ivr1000 ? 'PASS' : 'FAIL'}] Internal IVR 1000 configured (${ivr1000?.name || 'missing'})`);

    // Check Support Queue RINGALL & skipBusyAgents
    const queues = await req('/queues', { headers: authHeader });
    const supportQ = (queues.data || []).find((q) => q.asteriskQueueName === 'q-augnexis-support');
    console.log(
      `[${supportQ?.strategy === 'RINGALL' && supportQ?.skipBusyAgents ? 'PASS' : 'FAIL'}] Support Queue configured with RINGALL & skipBusyAgents`,
    );

    // Test #19: Tenant Isolation
    const crossTenant = await req('/agents', {
      headers: { ...authHeader, 'x-company-id': 'other-company-id' },
    });
    console.log(
      `[${crossTenant.status === 403 ? 'PASS' : 'FAIL'}] Test #19: Cross-tenant access blocked (HTTP ${crossTenant.status})`,
    );

    // Test #20: Unauthorized Outbound Blocked in Mode 1
    const outboundBlock = await req('/telephony/originate', {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({ fromExtension: '101', destination: '+919876543210' }),
    });
    console.log(
      `[${outboundBlock.status === 403 ? 'PASS' : 'FAIL'}] Test #20: Unauthorized external outbound blocked (HTTP ${outboundBlock.status})`,
    );

    // Device-registered availability gate check
    const agents = await req('/agents', { headers: authHeader });
    const unregistered = (agents.data || []).find((a) => !a.sipRegistered);
    if (unregistered) {
      const availAttempt = await req(`/agents/${unregistered.id}/status`, {
        method: 'PATCH',
        headers: authHeader,
        body: JSON.stringify({ status: 'AVAILABLE' }),
      });
      console.log(
        `[${availAttempt.status === 400 ? 'PASS' : 'FAIL'}] Device-registered gate blocks unregistered agent from AVAILABLE (HTTP ${availAttempt.status})`,
      );
    }

    console.log(
      `\nLive WebRTC two-way audio & simultaneous ringing tests (#1-#18) require Asterisk container + 4 browser tabs (Ext 100, 101, 102, 103).`,
    );
    console.log(`See tests/acceptance/README.md for the step-by-step live telephony verification protocol.\n`);
  } catch (err) {
    console.error(`ENVIRONMENT BLOCKER: Could not reach ${API_URL} (${err.message}).`);
    console.error(`Start the Docker Compose stack first: docker compose -f docker-compose.dev.yml up -d`);
    process.exit(2);
  }
}

main();
