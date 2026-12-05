import { AccountAdminError, type AccountAdmin } from '../../../packages/accounts/src/types.ts';
import { displayUsername, normalizeUsername, usernameEmail } from '../../../packages/accounts/src/identity.ts';

interface AdminResult {
  data: { user?: { id: string; email?: string } | null };
  error: { code?: string; status?: number } | null;
}

export interface AccountAdminClient {
  auth: { admin: {
    createUser(input: { email: string; password: string; email_confirm: true; user_metadata: { username: string; display_username: string } }): PromiseLike<AdminResult>;
    deleteUser(userId: string): PromiseLike<AdminResult>;
  } };
}

export interface AccountPasswordClient {
  auth: {
    signInWithPassword(input: { email: string; password: string }): PromiseLike<AdminResult & { data: { user?: { id: string; email?: string } | null; session?: unknown } }>;
    signOut(input: { scope: 'local' | 'global' }): PromiseLike<{ error: AdminResult['error'] }>;
  };
}

function check(error: AdminResult['error']): void {
  if (!error) return;
  if (error.code === 'email_exists' || error.code === 'user_already_exists') throw new AccountAdminError('DUPLICATE');
  if (error.code === 'weak_password' || error.code === 'same_password') throw new AccountAdminError('PASSWORD');
  throw new AccountAdminError('UNAVAILABLE');
}

export class SupabaseAccountAdmin implements AccountAdmin {
  constructor(private readonly client: AccountAdminClient, private readonly passwordClient: AccountPasswordClient) {}

  private async verifyIdentity(email: string, password: string): Promise<{ id: string } | null> {
    const { data, error } = await this.passwordClient.auth.signInWithPassword({ email, password });
    if (error?.code === 'invalid_credentials' || error?.code === 'email_not_confirmed') return null;
    check(error);
    if (!data.user || !data.session) throw new AccountAdminError('UNAVAILABLE');
    const valid = data.user.email === email;
    const signedOut = await this.passwordClient.auth.signOut({ scope: 'local' });
    check(signedOut.error);
    return valid ? { id: data.user.id } : null;
  }

  verifyPassword(email: string, password: string): Promise<{ id: string } | null> {
    // Use a distinct public client so sign-in cannot replace admin credentials.
    return this.verifyIdentity(email, password);
  }

  async createUser(email: string, password: string, username: string): Promise<{ id: string }> {
    const canonical = normalizeUsername(username);
    const label = displayUsername(username);
    if (!canonical || !label || usernameEmail(canonical) !== email) throw new AccountAdminError('UNAVAILABLE');
    const { data, error } = await this.client.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { username: canonical, display_username: label } });
    check(error);
    if (!data.user?.id) throw new AccountAdminError('UNAVAILABLE');
    return { id: data.user.id };
  }

  async deleteUser(userId: string): Promise<void> {
    const { error } = await this.client.auth.admin.deleteUser(userId);
    check(error);
  }
}
