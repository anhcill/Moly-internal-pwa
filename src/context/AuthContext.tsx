import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { bffApi, type BiometricStatusDto } from '../lib/apiClient';
import { assertPlatformBiometricCredential } from '../lib/webauthn';
import type { UserDto } from '../types/api';

interface AuthContextValue {
  user: UserDto | null;
  isLoading: boolean;
  biometricStatus: BiometricStatusDto;
  refreshBiometricStatus: () => Promise<void>;
  login: (username: string, password: string) => Promise<UserDto>;
  loginWithBiometric: () => Promise<UserDto>;
  lockSession: () => Promise<void>;
  logout: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<UserDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [biometricStatus, setBiometricStatus] = useState<BiometricStatusDto>({ enrolled: false });

  const refreshBiometricStatus = useCallback(async () => {
    try {
      const status = await bffApi.getBiometricStatus();
      setBiometricStatus(status);
    } catch {
      setBiometricStatus({ enrolled: false });
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.allSettled([bffApi.getMe(), bffApi.getBiometricStatus()])
      .then(([meResult, bioResult]) => {
        if (!active) return;
        setUser(meResult.status === 'fulfilled' ? meResult.value : null);
        setBiometricStatus(bioResult.status === 'fulfilled' ? bioResult.value : { enrolled: false });
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(
    async (username: string, password: string) => {
      queryClient.clear();
      const loggedInUser = await bffApi.login(username, password);
      setUser(loggedInUser);
      await refreshBiometricStatus();
      return loggedInUser;
    },
    [queryClient, refreshBiometricStatus],
  );

  const loginWithBiometric = useCallback(async () => {
    queryClient.clear();
    const options = await bffApi.getBiometricLoginOptions();
    const assertion = await assertPlatformBiometricCredential(options);
    const verifiedUser = await bffApi.verifyBiometricLogin(assertion);
    setUser(verifiedUser);
    await refreshBiometricStatus();
    return verifiedUser;
  }, [queryClient, refreshBiometricStatus]);

  const lockSession = useCallback(async () => {
    try {
      await bffApi.lockSession();
    } finally {
      queryClient.clear();
      setUser(null);
      await refreshBiometricStatus();
    }
  }, [queryClient, refreshBiometricStatus]);

  const logout = useCallback(async () => {
    try {
      await bffApi.logout();
    } finally {
      // Clear cached query data immediately so sensitive student/finance rows never leak across accounts
      queryClient.clear();
      setUser(null);
      setBiometricStatus({ enrolled: false });
    }
  }, [queryClient]);

  const hasPermission = useCallback(
    (permission: string) => {
      if (!user) return false;
      return user.permissions.includes(permission);
    },
    [user],
  );

  const value = useMemo(
    () => ({
      user,
      isLoading,
      biometricStatus,
      refreshBiometricStatus,
      login,
      loginWithBiometric,
      lockSession,
      logout,
      hasPermission,
    }),
    [
      user,
      isLoading,
      biometricStatus,
      refreshBiometricStatus,
      login,
      loginWithBiometric,
      lockSession,
      logout,
      hasPermission,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
