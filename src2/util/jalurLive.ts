// JALUR PRIORITAS ORDER LIVE (4 Sep 2026, uji beli pertama gagal "IP rate limit exceeded"):
// GMGN membatasi per IP dan per paket; kunci DATA (gratis) dan kunci DAGANG memakai IP server
// yang sama, sehingga swap kalah rebutan jatah dengan ratusan permintaan data (penemuan, kline,
// sinyal). Selama order live berjalan, semua permintaan DATA ke openapi.gmgn.ai ditahan
// (gagal-cepat, dicoba lagi di siklus berikutnya) agar order lewat lebih dulu.

let sedangOrder = 0;
let tahanSampai = 0;

export function mulaiOrderLive(maksMs = 120_000): void {
  sedangOrder++;
  tahanSampai = Math.max(tahanSampai, Date.now() + maksMs);
}

export function selesaiOrderLive(): void {
  sedangOrder = Math.max(0, sedangOrder - 1);
  if (sedangOrder === 0) tahanSampai = 0;
}

/** true = permintaan data GMGN harus mengalah (order live sedang dikirim/ditunggu). */
export function dataGmgnDitahan(): boolean {
  if (sedangOrder > 0 && Date.now() < tahanSampai) return true;
  if (sedangOrder > 0 && Date.now() >= tahanSampai) {
    // pengaman: order yang macet tidak boleh menahan data selamanya
    sedangOrder = 0;
    tahanSampai = 0;
  }
  return false;
}
