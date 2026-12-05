const encoder = new TextEncoder();

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function addressDigest(address: string): Promise<string> {
  const bytes = encoder.encode(address.slice(0, 128));
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
}
