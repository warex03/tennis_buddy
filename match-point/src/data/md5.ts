// The server's Broadcast sends md5(device_id) instead of the raw lock token, and browsers have no built-in md5.
// Only used to compare device ids, never for security.
const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);
const R = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];

export function md5(text: string): string {
  const bytes = new TextEncoder().encode(text), size = ((bytes.length + 8) >>> 6) + 1, words = new Uint32Array(size * 16);
  bytes.forEach((b, i) => { words[i >> 2] |= b << ((i % 4) * 8) });
  words[bytes.length >> 2] |= 0x80 << ((bytes.length % 4) * 8);
  words[size * 16 - 2] = bytes.length * 8;
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  for (let o = 0; o < words.length; o += 16) {
    let a = a0, b = b0, c = c0, d = d0;
    for (let i = 0; i < 64; i++) {
      const q = i >> 4;
      const f = q === 0 ? (b & c) | (~b & d) : q === 1 ? (d & b) | (~d & c) : q === 2 ? b ^ c ^ d : c ^ (b | ~d);
      const g = q === 0 ? i : q === 1 ? (5 * i + 1) % 16 : q === 2 ? (3 * i + 5) % 16 : (7 * i) % 16;
      const x = (a + f + K[i] + words[o + g]) >>> 0, r = R[q * 4 + (i % 4)];
      a = d; d = c; c = b; b = (b + ((x << r) | (x >>> (32 - r)))) >>> 0;
    }
    a0 = (a0 + a) >>> 0; b0 = (b0 + b) >>> 0; c0 = (c0 + c) >>> 0; d0 = (d0 + d) >>> 0;
  }
  return [a0, b0, c0, d0].map(v => [0, 8, 16, 24].map(s => ((v >>> s) & 255).toString(16).padStart(2, '0')).join('')).join('');
}
