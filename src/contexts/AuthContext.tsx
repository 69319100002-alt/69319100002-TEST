import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, db, googleProvider } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errorHandler';
import {
  DEFAULT_ADMIN_PERMISSIONS,
  DEFAULT_STAFF_PERMISSIONS,
  FIELD_LIMITS,
  UserInvite,
  UserProfile,
} from '../types/wms';
import { sanitizeString, stripUndefined } from '../utils/formatters';

interface AuthContextValue {
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  authReady: boolean;
  isAdmin: boolean;
  isActiveUser: boolean;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  updateOwnProfile: (data: { displayName: string; department: string; phone: string }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (!user) {
        setUserProfile(null);
        setAuthReady(true);
      } else {
        setAuthReady(false);
      }
    });
    return unsubAuth;
  }, []);

  useEffect(() => {
    if (!firebaseUser) return;

    if (!firebaseUser.emailVerified) {
      setUserProfile(null);
      setAuthReady(true);
      return;
    }

    const userDocRef = doc(db, 'users', firebaseUser.uid);
    let cancelled = false;

    const provisionIfMissing = async () => {
      try {
        const emailLower = (firebaseUser.email || '').toLowerCase();
        const isBootAdmin = emailLower === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

        if (isBootAdmin) {
          await setDoc(userDocRef, {
            uid: firebaseUser.uid,
            email: firebaseUser.email || BOOTSTRAPPED_ADMIN_EMAIL,
            displayName: sanitizeString(
              firebaseUser.displayName || 'ผู้ดูแลระบบหลัก (Admin)',
              FIELD_LIMITS.DISPLAY_NAME_MAX
            ),
            role: 'ADMIN',
            status: 'active',
            department: 'ฝ่ายบริหารคลังสินค้า',
            phone: '',
            canAccessAllWarehouses: true,
            allowedWarehouseIds: [],
            permissions: DEFAULT_ADMIN_PERMISSIONS,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          return;
        }

        // Check if admin pre-created an invite for this verified email
        const inviteQ = query(
          collection(db, 'user_invites'),
          where('email', '==', emailLower),
          limit(1)
        );
        const inviteSnap = await getDocs(inviteQ);

        if (!inviteSnap.empty) {
          const inviteDoc = inviteSnap.docs[0];
          const invite = inviteDoc.data() as UserInvite;
          await setDoc(
            userDocRef,
            stripUndefined({
              uid: firebaseUser.uid,
              email: firebaseUser.email || emailLower,
              displayName: sanitizeString(
                invite.displayName || firebaseUser.displayName || emailLower,
                FIELD_LIMITS.DISPLAY_NAME_MAX
              ),
              role: invite.role,
              status: 'active',
              department: invite.department || '',
              phone: invite.phone || '',
              canAccessAllWarehouses: invite.canAccessAllWarehouses,
              allowedWarehouseIds: invite.allowedWarehouseIds || [],
              permissions: invite.permissions,
              claimedInviteId: inviteDoc.id,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
        } else {
          await setDoc(userDocRef, {
            uid: firebaseUser.uid,
            email: firebaseUser.email || emailLower,
            displayName: sanitizeString(
              firebaseUser.displayName || emailLower || 'ผู้ใช้งานใหม่',
              FIELD_LIMITS.DISPLAY_NAME_MAX
            ),
            role: 'STAFF',
            status: 'pending',
            department: '',
            phone: '',
            canAccessAllWarehouses: false,
            allowedWarehouseIds: [],
            permissions: DEFAULT_STAFF_PERMISSIONS,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${firebaseUser.uid}`);
      }
    };

    const unsubProfile = onSnapshot(
      userDocRef,
      (snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          setUserProfile(snap.data() as UserProfile);
          setAuthReady(true);
        } else {
          void provisionIfMissing();
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `users/${firebaseUser.uid}`);
      }
    );

    return () => {
      cancelled = true;
      unsubProfile();
    };
  }, [firebaseUser]);

  const loginWithGoogle = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const loginWithEmail = async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  };

  const logout = async () => {
    await signOut(auth);
  };

  const requestPasswordReset = async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  };

  const changePassword = async (currentPassword: string, newPassword: string) => {
    if (!auth.currentUser || !auth.currentUser.email) {
      throw new Error('ไม่พบบัญชีผู้ใช้งาน');
    }
    const cred = EmailAuthProvider.credential(auth.currentUser.email, currentPassword);
    await reauthenticateWithCredential(auth.currentUser, cred);
    await updatePassword(auth.currentUser, newPassword);
  };

  const resendVerificationEmail = async () => {
    if (!auth.currentUser) throw new Error('ไม่พบบัญชีผู้ใช้งาน');
    await sendEmailVerification(auth.currentUser);
  };

  const updateOwnProfile = async (data: {
    displayName: string;
    department: string;
    phone: string;
  }) => {
    if (!firebaseUser) throw new Error('กรุณาเข้าสู่ระบบ');
    const path = `users/${firebaseUser.uid}`;
    try {
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        displayName: sanitizeString(data.displayName, FIELD_LIMITS.DISPLAY_NAME_MAX),
        department: sanitizeString(data.department, 100),
        phone: sanitizeString(data.phone, FIELD_LIMITS.PHONE_MAX),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const isAdmin = Boolean(userProfile?.role === 'ADMIN' && userProfile?.status === 'active');
  const isActiveUser = Boolean(userProfile?.status === 'active');

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        userProfile,
        authReady,
        isAdmin,
        isActiveUser,
        loginWithGoogle,
        loginWithEmail,
        logout,
        requestPasswordReset,
        changePassword,
        resendVerificationEmail,
        updateOwnProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
