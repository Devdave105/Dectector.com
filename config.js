/**
 * ChainGuard — Web3 Wallet Risk Analyzer
 * config.js — Network & API Configuration
 * Author: David Akpan
 *
 * To use real API data, replace each apiKey with your own free key:
 *   Ethereum  → https://etherscan.io/myapikey
 *   BNB Chain → https://bscscan.com/myapikey
 *   Polygon   → https://polygonscan.com/myapikey
 *
 * All three are free-tier with 5 req/s and 100,000 calls/day.
 */

const CONFIG = {

  networks: {
    ethereum: {
      id:               "ethereum",
      label:            "Ethereum",
      symbol:           "ETH",
      baseUrl:          "https://api.etherscan.io/api",
      apiKey:           "YourEtherscanKeyHere",
      explorerBase:     "https://etherscan.io",
      nativeDecimals:   18,
      whaleThreshold:   10,       // ETH — transfers above this flagged as whale
      highFreqLimit:    200,      // tx count above this = high-frequency flag
      color:            "#627EEA",
    },
    bnb: {
      id:               "bnb",
      label:            "BNB Chain",
      symbol:           "BNB",
      baseUrl:          "https://api.bscscan.com/api",
      apiKey:           "YourBscscanKeyHere",
      explorerBase:     "https://bscscan.com",
      nativeDecimals:   18,
      whaleThreshold:   50,       // BNB
      highFreqLimit:    300,
      color:            "#F3BA2F",
    },
    polygon: {
      id:               "polygon",
      label:            "Polygon",
      symbol:           "MATIC",
      baseUrl:          "https://api.polygonscan.com/api",
      apiKey:           "YourPolygonscanKeyHere",
      explorerBase:     "https://polygonscan.com",
      nativeDecimals:   18,
      whaleThreshold:   10000,    // MATIC
      highFreqLimit:    500,
      color:            "#8247E5",
    },
  },

  /* Risk scoring — individual component max points (total = 100) */
  riskWeights: {
    highFrequency:        20,   // points if tx count exceeds highFreqLimit
    whaleTx:              25,   // points proportional to whale tx ratio
    contractRate:         20,   // points proportional to contract interaction ratio
    suspiciousPatterns:   25,   // points if known suspicious contract patterns found
    accountAge:           10,   // points inversely proportional to wallet age
  },

  /* Known suspicious contract name substrings (lowercase match) */
  suspiciousPatterns: [
    "tornado", "mixer", "tumbl", "wash", "blend",
    "anonymiz", "privac", "shuffle",
  ],

  /* Max transactions to pull per request */
  txFetchOffset: 100,

  /* Fetch timeout in ms */
  fetchTimeout: 18000,
};