import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../lib/apiClient';
import {
  checkBiometricCapability,
  formatWebAuthnError,
  type BiometricCapability,
} from '../lib/webauthn';

export function LoginPage() {
  const { login, loginWithBiometric, biometricStatus, refreshBiometricStatus } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [bioSubmitting, setBioSubmitting] = useState(false);
  const [capability, setCapability] = useState<BiometricCapability>({ supported: false });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    checkBiometricCapability().then(setCapability);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError('Vui lòng nhập tài khoản và mật khẩu.');
      return;
    }

    setSubmitting(true);
    try {
      await login(username.trim(), password);
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Đăng nhập không thành công. Vui lòng thử lại.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleBiometricLogin = async () => {
    setError(null);
    setBioSubmitting(true);
    try {
      await loginWithBiometric();
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
        if (err.status === 401 || err.status === 404) {
          await refreshBiometricStatus();
        }
      } else {
        setError(formatWebAuthnError(err));
      }
    } finally {
      setBioSubmitting(false);
    }
  };

  return (
    <main className="login-screen">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <header className="login-hero">
          <div className="login-brand-icon" aria-hidden="true">
            <img src="/icons/icon-192.png" alt="" width={36} height={36} />
          </div>
          <div>
            <div className="eyebrow">MOLY · QUẢN LÝ DI ĐỘNG</div>
            <h1 className="page-title" style={{ marginTop: 4 }}>
              Đăng nhập
            </h1>
            <p className="page-subtitle">
              Dùng tài khoản InternalManagement để quản lý học viên và ghi danh.
            </p>
          </div>
        </header>

        {biometricStatus.enrolled && capability.supported && (
          <section className="card" style={{ padding: 16, gap: 12, background: '#f8fcff' }}>
            <div className="header-row">
              <div>
                <div className="eyebrow">MỞ KHÓA NHANH</div>
                <div style={{ fontWeight: 700, fontSize: 15, marginTop: 2 }}>
                  {biometricStatus.fullName || biometricStatus.username}
                </div>
              </div>
              <span className="pill pill--success">Đã bật</span>
            </div>

            <button
              type="button"
              className="btn btn--primary btn--full"
              disabled={bioSubmitting || submitting}
              onClick={handleBiometricLogin}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M7 3H5a2 2 0 0 0-2 2v2M17 3h2a2 2 0 0 1 2 2v2M7 21H5a2 2 0 0 1-2-2v-2M17 21h2a2 2 0 0 0 2-2v-2"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <path
                  d="M9 10v1M15 10v1M12 10v3h-1M9 15.5c.9.9 2 1.3 3 1.3s2.1-.4 3-1.3"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>{bioSubmitting ? 'Đang xác thực...' : 'Đăng nhập bằng Vân tay / Face ID'}</span>
            </button>
          </section>
        )}

        <form className="card" onSubmit={handleSubmit} style={{ padding: 18, gap: 14 }}>
          {error && (
            <div className="alert alert--danger" role="alert">
              {error}
            </div>
          )}

          <label className="field">
            <span className="field__label">Tên đăng nhập</span>
            <input
              className="field__input"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Nhập tên đăng nhập"
              required
            />
          </label>

          <label className="field">
            <span className="field__label">Mật khẩu</span>
            <div className="password-wrap">
              <input
                className="field__input"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Nhập mật khẩu"
                required
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? 'Ẩn' : 'Hiện'}
              </button>
            </div>
          </label>

          <button
            type="submit"
            className={`btn ${biometricStatus.enrolled && capability.supported ? 'btn--neutral' : 'btn--primary'} btn--full`}
            disabled={submitting || bioSubmitting}
          >
            {submitting ? 'Đang đăng nhập...' : 'Đăng nhập bằng mật khẩu'}
          </button>
        </form>
      </div>

      <footer className="login-footer-note">
        MOLY Internal PWA · Xác thực WebAuthn & cookie HttpOnly
      </footer>
    </main>
  );
}
