const express = require("express");
const app = express();
app.use(express.json());

// Config
const TSQ_URL = "https://tsqe5h7zvl.execute-api.us-west-2.amazonaws.com/prod/getsupression";
const TSQ_KEY = "5MvaUxv3lw4YOU0fETmin4TIOnzXRQAx5cA0bT9c";
const AVAIL_URL =
  "https://cc.digipeakai.com/api/ringba/availability/byQueue/a2d0fb5a-7620-430f-af78-da3fea13a0df";

// Helpers
function onlyDigits(s = "") {
  return String(s || "").replace(/\D/g, "");
}
function toTenDigit(phoneRaw = "") {
  const d = onlyDigits(phoneRaw);
  if (d.length === 11 && d.startsWith("1")) return d.slice(1);
  if (d.length === 10) return d;
  return "";
}
function toE164US(phoneRaw = "") {
  const ten = toTenDigit(phoneRaw);
  return ten ? `+1${ten}` : "";
}

app.post("/ping", async (req, res) => {
  try {
    // Accept the keys exactly as you send them:
    // { phone: "[tag:InboundNumber:Number]", state: "[tag:InboundNumber:State]", zip: "[tag:User:ZipCode]", UUID: "[Call:InboundCallId]" }
    const { phone, state, zip, UUID } = req.body || {};

    // Basic validation
    if (!phone || !state || !zip || !UUID) {
      console.error("❌ Missing required fields:", { phone, state, zip, UUID });
      return res.status(400).json({ error: "Missing phone, state, zip, or UUID" });
    }

    const tenDigit = toTenDigit(phone);     // For TSQ (ani must be 10 digits)
    const e164 = toE164US(phone);           // For Availability endpoint
    if (!tenDigit || !e164) {
      console.error("❌ Invalid phone format:", phone);
      return res.status(400).json({ error: "Invalid phone format" });
    }

    // Normalize state (optional, but helps avoid bad data)
    const stateNorm = String(state).trim().toUpperCase();

    console.log(`\n📞 Raw phone: ${phone} -> 10d: ${tenDigit} / E164: ${e164}, State: ${stateNorm}, Zip: ${zip}, CallID: ${UUID}`);

    // --- 1️⃣ TSQ suppression check (expects 10-digit ANI) ---
    let tsqResponse;
    try {
      const tsqFetch = await fetch(TSQ_URL, {
        method: "POST",
        headers: {
          "x-api-key": TSQ_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ani: tenDigit,
          campaignId: 17999,
        }),
      });
      tsqResponse = await tsqFetch.json();
      console.log("🔹 TSQ Response:", tsqResponse);
    } catch (err) {
      console.error("🚨 TSQ API Error:", err?.message || err);
      return res.status(500).json({ error: "TSQ API Error" });
    }

    // --- 2️⃣ Availability check (requires E.164 & ringba_call_id) ---
    let availabilityResponse;
    try {
      const availUrl =
        `${AVAIL_URL}` +
        `?phone=${encodeURIComponent(e164)}` +
        `&state=${encodeURIComponent(stateNorm)}` +
        `&zip=${encodeURIComponent(zip)}` +
        `&ringba_call_id=${encodeURIComponent(UUID)}`;

      const availFetch = await fetch(availUrl);
      availabilityResponse = await availFetch.json();
      console.log("🔹 Availability Response:", availabilityResponse);
    } catch (err) {
      console.error("🚨 Availability API Error:", err?.message || err);
      return res.status(500).json({ error: "Availability API Error" });
    }

    // --- ✅ Final Decision ---
    const allowTsq = tsqResponse?.accepted === 1;           // TSQ returns { accepted: 1 } when OK
    const allowAvail = availabilityResponse?.available === true; // Availability returns { available: true } when OK
    const allowcall = allowTsq && allowAvail;               // return lower-case key

    console.log(`✅ Final Decision: allowcall=${allowcall}`);
    return res.json({ allowcall });
  } catch (error) {
    console.error("🚨 Unhandled Error:", error?.message || error);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
