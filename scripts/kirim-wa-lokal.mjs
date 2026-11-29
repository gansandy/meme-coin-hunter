// Pengirim pesan WhatsApp lokal (Baileys, mandiri di laptop — tetap jalan walau VPS di-destroy).
// Sesi disimpan di data/wa-lokal-auth/ (sudah masuk .gitignore) dan tujuan default di data/wa-lokal-target.json.
//
// Cara pakai:
//   1. Login sekali (scan QR):
//        node scripts/kirim-wa-lokal.mjs --login [--qr-png <path>] [--to 628xxx]
//   2. Kirim pesan (dari argumen atau stdin):
//        node scripts/kirim-wa-lokal.mjs "Halo boss"
//        echo "Halo boss" | node scripts/kirim-wa-lokal.mjs
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";
import pino from "pino";

const require = createRequire(import.meta.url);
const qrcode = require("qrcode-terminal");
const QRCode = require("qrcode-terminal/vendor/QRCode");
const QRErrorCorrectLevel = require("qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel");

const DIR_AUTH = path.resolve("data/wa-lokal-auth");
const FILE_TARGET = path.resolve("data/wa-lokal-target.json");

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4); crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crcBuf]);
}
function writeQrPng(text, outPath, scale = 8, margin = 4) {
  const q = new QRCode(-1, QRErrorCorrectLevel.L);
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  const size = (n + margin * 2) * scale;
  const rows = [];
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size);
    row[0] = 0; // filter None
    const mr = Math.floor(y / scale) - margin;
    for (let x = 0; x < size; x++) {
      const mc = Math.floor(x / scale) - margin;
      const dark = mr >= 0 && mr < n && mc >= 0 && mc < n && q.isDark(mr, mc);
      row[1 + x] = dark ? 0 : 255;
    }
    rows.push(row);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth 8
  ihdr[9] = 0; // grayscale
  const idat = zlib.deflateSync(Buffer.concat(rows));
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, png);
}

function normalizeJid(raw) {
  if (!raw) return null;
  if (raw.includes("@")) {
    // Strip device suffix like :12 from "628123456:12@s.whatsapp.net"
    return raw.replace(/:\d+@/, "@");
  }
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("0")) d = "62" + d.slice(1);
  return d + "@s.whatsapp.net";
}

const args = process.argv.slice(2);
const isLogin = args.includes("--login");
const qrPngIdx = args.indexOf("--qr-png");
const qrPngPath = qrPngIdx >= 0 ? args[qrPngIdx + 1] : null;
const toIdx = args.indexOf("--to");
const toArg = toIdx >= 0 ? args[toIdx + 1] : null;

// Collect positional message text
const msgParts = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--login") continue;
  if (args[i] === "--qr-png" || args[i] === "--to") { i++; continue; }
  msgParts.push(args[i]);
}
let text = msgParts.join(" ").trim();
if (!isLogin && !text && !process.stdin.isTTY) {
  text = fs.readFileSync(0, "utf8").trim();
}
if (!isLogin && !text) {
  console.error("Pesan kosong. Pakai: node scripts/kirim-wa-lokal.mjs --login  atau  node scripts/kirim-wa-lokal.mjs \"pesan\"");
  process.exit(1);
}

const baileys = await import("@whiskeysockets/baileys");
const makeWASocket = baileys.default ?? baileys.makeWASocket;
const { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers } = baileys;

fs.mkdirSync(DIR_AUTH, { recursive: true });
const { state, saveCreds } = await useMultiFileAuthState(DIR_AUTH);
const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));

let qrCount = 0;
let done = false;

async function start() {
  const sock = makeWASocket({
    auth: state,
    version,
    logger: pino({ level: "silent" }),
    browser: Browsers.ubuntu("MemeHunter-Lokal"),
    markOnlineOnConnect: false,
    syncFullHistory: false,
    generateHighQualityLinkPreview: false,
  });

  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("connection.update", async (u) => {
    if (u.qr) {
      if (!isLogin) {
        console.error("WA_BELUM_LOGIN: jalankan `node scripts/kirim-wa-lokal.mjs --login` dulu untuk scan QR.");
        process.exit(2);
      }
      qrCount++;
      if (qrPngPath) {
        writeQrPng(u.qr, qrPngPath);
        console.log(`QR_PNG_READY #${qrCount} ${qrPngPath}`);
      } else {
        console.log(`\n=== QR #${qrCount} — WhatsApp -> Perangkat tertaut -> Tautkan perangkat ===`);
        qrcode.generate(u.qr, { small: true });
      }
    }

    if (u.connection === "open" && !done) {
      done = true;
      const selfJid = normalizeJid(sock.user?.id);
      if (isLogin) {
        const targetJid = normalizeJid(toArg) || selfJid;
        fs.mkdirSync(path.dirname(FILE_TARGET), { recursive: true });
        fs.writeFileSync(FILE_TARGET, JSON.stringify({ targetJid, selfJid, savedAt: new Date().toISOString() }, null, 2));
        console.log(`WA_LOGIN_OK self=${selfJid} target=${targetJid}`);
        // Send a short confirmation ping to targetJid so user knows WA works immediately!
        try {
          await sock.sendMessage(targetJid, { text: "✅ WhatsApp lokal Meme Coin Hunter terhubung! Alert Discord Lucidity sekarang juga masuk ke sini." });
          console.log("WA_TEST_SENT_OK");
        } catch (e) {
          console.error("WA_TEST_SEND_ERR:", e?.message || e);
        }
        setTimeout(() => { try { sock.end(); } catch {} process.exit(0); }, 3000);
        return;
      }

      let targetJid = normalizeJid(toArg);
      if (!targetJid && fs.existsSync(FILE_TARGET)) {
        try { targetJid = JSON.parse(fs.readFileSync(FILE_TARGET, "utf8")).targetJid; } catch {}
      }
      if (!targetJid) targetJid = selfJid;
      if (!targetJid) { console.error("WA_NO_TARGET"); process.exit(1); }

      try {
        const res = await sock.sendMessage(targetJid, { text });
        console.log("WA_SENT_OK id=" + (res?.key?.id || "ok"));
        setTimeout(() => { try { sock.end(); } catch {} process.exit(0); }, 1500);
      } catch (e) {
        console.error("WA_SEND_ERR:", e?.message || e);
        process.exit(1);
      }
    }

    if (u.connection === "close" && !done) {
      const code = u.lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        console.error("WA_LOGGED_OUT: hapus data/wa-lokal-auth lalu jalankan --login ulang.");
        process.exit(2);
      }
      if (isLogin || code === 515) {
        // 515 = stream restart required right after QR scan — normal in Baileys!
        setTimeout(() => { start().catch((e) => { console.error(e); process.exit(1); }); }, 1500);
      } else {
        console.error("WA_CLOSED code=" + code);
        process.exit(1);
      }
    }
  });
}

start().catch((e) => { console.error(e); process.exit(1); });
setTimeout(() => {
  if (!done) { console.error("WA_TIMEOUT"); process.exit(1); }
}, isLogin ? 180_000 : 30_000);
