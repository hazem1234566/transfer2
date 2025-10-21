const express = require("express");
const app = express();
app.use(express.json());

// Config
const TSQ_URL = "https://tsqe5h7zvl.execute-api.us-west-2.amazonaws.com/prod/getsupression";
const TSQ_KEY = "5MvaUxv3lw4YOU0fETmin4TIOnzXRQAx5cA0bT9c";
const AVAIL_URL =
  "https://cc.digipeakai.com/api/ringba/availability/byQueue/a2d0fb5a-7620-430f-af78-da3fea13a0df";

function toTenDigit(phoneRaw = "") {
  const digits = phoneRaw.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  if (digits.length === 10) return digits;
  return "";
}

app.post("/ping", async (req, res) => {
  try {
    const { phone, state, zip } = req.body;

    if (!phone || !state || !zip) {
      console.error("❌ Missing required fields:", { phone, state, zip });
      return res.status(400).json({ error: "Missing phone, state, or zip" });
    }

    const tenDigit = toTenDigit(phone);
    if (!tenDigit) {
      console.error("❌ Invalid phone format:", phone);
      return res.status(400).json({ error: "Invalid phone format" });
    }

    console.log(`\n📞 Phone: ${phone} -> ${tenDigit}, State: ${state}, Zip: ${zip}`);

    // --- 1️⃣ TSQ suppression check ---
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
      console.error("🚨 TSQ API Error:", err.message);
      return res.status(500).json({ error: "TSQ API Error" });
    }

    // --- 2️⃣ Availability check ---
    let availabilityResponse;
    try {
      const availUrl = `${AVAIL_URL}?phone=${encodeURIComponent(
        phone
      )}&state=${encodeURIComponent(state)}&zip=${encodeURIComponent(zip)}`;

      const availFetch = await fetch(availUrl);
      availabilityResponse = await availFetch.json();
      console.log("🔹 Availability Response:", availabilityResponse);
    } catch (err) {
      console.error("🚨 Availability API Error:", err.message);
      return res.status(500).json({ error: "Availability API Error" });
    }

    // --- ✅ Final Decision ---
    const allowTsq = tsqResponse.accepted === 1;
    const allowAvail = availabilityResponse.available === true;
    const allowCall = allowTsq && allowAvail;

    console.log(`✅ Final Decision: allowCall=${allowCall}`);
    return res.json({ allowCall });
  } catch (error) {
    console.error("🚨 Unhandled Error:", error.message);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
