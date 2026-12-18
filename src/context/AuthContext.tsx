import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiClientError, bffApi, type BiometricStatusDto } from '../lib/apiClient';
import { assertPlatformBiometricCredential } from '../lib/webauthn';
import type { UserDto } from '../types/api';

interface AuthContextValue {
  user: UserDto | null;
  isLoading: boolean;
  serverStatusError: string | null;
  isMaintenance: boolean;
  retrySessionCheck: () => Promise<void>;
  biometricStatus: BiometricStatusDto;
  refreshBiometricStatus: () => Promise<void>;
  login: (username: string, password: string) => Promise<UserDto>;
  loginWithBiometric: () => Promise<UserDto>;
  lockSession: () => Promise<void>;
  logout: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function isTransientServerFailure(err: unknown): err is ApiClientError {
  return (
    err instanceof ApiClientError &&
    (err.status === 502 || err.status === 503 || err.status === 504 || err.isNetworkError || err.isMaintenance)
  );
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<UserDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [serverStatusError, setServerStatusError] = useState<string | null>(null);
  const [isMaintenance, setIsMaintenance] = useState(false);
  const [biometricStatus, setBiometricStatus] = useState<BiometricStatusDto>({ enrolled: false });
  const mountedRef = useRef(true);

  const refreshBiometricStatus = useCallback(async () => {
    try {
      const status = await bffApi.getBiometricStatus();
      if (mountedRef.current) setBiometricStatus(status);
    } catch {
      if (mountedRef.current) setBiometricStatus({ enrolled: false });
    }
  }, []);

  const checkSession = useCallback(async () => {
    setIsLoading(true);
    try {
      const [meResult, bioResult] = await Promise.allSettled([
        bffApi.getMe(),
        bffApi.getBiometricStatus(),
      ]);
      if (!mountedRef.current) return;

      setBiometricStatus(bioResult.status === 'fulfilled' ? bioResult.value : { enrolled: false });

      if (meResult.status === 'fulfilled') {
        setUser(meResult.value);
        setServerStatusError(null);
        setIsMaintenance(false);
      } else if (isTransientServerFailure(meResult.reason)) {
        setUser(null);
        setIsMaintenance(Boolean(meResult.reason.isMaintenance));
        setServerStatusError(
          meResult.reason.message ||
            'Máy chủ đang khởi động lại hoặc tạm thời chưa sẵn sàng. Vui lòng thử lại sau vài giây.',
        );
      } else {
        setUser(null);
        setServerStatusError(null);
        setIsMaintenance(false);
      }
    } finally {
      if (mountedRef.current) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void checkSession();
    return () => {
      mountedRef.current = false;
    };
  }, [checkSession]);

  const login = useCallback(
    async (username: string, password: string) => {
      queryClient.clear();
      const loggedInUser = await bffApi.login(username, password);
      setUser(loggedInUser);
      setServerStatusError(null);
      setIsMaintenance(false);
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
    setServerStatusError(null);
    setIsMaintenance(false);
    await refreshBiometricStatus();
    return verifiedUser;
  }, [queryClient, refreshBiometricStatus]);

  const lockSession = useCallback(async () => {
    try {
      await bffApi.lockSession();
    } finally {
      queryClient.clear();
      setUser(null);
      setServerStatusError(null);
      setIsMaintenance(false);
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
      setServerStatusError(null);
      setIsMaintenance(false);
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
      serverStatusError,
      isMaintenance,
      retrySessionCheck: checkSession,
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
      serverStatusError,
      isMaintenance,
      checkSession,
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
