import { createClient, type Session, type User as SupabaseUser } from '@supabase/supabase-js';

const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://rtznwovsjepkytwdqtph.supabase.co';
const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_8p4qVg76fikxe1g2EEQRKQ_yr-Rt80O';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
  realtime: {
    params: {
      eventsPerSecond: 10,
    },
  },
});

/**
 * Unified Auth User shape matching the app's existing components.
 */
export interface AppAuthUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
  photoURL: string | null;
  isAnonymous: boolean;
  tenantId: string | null;
  providerData: Array<{ providerId: string; email: string | null }>;
}

export function mapSupabaseUser(user: SupabaseUser | null): AppAuthUser | null {
  if (!user) return null;
  const meta = (user.user_metadata || {}) as Record<string, unknown>;
  const displayName =
    (typeof meta.full_name === 'string' && meta.full_name) ||
    (typeof meta.name === 'string' && meta.name) ||
    (user.email ? user.email.split('@')[0] : null);
  const photoURL =
    (typeof meta.avatar_url === 'string' && meta.avatar_url) ||
    (typeof meta.picture === 'string' && meta.picture) ||
    null;

  return {
    uid: user.id,
    email: user.email ?? null,
    emailVerified: Boolean(user.email_confirmed_at || user.confirmed_at),
    displayName,
    photoURL,
    isAnonymous: Boolean((user as { is_anonymous?: boolean }).is_anonymous),
    tenantId: null,
    providerData: (user.identities || []).map((ident) => ({
      providerId: ident.provider,
      email: user.email ?? null,
    })),
  };
}

class AuthHandle {
  currentUser: AppAuthUser | null = null;
  private listeners = new Set<(user: AppAuthUser | null) => void>();
  private initialized = false;

  ensureInit() {
    if (this.initialized) return;
    this.initialized = true;

    void supabase.auth.getSession().then(({ data }) => {
      this.setSession(data.session);
    });

    supabase.auth.onAuthStateChange((_event, session) => {
      this.setSession(session);
    });
  }

  private setSession(session: Session | null) {
    this.currentUser = mapSupabaseUser(session?.user ?? null);
    this.listeners.forEach((cb) => {
      try {
        cb(this.currentUser);
      } catch (err) {
        console.error('Auth listener error:', err);
      }
    });
  }

  subscribe(callback: (user: AppAuthUser | null) => void): () => void {
    this.ensureInit();
    this.listeners.add(callback);
    void supabase.auth.getSession().then(({ data }) => {
      const mapped = mapSupabaseUser(data.session?.user ?? null);
      this.currentUser = mapped;
      callback(mapped);
    });
    return () => {
      this.listeners.delete(callback);
    };
  }
}

export const auth = new AuthHandle();

export function onAuthStateChanged(
  authInstance: AuthHandle,
  callback: (user: AppAuthUser | null) => void,
): () => void {
  return authInstance.subscribe(callback);
}

export async function signInWithGoogleAccount() {
  const redirectTo =
    typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : undefined;
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      queryParams: { prompt: 'select_account' },
    },
  });
  if (error) throw error;
  return data;
}

export async function signInWithEmailAccount(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signUpWithEmailAccount(email: string, password: string, displayName?: string) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: displayName ? { full_name: displayName, name: displayName } : undefined,
    },
  });
  if (error) throw error;
  return data;
}

export async function signOutAccount() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}
