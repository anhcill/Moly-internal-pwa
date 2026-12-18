import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ApiClientError, bffApi } from '../lib/apiClient';
import {
  checkBiometricCapability,
  formatWebAuthnError,
  type BiometricCapability,
} from '../lib/webauthn';

export function LoginPage() {
  const {
    login,
    loginWithBiometric,
    biometricStatus,
    refreshBiometricStatus,
    serverStatusError,
    isMaintenance,
    retrySessionCheck,
  } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [bioSubmitting, setBioSubmitting] = useState(false);
  const [capability, setCapability] = useState<BiometricCapability>({ supported: false });
  const [error, setError] = useState<string | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotIdentity, setForgotIdentity] = useState('');
  const [forgotPhone, setForgotPhone] = useState('');
  const [forgotNote, setForgotNote] = useState('');
  const [forgotBusy, setForgotBusy] = useState(false);
  const [forgotMsg, setForgotMsg] = useState<{ type: 'success' | 'danger'; text: string } | null>(
    null,
  );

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

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotMsg(null);
    if (!forgotIdentity.trim()) {
      setForgotMsg({ type: 'danger', text: 'Vui lòng nhập tên đăng nhập hoặc email.' });
      return;
    }
    setForgotBusy(true);
    try {
      const msg = await bffApi.forgotPassword({
        usernameOrEmail: forgotIdentity.trim(),
        phoneNumber: forgotPhone.trim() || null,
        note: forgotNote.trim() || null,
      });
      setForgotMsg({ type: 'success', text: msg });
      setForgotNote('');
    } catch (err) {
      setForgotMsg({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể gửi yêu cầu cấp lại mật khẩu.',
      });
    } finally {
      setForgotBusy(false);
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

        {serverStatusError && (
          <section className="card" style={{ padding: 14, gap: 10 }} role="alert">
            <div style={{ fontWeight: 700, fontSize: 14 }}>
              {isMaintenance ? 'Hệ thống đang bảo trì' : 'Máy chủ đang khởi động lại'}
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{serverStatusError}</div>
            <button
              type="button"
              className="btn btn--secondary btn--full"
              onClick={() => void retrySessionCheck()}
            >
              Thử kết nối lại
            </button>
          </section>
        )}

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

          <button
            type="button"
            className="text-link-btn"
            style={{ alignSelf: 'center', marginTop: 2 }}
            onClick={() => {
              setForgotIdentity(username);
              setForgotMsg(null);
              setForgotOpen(true);
            }}
          >
            Quên mật khẩu? Gửi yêu cầu cấp lại
          </button>
        </form>
      </div>

      <footer className="login-footer-note">
        MOLY Internal PWA · Xác thực WebAuthn &amp; cookie HttpOnly
      </footer>

      {forgotOpen && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Quên mật khẩu">
          <div className="sheet">
            <div className="sheet__handle" aria-hidden="true" />
            <div className="header-row">
              <h2 className="sheet__title" style={{ margin: 0 }}>
                Yêu cầu cấp lại mật khẩu
              </h2>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setForgotOpen(false)}
              >
                Đóng
              </button>
            </div>
            <p className="card__hint" style={{ margin: 0 }}>
              Yêu cầu sẽ được gửi tới Quản trị viên Tổng công ty để xác minh và cấp lại mật khẩu mới.
            </p>
            {forgotMsg && (
              <div className={`alert alert--${forgotMsg.type}`} role="status">
                {forgotMsg.text}
              </div>
            )}
            <form
              onSubmit={handleForgotSubmit}
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <label className="field">
                <span className="field__label">Tên đăng nhập hoặc email *</span>
                <input
                  className="field__input"
                  required
                  autoCapitalize="none"
                  value={forgotIdentity}
                  onChange={(e) => setForgotIdentity(e.target.value)}
                  placeholder="Nhập tài khoản hoặc email"
                />
              </label>
              <label className="field">
                <span className="field__label">Số điện thoại liên hệ</span>
                <input
                  className="field__input"
                  type="tel"
                  value={forgotPhone}
                  onChange={(e) => setForgotPhone(e.target.value)}
                  placeholder="SĐT để Admin liên hệ lại"
                />
              </label>
              <label className="field">
                <span className="field__label">Ghi chú (tùy chọn)</span>
                <input
                  className="field__input"
                  value={forgotNote}
                  onChange={(e) => setForgotNote(e.target.value)}
                  placeholder="VD: Quên mật khẩu trên điện thoại"
                />
              </label>
              <button type="submit" className="btn btn--primary btn--full" disabled={forgotBusy}>
                {forgotBusy ? 'Đang gửi...' : 'Gửi yêu cầu cấp lại'}
              </button>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
