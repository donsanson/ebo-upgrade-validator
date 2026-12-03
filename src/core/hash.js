// SHA-256 via Web Crypto (browser and Node ≥ 20).

/**
 * @param {Uint8Array | string} data
 * @returns {Promise<string>} lower-case hex digest
 */
export async function sha256Hex(data) {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
