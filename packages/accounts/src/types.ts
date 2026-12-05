export interface AccountProfile {
  username: string;
  userId: string;
}

export type AccountResponse = { ok: true } | {
  ok: false;
  code: 'VALIDATION' | 'USERNAME_TAKEN' | 'RATE_LIMITED' | 'RETRYABLE';
  error: string;
  retryAfterSeconds?: number;
};

export interface AccountCommand {
  action: 'register';
  username: string;
  displayUsername: string;
  password: string;
}

export interface RateDecision {
  allowed: boolean;
  retryAfterSeconds: number;
}

export interface AccountStore {
  rateLimit(bucket: string, limit: number, windowSeconds: number): Promise<RateDecision>;
  getProfile(username: string): Promise<AccountProfile | null>;
  saveProfile(profile: AccountProfile): Promise<boolean>;
}

export interface AccountAdmin {
  createUser(email: string, password: string, username: string): Promise<{ id: string }>;
  verifyPassword(email: string, password: string): Promise<{ id: string } | null>;
  deleteUser(userId: string): Promise<void>;
}

export class AccountAdminError extends Error {
  constructor(readonly kind: 'DUPLICATE' | 'PASSWORD' | 'UNAVAILABLE') {
    super(`Account administrator operation failed: ${kind}`);
    this.name = 'AccountAdminError';
  }
}
