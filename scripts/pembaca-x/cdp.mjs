// KLIEN CDP MINIMAL TANPA DEPENDENSI (28 Sep 2026, P4) — server browser memakai Node 18 tanpa npm (tak ada puppeteer):
// WebSocket RFC 6455 sisi klien di atas node:http (frame bertopeng, fragmen, 16/64-bit panjang, ping/pong, close) + lapisan
// Chrome DevTools Protocol (perintah ber-id, event). Hanya untuk Chrome di 127.0.0.1:9222.
import http from "node:http";
import crypto from "node:crypto";
import { EventEmitter } from "node:events";

/** GET JSON dari endpoint HTTP DevTools (/json/list, /json/new …). */
export function ambilJson(url, metode = "GET") {
  return new Promise((ok, gagal) => {
    const req = http.request(url, { method: metode, timeout: 10_000 }, (res) => {
      let d = "";
      res.setEncoding("utf8");
      res.on("data", (c) => (d += c));
      res.on("end", () => { try { ok(JSON.parse(d)); } catch (e) { gagal(new Error(`JSON DevTools cacat: ${String(e)}`)); } });
    });
    req.on("timeout", () => req.destroy(new Error("DevTools timeout")));
    req.on("error", gagal);
    req.end();
  });
}

/** Satu frame klien (selalu bertopeng). */
export function frame(opcode, payload) {
  const len = payload.length;
  const kepala = len < 126 ? 2 : len < 65536 ? 4 : 10;
  const buf = Buffer.alloc(kepala + 4 + len);
  buf[0] = 0x80 | opcode;
  if (len < 126) buf[1] = 0x80 | len;
  else if (len < 65536) { buf[1] = 0x80 | 126; buf.writeUInt16BE(len, 2); }
  else { buf[1] = 0x80 | 127; buf.writeBigUInt64BE(BigInt(len), 2); }
  const topeng = crypto.randomBytes(4);
  topeng.copy(buf, kepala);
  for (let i = 0; i < len; i++) buf[kepala + 4 + i] = payload[i] ^ topeng[i & 3];
  return buf;
}

/** Pengurai aliran frame server (tanpa topeng). Memanggil pesan(opcode, Buffer) per pesan utuh (fragmen digabung). */
export function buatPengurai(pesan) {
  let sisa = Buffer.alloc(0);
  let fragOp = 0, frag = [];
  return (chunk) => {
    sisa = Buffer.concat([sisa, chunk]);
    for (;;) {
      if (sisa.length < 2) return;
      const fin = (sisa[0] & 0x80) !== 0, op = sisa[0] & 0x0f;
      const ber = (sisa[1] & 0x80) !== 0;
      let len = sisa[1] & 0x7f, off = 2;
      if (len === 126) { if (sisa.length < 4) return; len = sisa.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (sisa.length < 10) return; len = Number(sisa.readBigUInt64BE(2)); off = 10; }
      const offData = off + (ber ? 4 : 0);
      if (sisa.length < offData + len) return;
      let data = sisa.subarray(offData, offData + len);
      if (ber) { const m = sisa.subarray(off, off + 4); data = Buffer.from(data.map((b, i) => b ^ m[i & 3])); }
      sisa = sisa.subarray(offData + len);
      if (op === 0) { frag.push(data); if (fin) { pesan(fragOp, Buffer.concat(frag)); frag = []; } }
      else if (op >= 8) pesan(op, data);
      else if (fin) pesan(op, Buffer.from(data));
      else { fragOp = op; frag = [Buffer.from(data)]; }
    }
  };
}

/** Sesi CDP ke satu target (webSocketDebuggerUrl). */
export class SesiCdp extends EventEmitter {
  static sambung(wsUrl) {
    return new Promise((ok, gagal) => {
      const u = new URL(wsUrl);
      const kunci = crypto.randomBytes(16).toString("base64");
      const req = http.request({
        host: u.hostname, port: u.port, path: u.pathname + u.search, timeout: 10_000,
        headers: { Connection: "Upgrade", Upgrade: "websocket", "Sec-WebSocket-Key": kunci, "Sec-WebSocket-Version": "13" },
      });
      req.on("upgrade", (res, soket) => {
        const harap = crypto.createHash("sha1").update(kunci + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
        if (res.headers["sec-websocket-accept"] !== harap) { soket.destroy(); gagal(new Error("jabat tangan WebSocket gagal")); return; }
        ok(new SesiCdp(soket));
      });
      req.on("response", (res) => gagal(new Error(`DevTools menolak WebSocket: HTTP ${res.statusCode}`)));
      req.on("timeout", () => req.destroy(new Error("WebSocket timeout")));
      req.on("error", gagal);
      req.end();
    });
  }

  constructor(soket) {
    super();
    this.soket = soket;
    this.id = 0;
    this.tunggu = new Map();
    const urai = buatPengurai((op, data) => {
      if (op === 1) {
        let m;
        try { m = JSON.parse(data.toString("utf8")); } catch { return; }
        if (m.id !== undefined && this.tunggu.has(m.id)) {
          const t = this.tunggu.get(m.id); this.tunggu.delete(m.id);
          if (m.error) t.gagal(new Error(`${t.metode}: ${m.error.message}`)); else t.ok(m.result);
        } else if (m.method) this.emit(m.method, m.params ?? {});
      } else if (op === 9) soket.write(frame(0xa, data));
      else if (op === 8) soket.end();
    });
    soket.on("data", urai);
    soket.on("close", () => { for (const t of this.tunggu.values()) t.gagal(new Error("koneksi CDP tertutup")); this.tunggu.clear(); this.emit("tutup"); });
    soket.on("error", () => {});
  }

  kirim(metode, params = {}, batasMs = 30_000) {
    const id = ++this.id;
    return new Promise((ok, gagal) => {
      const t = setTimeout(() => { this.tunggu.delete(id); gagal(new Error(`${metode}: timeout`)); }, batasMs);
      this.tunggu.set(id, { metode, ok: (r) => { clearTimeout(t); ok(r); }, gagal: (e) => { clearTimeout(t); gagal(e); } });
      this.soket.write(frame(1, Buffer.from(JSON.stringify({ id, method: metode, params }), "utf8")));
    });
  }

  tutup() { try { this.soket.write(frame(8, Buffer.alloc(0))); this.soket.end(); } catch { /* sudah tertutup */ } }
}
