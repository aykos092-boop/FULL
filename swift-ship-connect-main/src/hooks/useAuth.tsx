/**
 * useAuth — compatibility bridge to FirebaseAuthContext.
 *
 * Many legacy components import `useAuth` and expect:
 *   user.id, role, loading, signUp, signIn, signOut, signInWithGoogle, refreshUserData
 *
 * The app now uses FirebaseAuthProvider (supports Firebase + Telegram).
 * This hook maps UnifiedUser.uid → id so existing code works unchanged.
 */

import { useFirebaseAuth, AppRole, UnifiedUser } from "@/contexts/FirebaseAuthContext";

export type { AppRole };

// Adapter: adds `id` alias for `uid` so components using user.id keep working
export type AuthUser = UnifiedUser & { id: string };

export interface AuthContextType {
  user: AuthUser | null;
  role: AppRole | null;
  loading: boolean;
  emailVerified: boolean;
  phoneVerified: boolean;
  accountStatus: string;
  isTelegramUser: boolean;
  signUp: (
    email: string,
    password: string,
    role: AppRole,
    fullName: string,
    phone?: string,
    referralCode?: string
  ) => Promise<{ error: Error | null; success?: boolean; requiresEmailVerification?: boolean }>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signInWithGoogle: (roleOrIdToken?: AppRole | string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  refreshUserData: () => Promise<void>;
}

function toAuthUser(u: UnifiedUser | null): AuthUser | null {
  if (!u) return null;
  return {
    ...u,
    id: u.uid, // alias uid → id for legacy components
  };
}

export const useAuth = (): AuthContextType => {
  const fb = useFirebaseAuth();

  return {
    user: toAuthUser(fb.user),
    role: fb.role,
    loading: fb.loading,
    emailVerified: fb.emailVerified,
    phoneVerified: fb.phoneVerified,
    accountStatus: fb.accountStatus,
    isTelegramUser: fb.isTelegramUser,

    signUp: (email, password, role, fullName, phone, referralCode) =>
      fb.signUp(email, password, role, fullName, phone, referralCode),

    signIn: (email, password) => fb.signIn(email, password),

    // Legacy components may pass idToken (string) or role (AppRole)
    // FirebaseAuthContext.signInWithGoogle accepts only role
    signInWithGoogle: (roleOrIdToken?: AppRole | string) => {
      const role: AppRole | undefined =
        roleOrIdToken === 'client' || roleOrIdToken === 'carrier' || roleOrIdToken === 'admin'
          ? roleOrIdToken
          : undefined;
      return fb.signInWithGoogle(role);
    },

    signOut: () => fb.signOut(),
    refreshUserData: () => fb.refreshUserData(),
  };
};

// Keep AuthProvider export so any file that imports it doesn't break
// (it's a no-op wrapper since FirebaseAuthProvider handles the real work)
export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  return <>{children}</>;
};
