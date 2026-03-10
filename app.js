/**
 * ChainGuard — Web3 Wallet Risk Analyzer
 * script.js
 * Author: David Akpan
 *
 * Real API endpoints called:
 *   Ethereum  → api.etherscan.io/api
 *   BNB Chain → api.bscscan.com/api
 *   Polygon   → api.polygonscan.com/api
 *
 * No third-party libraries. Pure Vanilla JS.
 */

"use strict";

/* ============================================================
   DOM REFERENCES
   ============================================================ */
const D = {
  networkSelect:      document.getElementById("networkSelect"),
  walletInput:        document.getElementById("walletInput"),
  pasteBtn:           document.getElementById("pasteBtn"),
  analyzeBtn:         document.getElementById("analyzeBtn"),
  btnInnerDefault:    document.getElementById("btnInnerDefault"),
  btnInnerLoading:    document.getElementById("btnInnerLoading"),
  errorStrip:         document.getElementById("errorStrip"),
  errorText:          document.getElementById("errorText"),
  errorDismiss:       document.getElementById("errorDismiss"),
  resultsSection:     document.getElementById("resultsSection"),
  walletAddressText:  document.getElementById("walletAddressText"),
  walletAvatar:       document.getElementById("walletAvatar"),
  networkPillLabel:   document.getElementById("networkPillLabel"),
  netOrb:             document.getElementById("netOrb"),
  explorerLink:       document.getElementById("explorerLink"),
  copyBtn:            document.getElementById("copyBtn"),
  copyLabel:          document.getElementById("copyLabel"),
  reanalyzeBtn:       document.getElementById("reanalyzeBtn"),
  scoreMeterFill:     document.getElementById("scoreMeterFill"),
  scoreMeterThumb:    document.getElementById("scoreMeterThumb"),
  meterTrackAria:     document.getElementById("meterTrackAria"),
  scoreNumber:        document.getElementById("scoreNumber"),
  scoreVerdictBadge:  document.getElementById("scoreVerdictBadge"),
  scoreBreakdown:     document.getElementById("scoreBreakdown"),
  mcTxCountVal:       document.getElementById("mcTxCountVal"),
  mcTxCountSub:       document.getElementById("mcTxCountSub"),
  flagHighFreq:       document.getElementById("flagHighFreq"),
  mcLastActVal:       document.getElementById("mcLastActVal"),
  mcLastActSub:       document.getElementById("mcLastActSub"),
  mcSuspVal:          document.getElementById("mcSuspVal"),
  mcSuspSub:          document.getElementById("mcSuspSub"),
  flagSusp:           document.getElementById("flagSusp"),
  mcWhaleVal:         document.getElementById("mcWhaleVal"),
  mcWhaleSub:         document.getElementById("mcWhaleSub"),
  flagWhale:          document.getElementById("flagWhale"),
  txTableSub:         document.getElementById("txTableSub"),
  txCountBadge:       document.getElementById("txCountBadge"),
  txTableBody:        document.getElementById("txTableBody"),
  backToTopBtn:       document.getElementById("backToTopBtn"),
};

/* ============================================================
   STATE
   ============================================================ */
let _wallet  = "";
let _network = "ethereum";

/* ============================================================
   UTILITIES
   ============================================================ */
function isValidAddress(addr) {
  return /^0x[0-9a-fA-F]{40}$/.test((addr || "").trim());
}

function shortenAddr(addr, chars = 4) {
  if (!addr || addr.length < 12) return addr;
  return addr.slice(0, 6) + "..." + addr.slice(-chars);
}

