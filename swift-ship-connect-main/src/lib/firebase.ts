import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  GoogleAuthProvider, 
  signInWithPopup, 
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  onAuthStateChanged,
  User,
  signOut as firebaseAuthSignOut,
  UserCredential
} from 'firebase/auth';

// ⚠️ All Firebase credentials MUST come from environment variables.
// Set them in .env (see .env.example). Never commit real values.
const app = initializeApp({
  apiKey:            import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain:        import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId:         import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket:     import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId:             import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId:     import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
});

export const auth = getAuth(app);

// Google Provider
export const googleProvider = new GoogleAuthProvider();

// Firebase Auth Functions
export const firebaseCreateUser = async (email: string, password: string): Promise<UserCredential> => {
  try {
    console.log('Creating user with email:', email);
    const result = await createUserWithEmailAndPassword(auth, email, password);
    console.log('User created successfully:', result.user.uid);
    return result;
  } catch (error: any) {
    console.error('Firebase create user error:', error.code, error.message);
    throw error;
  }
};

export const firebaseSignIn = async (email: string, password: string): Promise<UserCredential> => {
  try {
    console.log('Signing in with email:', email);
    const result = await signInWithEmailAndPassword(auth, email, password);
    console.log('Sign in successful:', result.user.uid);
    return result;
  } catch (error: any) {
    console.error('Firebase sign in error:', error.code, error.message);
    throw error;
  }
};

export const firebaseSignInWithGoogle = async (): Promise<UserCredential> => {
  return await signInWithPopup(auth, googleProvider);
};

export const firebaseSendEmailVerification = async (user: User): Promise<void> => {
  try {
    console.log('📧 Sending email verification to:', user.email);
    console.log('👤 User UID:', user.uid);
    console.log('✅ Email verified status:', user.emailVerified);
    
    if (!user) {
      throw new Error('User is null or undefined');
    }
    
    if (user.emailVerified) {
      console.log('⚠️ Email already verified, skipping verification');
      return;
    }
    
    const actionCodeSettings = {
      url: `${window.location.origin}/login`,
      handleCodeInApp: true
    };
    
    console.log('🔧 Action code settings:', actionCodeSettings);
    
    await sendEmailVerification(user, actionCodeSettings);
    console.log('✅ Email verification sent successfully');
  } catch (error: any) {
    console.error('❌ Firebase send email verification error:', error);
    console.error('❌ Error code:', error.code);
    console.error('❌ Error message:', error.message);
    console.error('❌ Error details:', error);
    
    // Обработка конкретных ошибок Firebase
    switch (error.code) {
      case 'auth/too-many-requests':
        throw new Error('Слишком много запросов. Попробуйте через несколько минут.');
      case 'auth/user-not-found':
        throw new Error('Пользователь не найден. Войдите заново.');
      case 'auth/invalid-email':
        throw new Error('Неверный формат email.');
      case 'auth/user-disabled':
        throw new Error('Аккаунт отключен.');
      case 'auth/operation-not-allowed':
        throw new Error('Операция не разрешена. Проверьте настройки Firebase.');
      case 'auth/network-request-failed':
        throw new Error('Проблема с сетью. Проверьте подключение к интернету.');
      case 'auth/internal-error':
        throw new Error('Внутренняя ошибка Firebase. Попробуйте позже.');
      default:
        throw new Error(`Ошибка отправки: ${error.message || 'Неизвестная ошибка Firebase'}`);
    }
  }
};

export const signOutFromFirebase = async (): Promise<void> => {
  return await firebaseAuthSignOut(auth);
};

export const firebaseOnAuthStateChanged = (callback: (user: User | null) => void) => {
  return onAuthStateChanged(auth, callback);
};

export default app;