function nativeFromWei(rawValue, decimals) {
  try {
    const bigVal   = BigInt(rawValue || "0");
    const divisor  = BigInt(10 ** decimals);
    const whole    = bigVal / divisor;
    const fraction = bigVal % divisor;
    const fracStr  = fraction.toString().padStart(decimals, "0").slice(0, 5);
    return parseFloat(`${whole}.${fracStr}`);
  } catch (_) {
    return parseFloat(rawValue || "0") / Math.pow(10, decimals);
  }
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function timeAgo(unixTs) {
  const diff = Math.floor(Date.now() / 1000) - parseInt(unixTs, 10);
  if (diff <  60)      return `${diff}s ago`;
  if (diff <  3600)    return `${Math.floor(diff / 60)}m ago`;
  if (diff <  86400)   return `${Math.floor(diff / 3600)}h ago`;
  if (diff <  2592000) return `${Math.floor(diff / 86400)}d ago`;
  if (diff < 31536000) return `${Math.floor(diff / 2592000)}mo ago`;
  return `${Math.floor(diff / 31536000)}y ago`;
}

function fmtDate(unixTs) {
  return new Date(parseInt(unixTs, 10) * 1000).toLocaleDateString("en-US", {
    year: "numeric", month: "short", day: "numeric",
  });
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

/* ============================================================
   AVATAR — deterministic HSL gradient from wallet address
   ============================================================ */
function buildAvatar(addr) {
  const h1 = parseInt(addr.slice(2, 6), 16)  % 360;
  const h2 = parseInt(addr.slice(6, 10), 16) % 360;
  D.walletAvatar.style.background =
    `linear-gradient(135deg, hsl(${h1},65%,44%) 0%, hsl(${h2},60%,36%) 100%)`;
}

/* ============================================================
   ERROR
   ============================================================ */
function showError(msg) {
  D.errorText.textContent = msg;
  D.errorStrip.hidden     = false;
  D.errorStrip.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
function hideError() { D.errorStrip.hidden = true; }
D.errorDismiss.addEventListener("click", hideError);

/* ============================================================
   LOADING STATE
   ============================================================ */
function setLoading(on) {
  D.btnInnerDefault.hidden = on;
  D.btnInnerLoading.hidden = !on;
  D.analyzeBtn.disabled    = on;
}

/* ============================================================
   HTTP FETCH WITH TIMEOUT
   ============================================================ */
async function timedFetch(url) {
  const ctrl = new AbortController();
  const tid  = setTimeout(() => ctrl.abort(), CONFIG.fetchTimeout);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(tid);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    clearTimeout(tid);
    throw err;
  }
}

/* ============================================================
   API — FETCH TRANSACTION LIST
   Endpoint: module=account, action=txlist
   ============================================================ */
async function fetchTxList(address, networkId) {
  const cfg = CONFIG.networks[networkId];
  const url = [
    `${cfg.baseUrl}?module=account&action=txlist`,
    `&address=${address}`,
    `&startblock=0&endblock=99999999`,
    `&page=1&offset=${CONFIG.txFetchOffset}`,
    `&sort=desc`,
    `&apikey=${cfg.apiKey}`,
  ].join("");

  const data = await timedFetch(url);

  if (data.status === "0") {
    /* "No transactions found" is a valid empty state, not an error */
    if (/no transactions/i.test(data.message || "")) return [];
    /* Rate limit or invalid API key */
    if (/invalid/i.test(data.message || "") || /rate/i.test(data.message || "")) {
      throw new Error(
        `API error: ${data.message || "Invalid API key or rate limited"}. ` +
        `Add your own free key in config.js.`
      );
    }
    return [];
  }

  return Array.isArray(data.result) ? data.result : [];
}

/* ============================================================
   API — FETCH TOTAL TX COUNT (outgoing nonce)
   Endpoint: module=proxy, action=eth_getTransactionCount
   ============================================================ */
async function fetchTxCount(address, networkId) {
  const cfg = CONFIG.networks[networkId];
  const url = [
    `${cfg.baseUrl}?module=proxy&action=eth_getTransactionCount`,
    `&address=${address}`,
    `&tag=latest`,
    `&apikey=${cfg.apiKey}`,
  ].join("");

  try {
    const data = await timedFetch(url);
    if (data.result && typeof data.result === "string") {
      return parseInt(data.result, 16);
    }
  } catch (_) { /* non-fatal */ }
  return null;
}

/* ============================================================
   RISK ENGINE
   Analyses fetched data and returns a 0–100 composite score
   ============================================================ */
function computeRisk(txList, totalCount, networkId) {
  const cfg     = CONFIG.networks[networkId];
  const weights = CONFIG.riskWeights;

  /* ---------- 1. High-frequency detection ---------- */
  const effectiveCount = totalCount !== null ? totalCount : txList.length;
  const freqRatio      = clamp(effectiveCount / cfg.highFreqLimit, 0, 1);
  const freqScore      = Math.round(freqRatio * weights.highFrequency);

  /* ---------- 2. Whale transactions ---------- */
  const whaleTxs = txList.filter(tx => {
    const val = nativeFromWei(tx.value || "0", cfg.nativeDecimals);
    return val >= cfg.whaleThreshold;
  });
  const whaleRatio = clamp((whaleTxs.length / Math.max(txList.length, 1)) * 3, 0, 1);
  const whaleScore = Math.round(whaleRatio * weights.whaleTx);

  /* ---------- 3. Contract interaction rate ---------- */
  const contractTxs = txList.filter(
    tx => tx.input && tx.input !== "0x" && tx.input.length > 2
  );
  const contractRatio = clamp(contractTxs.length / Math.max(txList.length, 1), 0, 1);
  const contractScore = Math.round(contractRatio * weights.contractRate);

  /* ---------- 4. Suspicious contract patterns ---------- */
  const suspTxs = txList.filter(tx => {
    const target = (tx.to || tx.contractAddress || "").toLowerCase();
    return CONFIG.suspiciousPatterns.some(p => target.includes(p));
  });
  const suspRatio = clamp((suspTxs.length / Math.max(txList.length, 1)) * 5, 0, 1);
  const suspScore = Math.round(suspRatio * weights.suspiciousPatterns);

  /* ---------- 5. Account age (older = safer) ---------- */
  let ageScore = Math.round(weights.accountAge * 0.5); /* default for no tx */
  if (txList.length > 0) {
    const oldestTs   = Math.min(...txList.map(t => parseInt(t.timeStamp, 10)));
    const ageMonths  = (Date.now() / 1000 - oldestTs) / 2592000;
    const agePenalty = clamp(1 - ageMonths / 12, 0, 1);
    ageScore = Math.round(agePenalty * weights.accountAge);
  }

  const totalScore = clamp(
    freqScore + whaleScore + contractScore + suspScore + ageScore,
    0, 100
  );

  return {
    score:      totalScore,
    breakdown: {
      highFrequency:       { pts: freqScore,     max: weights.highFrequency,      label: "High-Frequency Activity" },
      whaleTx:             { pts: whaleScore,    max: weights.whaleTx,            label: "Whale Transaction Presence" },
      contractRate:        { pts: contractScore, max: weights.contractRate,       label: "Contract Interaction Rate" },
      suspiciousPatterns:  { pts: suspScore,     max: weights.suspiciousPatterns, label: "Suspicious Pattern Flags" },
      accountAge:          { pts: ageScore,      max: weights.accountAge,         label: "Account Age Risk" },
    },
    whaleTxs,
    contractTxs,
    suspTxs,
    effectiveCount,
  };
}

/* ============================================================
   ANIMATE COUNTER
   ============================================================ */
function animateCounter(targetVal, duration, callback) {
  const startTs = performance.now();
  function step(now) {
    const p = Math.min((now - startTs) / duration, 1);
    const e = 1 - Math.pow(1 - p, 3);                  /* ease-out-cubic */
    callback(Math.round(targetVal * e));
    if (p < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

/* ============================================================
   RENDER — RISK SCORE METER
   ============================================================ */
function renderMeter(score) {
  /* Meter bar */
  D.scoreMeterFill.style.width        = score + "%";
  D.scoreMeterThumb.style.left        = `calc(${score}% )`;
  D.meterTrackAria.setAttribute("aria-valuenow", score);

  /* Animated counter */
  animateCounter(score, 1300, (v) => {
    D.scoreNumber.textContent = v;
    /* Color transitions */
    D.scoreNumber.style.color = v < 30 ? "#10B981" : v < 60 ? "#F59E0B" : "#EF4444";
  });

  /* Verdict badge */
  let cls = "verdict-low", label = "Low Risk";
  if (score >= 60) { cls = "verdict-high";   label = "High Risk"; }
  else if (score >= 30) { cls = "verdict-medium"; label = "Medium Risk"; }
  D.scoreVerdictBadge.className   = `score-verdict-badge ${cls}`;
  D.scoreVerdictBadge.textContent = label;
}

/* ============================================================
   RENDER — SCORE BREAKDOWN
   ============================================================ */
function renderBreakdown(breakdown) {
  D.scoreBreakdown.innerHTML = Object.values(breakdown).map(item => {
    const pct   = Math.round((item.pts / item.max) * 100);
    const color = pct > 70 ? "#EF4444" : pct > 40 ? "#F59E0B" : "#10B981";
    return `
      <div class="sb-row-wrap">
        <div class="sb-label-row">
          <span class="sb-lbl">${item.label}</span>
          <span class="sb-pts">${item.pts}/${item.max}</span>
        </div>
        <div class="sb-bar-track">
          <div class="sb-bar-fill" style="background:${color}" data-w="${pct}"></div>
        </div>
      </div>`;
  }).join("");

  /* Animate bars on next frame */
  requestAnimationFrame(() => {
    D.scoreBreakdown.querySelectorAll(".sb-bar-fill").forEach(bar => {
      bar.style.width = bar.dataset.w + "%";
    });
  });
}

/* ============================================================
   RENDER — METRIC CARDS
   ============================================================ */
function renderMetrics(risk, txList, networkId) {
  const cfg = CONFIG.networks[networkId];

  /* Transaction Count */
  D.mcTxCountVal.textContent = risk.effectiveCount.toLocaleString();
  D.mcTxCountSub.textContent = risk.effectiveCount >= cfg.highFreqLimit
    ? `Exceeds ${cfg.highFreqLimit.toLocaleString()} tx threshold`
    : `Below high-frequency threshold`;
  D.flagHighFreq.hidden = risk.effectiveCount < cfg.highFreqLimit;

  /* Last Activity */
  if (txList.length > 0) {
    const latest = txList[0];
    D.mcLastActVal.textContent = fmtDate(latest.timeStamp);
    D.mcLastActSub.textContent = timeAgo(latest.timeStamp);
  } else {
    D.mcLastActVal.textContent = "No activity";
    D.mcLastActSub.textContent = "No transactions found on this network";
  }

  /* Suspicious Contracts */
  D.mcSuspVal.textContent = risk.suspTxs.length.toString();
  D.mcSuspSub.textContent = risk.suspTxs.length > 0
    ? `${risk.suspTxs.length} flagged pattern(s) detected`
    : "No known suspicious patterns detected";
  D.flagSusp.hidden = risk.suspTxs.length === 0;

  /* Whale Transactions */
  D.mcWhaleVal.textContent = risk.whaleTxs.length.toString();
  D.mcWhaleSub.textContent = risk.whaleTxs.length > 0
    ? `Transfers above ${cfg.whaleThreshold} ${cfg.symbol}`
    : `No transfers above ${cfg.whaleThreshold} ${cfg.symbol} threshold`;
  D.flagWhale.hidden = risk.whaleTxs.length === 0;
}

/* ============================================================
   RENDER — TRANSACTION TABLE
   ============================================================ */
function renderTxTable(txList, networkId) {
  const cfg     = CONFIG.networks[networkId];
  const rows    = txList.slice(0, 25);

  D.txTableSub.textContent  = `Showing ${rows.length} of ${txList.length} fetched transactions`;
  D.txCountBadge.textContent = txList.length.toString();

  if (rows.length === 0) {
    D.txTableBody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align:center;padding:36px 16px;color:var(--text-muted);font-size:.82rem;">
          No transactions found for this wallet on ${cfg.label}.
        </td>
      </tr>`;
    return;
  }

  D.txTableBody.innerHTML = rows.map(tx => {
    const val       = nativeFromWei(tx.value || "0", cfg.nativeDecimals);
    const isWhale   = val >= cfg.whaleThreshold;
    const isFailed  = tx.isError === "1";
    const valStr    = val === 0 ? "0" : val < 0.0001 ? "<0.0001" : val.toFixed(4);
    const txHashUrl = `${cfg.explorerBase}/tx/${tx.hash}`;

    return `
      <tr>
        <td>
          <a class="tx-hash-link" href="${txHashUrl}" target="_blank" rel="noopener noreferrer" title="${tx.hash}">
            ${shortenAddr(tx.hash)}
          </a>
        </td>
        <td><span class="tx-addr" title="${tx.from}">${shortenAddr(tx.from)}</span></td>
        <td><span class="tx-addr" title="${tx.to || 'Contract Creation'}">${tx.to ? shortenAddr(tx.to) : "Contract"}</span></td>
        <td><span class="tx-value${isWhale ? " is-whale" : ""}">${valStr} ${cfg.symbol}</span></td>
        <td><span class="tx-age">${timeAgo(tx.timeStamp)}</span></td>
        <td><span class="tx-status ${isFailed ? "tx-err" : "tx-ok"}">${isFailed ? "FAILED" : "OK"}</span></td>
      </tr>`;
  }).join("");
}

/* ============================================================
   RENDER — WALLET IDENTITY BAR
   ============================================================ */
function renderWalletBar(address, networkId) {
  const cfg = CONFIG.networks[networkId];

  D.walletAddressText.textContent = address;
  D.networkPillLabel.textContent  = cfg.label;
  D.explorerLink.href             = `${cfg.explorerBase}/address/${address}`;
  buildAvatar(address);
}

/* ============================================================
   MAIN ANALYSIS FLOW
   ============================================================ */
async function runAnalysis() {
  const address   = (D.walletInput.value || "").trim();
  const networkId = D.networkSelect.value;

  hideError();

  if (!address) {
    showError("Please enter a wallet address to analyze.");
    return;
  }
  if (!isValidAddress(address)) {
    showError(
      "Invalid wallet address format. " +
      "Please enter a valid Ethereum-compatible 0x... address (42 characters)."
    );
    return;
  }

  setLoading(true);
  D.resultsSection.hidden = true;
  _wallet  = address;
  _network = networkId;

  try {
    /* Fetch tx list and total tx count concurrently */
    const [txList, txCount] = await Promise.all([
      fetchTxList(address, networkId),
      fetchTxCount(address, networkId).catch(() => null),
    ]);

    /* Compute risk */
    const risk = computeRisk(txList, txCount, networkId);

    /* Populate UI */
    renderWalletBar(address, networkId);
    renderMeter(risk.score);
    renderBreakdown(risk.breakdown);
    renderMetrics(risk, txList, networkId);
    renderTxTable(txList, networkId);

    /* Show results */
    D.resultsSection.hidden = false;

    /* Small delay for the meter animation to be visible */
    await sleep(80);
    D.resultsSection.scrollIntoView({ behavior: "smooth", block: "start" });

  } catch (err) {
    console.error("[ChainGuard] Analysis error:", err);
    let msg = err.message || "Unknown error.";
    if (err.name === "AbortError" || /abort|network|failed to fetch/i.test(msg)) {
      msg = "Network request timed out or failed. Check your connection and try again.";
    }
    showError(msg);
  } finally {
    setLoading(false);
  }
}

/* ============================================================
   EVENT LISTENERS
   ============================================================ */

/* Analyze button */
D.analyzeBtn.addEventListener("click", runAnalysis);

/* Enter key in address field */
D.walletInput.addEventListener("keydown", e => {
  if (e.key === "Enter") runAnalysis();
});

/* Paste button */
D.pasteBtn.addEventListener("click", async () => {
  try {
    const text = await navigator.clipboard.readText();
    D.walletInput.value = text.trim();
    D.walletInput.focus();
  } catch (_) {
    showError("Clipboard access denied. Please paste the address manually.");
  }
});

/* Copy wallet address */
D.copyBtn.addEventListener("click", async () => {
  if (!_wallet) return;
  try {
    await navigator.clipboard.writeText(_wallet);
    D.copyLabel.textContent = "Copied";
    setTimeout(() => { D.copyLabel.textContent = "Copy"; }, 2200);
  } catch (_) {
    showError("Clipboard write failed. Please copy the address manually.");
  }
});

/* New analysis */
D.reanalyzeBtn.addEventListener("click", () => {
  D.resultsSection.hidden = true;
  D.walletInput.value     = "";
  hideError();
  document.getElementById("heroSection").scrollIntoView({ behavior: "smooth" });
  setTimeout(() => D.walletInput.focus(), 500);
});

/* Dismiss error */
D.errorDismiss.addEventListener("click", hideError);

/* ============================================================
   BACK TO TOP BUTTON
   ============================================================ */
window.addEventListener("scroll", () => {
  if (window.scrollY > 380) {
    D.backToTopBtn.classList.add("show");
  } else {
    D.backToTopBtn.classList.remove("show");
  }
}, { passive: true });

D.backToTopBtn.addEventListener("click", () => {
  window.scrollTo({ top: 0, behavior: "smooth" });
});

/* ============================================================
   SCROLL REVEAL (IntersectionObserver)
   ============================================================ */
function initReveal() {
  const observer = new IntersectionObserver(
    entries => {
      entries.forEach(e => {
        if (e.isIntersecting) {
          e.target.classList.add("in-view");
          observer.unobserve(e.target);
        }
      });
    },
    { threshold: 0.12 }
  );
  document.querySelectorAll("[data-reveal]").forEach(el => observer.observe(el));
}

/* ============================================================
   SMOOTH SCROLL FOR INTERNAL ANCHORS
   ============================================================ */
function initSmoothScroll() {
  document.querySelectorAll('a[href^="#"]').forEach(a => {
    a.addEventListener("click", e => {
      const id  = a.getAttribute("href").slice(1);
      const tgt = document.getElementById(id);
      if (tgt) { e.preventDefault(); tgt.scrollIntoView({ behavior: "smooth" }); }
    });
  });
}

/* ============================================================
   INIT
   ============================================================ */
document.addEventListener("DOMContentLoaded", () => {
  initReveal();
  initSmoothScroll();
  console.log(
    "%c ChainGuard ",
    "background:#0F172A;color:#10B981;font-weight:bold;font-size:14px;" +
    "padding:4px 10px;border-radius:4px;border:1px solid #10B981",
    "\nWeb3 Wallet Risk Analyzer — Developed by David Akpan\n" +
    "Real blockchain data via Etherscan / BscScan / Polygonscan APIs"
  );
});