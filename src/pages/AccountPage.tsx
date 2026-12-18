import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BottomNav } from '../components/BottomNav';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { ApiClientError, bffApi } from '../lib/apiClient';
import {
  checkBiometricCapability,
  createPlatformBiometricCredential,
  formatWebAuthnError,
  type BiometricCapability,
} from '../lib/webauthn';
import { PERMISSIONS } from '../types/api';

export function AccountPage() {
  const { user, biometricStatus, refreshBiometricStatus, lockSession, logout, hasPermission } =
    useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);
  const [locking, setLocking] = useState(false);
  const [bioBusy, setBioBusy] = useState(false);
  const [bioMessage, setBioMessage] = useState<{ type: 'success' | 'danger'; text: string } | null>(
    null,
  );
  const [capability, setCapability] = useState<BiometricCapability>({ supported: false });
  const [pwSheetOpen, setPwSheetOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMessage, setPwMessage] = useState<{ type: 'success' | 'danger'; text: string } | null>(
    null,
  );

  useEffect(() => {
    checkBiometricCapability().then(setCapability);
  }, []);

  const handleEnableBiometric = async () => {
    setBioMessage(null);
    setBioBusy(true);
    try {
      const options = await bffApi.getBiometricRegisterOptions();
      const attestation = await createPlatformBiometricCredential(options);
      await bffApi.verifyBiometricRegister(attestation);
      await refreshBiometricStatus();
      setBioMessage({
        type: 'success',
        text: 'Đã bật đăng nhập bằng Vân tay / Face ID trên thiết bị này.',
      });
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : formatWebAuthnError(err);
      setBioMessage({ type: 'danger', text: msg });
    } finally {
      setBioBusy(false);
    }
  };

  const handleDisableBiometric = async () => {
    setBioMessage(null);
    setBioBusy(true);
    try {
      await bffApi.disableBiometric();
      await refreshBiometricStatus();
      setBioMessage({
        type: 'success',
        text: 'Đã tắt Vân tay / Face ID trên thiết bị này.',
      });
    } catch (err) {
      setBioMessage({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể tắt sinh trắc học.',
      });
    } finally {
      setBioBusy(false);
    }
  };

  const handleLock = async () => {
    setLocking(true);
    try {
      await lockSession();
      navigate('/login', { replace: true });
    } finally {
      setLocking(false);
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  const pwRules = {
    length: newPassword.length >= 12,
    upper: /[A-Z]/.test(newPassword),
    lower: /[a-z]/.test(newPassword),
    digit: /\d/.test(newPassword),
    special: /[^A-Za-z0-9]/.test(newPassword),
    noSpace: newPassword.length > 0 && newPassword === newPassword.trim(),
    match: newPassword.length > 0 && newPassword === confirmPassword,
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMessage(null);
    if (!currentPassword || !newPassword) {
      setPwMessage({ type: 'danger', text: 'Vui lòng nhập mật khẩu hiện tại và mật khẩu mới.' });
      return;
    }
    if (!pwRules.length) {
      setPwMessage({ type: 'danger', text: 'Mật khẩu mới phải có ít nhất 12 ký tự.' });
      return;
    }
    if (!pwRules.noSpace) {
      setPwMessage({
        type: 'danger',
        text: 'Mật khẩu mới không được có khoảng trắng ở đầu hoặc cuối.',
      });
      return;
    }
    if (!pwRules.upper || !pwRules.lower || !pwRules.digit || !pwRules.special) {
      setPwMessage({
        type: 'danger',
        text: 'Mật khẩu mới cần có đủ chữ HOA, chữ thường, chữ số và ký tự đặc biệt.',
      });
      return;
    }
    if (newPassword === currentPassword) {
      setPwMessage({ type: 'danger', text: 'Mật khẩu mới phải khác mật khẩu hiện tại.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwMessage({ type: 'danger', text: 'Mật khẩu xác nhận không khớp.' });
      return;
    }
    setPwBusy(true);
    try {
      const msg = await bffApi.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwMessage({ type: 'success', text: msg });
    } catch (err) {
      setPwMessage({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Đổi mật khẩu thất bại.',
      });
    } finally {
      setPwBusy(false);
    }
  };

  if (!user) return null;

  const keyChecks = [
    { label: 'Xem danh sách học viên', ok: hasPermission(PERMISSIONS.EdTechCustomersView) },
    { label: 'Ghi danh & sửa học viên', ok: hasPermission(PERMISSIONS.CscaStudentsManage) },
    { label: 'Xem & tạo lớp CSCA', ok: hasPermission(PERMISSIONS.CscaClassesManage) },
    { label: 'Quản lý nhân sự & giáo viên', ok: hasPermission(PERMISSIONS.EmployeesManage) },
    { label: 'Xem & duyệt bảng lương HR', ok: hasPermission(PERMISSIONS.PayrollViewAll) },
    { label: 'Xem phiếu lương cá nhân', ok: hasPermission(PERMISSIONS.PayrollViewPersonal) },
    { label: 'Tạo khóa học EdTech', ok: hasPermission(PERMISSIONS.CoursesManage) },
    { label: 'Thu/hoàn công nợ tài chính', ok: hasPermission(PERMISSIONS.FinanceTransactionsManage) },
  ];

  const registeredAtText = biometricStatus.registeredAt
    ? new Date(biometricStatus.registeredAt).toLocaleString('vi-VN')
    : null;

  return (
    <>
      <header className="app-topbar">
        <div className="app-topbar__title-wrap">
          <div className="eyebrow">MOLY · TÀI KHOẢN</div>
          <h1 className="app-topbar__title">Phiên làm việc</h1>
        </div>
      </header>

      <main className="page-content">
        <section className="card">
          <div className="kv-row">
            <span className="kv-row__label">Họ tên</span>
            <span className="kv-row__value">{user.fullName}</span>
          </div>
          <div className="kv-row">
            <span className="kv-row__label">Tài khoản</span>
            <span className="kv-row__value">{user.username}</span>
          </div>
          <div className="kv-row">
            <span className="kv-row__label">Công ty</span>
            <span className="kv-row__value">{user.companyName}</span>
          </div>
          {user.defaultBusinessUnitCode && (
            <div className="kv-row">
              <span className="kv-row__label">Đơn vị mặc định</span>
              <span className="kv-row__value">{user.defaultBusinessUnitCode}</span>
            </div>
          )}
          <div className="kv-row">
            <span className="kv-row__label">Vai trò</span>
            <span className="kv-row__value">{user.roles.join(', ') || '—'}</span>
          </div>
        </section>

        {/* DISPLAY THEME (LIGHT / DARK MODE) */}
        <section className="card" style={{ gap: 10 }}>
          <div className="card-heading">
            <h2 className="card-title">Giao diện hiển thị</h2>
            <span className="pill pill--soft">{theme === 'dark' ? 'Chế độ Tối' : 'Chế độ Sáng'}</span>
          </div>
          <div className="row-2">
            <button
              type="button"
              className={`chip chip--tile ${theme === 'light' ? 'chip--active' : ''}`}
              onClick={() => setTheme('light')}
            >
              ☀️ Giao diện Sáng
            </button>
            <button
              type="button"
              className={`chip chip--tile ${theme === 'dark' ? 'chip--active' : ''}`}
              onClick={() => setTheme('dark')}
            >
              🌙 Giao diện Tối
            </button>
          </div>
        </section>

        {/* BIOMETRIC SECURITY SECTION */}
        <section className="card">
          <div className="card-heading">
            <h2 className="card-title">Vân tay / Face ID (WebAuthn)</h2>
            <span className={`pill ${biometricStatus.enrolled ? 'pill--success' : 'pill--muted'}`}>
              {biometricStatus.enrolled ? 'Đang bật' : 'Chưa bật'}
            </span>
          </div>

          <p className="student-card__meta" style={{ margin: 0 }}>
            Xác thực sinh trắc học chuẩn WebAuthn trực tiếp qua thiết bị (Face ID, Touch ID, vân
            tay Android hoặc Windows Hello). Khóa và token chỉ lưu mã hóa trong cookie HttpOnly phía
            BFF, không lưu localStorage.
          </p>

          {bioMessage && (
            <div
              className={`alert ${bioMessage.type === 'success' ? 'alert--success' : 'alert--danger'}`}
              role="status"
            >
              {bioMessage.text}
            </div>
          )}

          {!capability.supported ? (
            <div className="alert alert--warning">{capability.reason}</div>
          ) : biometricStatus.enrolled ? (
            <>
              {registeredAtText && (
                <div className="student-card__meta">Kích hoạt lúc: {registeredAtText}</div>
              )}
              <div className="row-2">
                <button
                  type="button"
                  className="btn btn--neutral btn--sm"
                  disabled={bioBusy}
                  onClick={handleEnableBiometric}
                >
                  Đăng ký lại
                </button>
                <button
                  type="button"
                  className="btn btn--danger btn--sm"
                  disabled={bioBusy}
                  onClick={handleDisableBiometric}
                >
                  {bioBusy ? 'Đang xử lý...' : 'Tắt sinh trắc học'}
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              className="btn btn--primary btn--full"
              disabled={bioBusy}
              onClick={handleEnableBiometric}
            >
              {bioBusy ? 'Đang chờ xác thực thiết bị...' : 'Bật đăng nhập bằng Vân tay / Face ID'}
            </button>
          )}
        </section>

        {/* PASSWORD & SYSTEM TOOLS */}
        <section className="card" style={{ gap: 10 }}>
          <h2 className="card-title">Bảo mật & tiện ích hệ thống</h2>
          <button
            type="button"
            className="btn btn--secondary btn--full"
            onClick={() => {
              setPwMessage(null);
              setPwSheetOpen(true);
            }}
          >
            Đổi mật khẩu đăng nhập
          </button>
          {(hasPermission(PERMISSIONS.SystemSyncView) ||
            hasPermission(PERMISSIONS.DeadLettersManage)) && (
            <button
              type="button"
              className="btn btn--neutral btn--full"
              onClick={() => navigate('/system-sync')}
            >
              Mở trung tâm đồng bộ LMS & Dead Letter
            </button>
          )}
        </section>

        <section className="card">
          <h2 className="card-title">Quyền hiện tại (từ /auth/me)</h2>
          {keyChecks.map((item) => (
            <div key={item.label} className="kv-row">
              <span className="kv-row__label">{item.label}</span>
              <span className={`pill ${item.ok ? 'pill--success' : 'pill--muted'}`}>
                {item.ok ? 'Được phép' : 'Chỉ xem / Ẩn'}
              </span>
            </div>
          ))}
        </section>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {biometricStatus.enrolled && (
            <button
              type="button"
              className="btn btn--neutral btn--full"
              onClick={handleLock}
              disabled={locking || loggingOut}
            >
              {locking ? 'Đang khóa phiên...' : 'Khóa nhanh phiên (giữ Vân tay / Face ID)'}
            </button>
          )}
          <button
            type="button"
            className="btn btn--danger btn--full"
            onClick={handleLogout}
            disabled={loggingOut || locking}
          >
            {loggingOut ? 'Đang đăng xuất...' : 'Đăng xuất hoàn toàn'}
          </button>
        </div>
      </main>

      {pwSheetOpen && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Đổi mật khẩu">
          <div className="sheet">
            <div className="sheet__handle" />
            <div className="header-row">
              <h2 className="sheet__title" style={{ margin: 0 }}>
                Đổi mật khẩu
              </h2>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setPwSheetOpen(false)}
              >
                Đóng
              </button>
            </div>
            {pwMessage && (
              <div className={`alert alert--${pwMessage.type}`} role="status">
                {pwMessage.text}
              </div>
            )}
            <form
              onSubmit={handleChangePassword}
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <label className="field">
                <span className="field__label">Mật khẩu hiện tại *</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    type={showCurrentPw ? 'text' : 'password'}
                    className="field__input"
                    style={{ flex: 1 }}
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn--neutral btn--sm"
                    onClick={() => setShowCurrentPw((v) => !v)}
                  >
                    {showCurrentPw ? 'Ẩn' : 'Hiện'}
                  </button>
                </div>
              </label>
              <label className="field">
                <span className="field__label">Mật khẩu mới (tối thiểu 12 ký tự) *</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    type={showNewPw ? 'text' : 'password'}
                    className="field__input"
                    style={{ flex: 1 }}
                    autoComplete="new-password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn--neutral btn--sm"
                    onClick={() => setShowNewPw((v) => !v)}
                  >
                    {showNewPw ? 'Ẩn' : 'Hiện'}
                  </button>
                </div>
              </label>
              <label className="field">
                <span className="field__label">Nhập lại mật khẩu mới *</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    type={showConfirmPw ? 'text' : 'password'}
                    className="field__input"
                    style={{ flex: 1 }}
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn--neutral btn--sm"
                    onClick={() => setShowConfirmPw((v) => !v)}
                  >
                    {showConfirmPw ? 'Ẩn' : 'Hiện'}
                  </button>
                </div>
              </label>
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'var(--bg-subtle, rgba(148,163,184,0.1))',
                  fontSize: 12,
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '4px 10px',
                }}
              >
                <span style={{ color: pwRules.length ? '#10B981' : 'var(--text-muted)' }}>
                  {pwRules.length ? '✓' : '○'} Tối thiểu 12 ký tự ({newPassword.length}/12)
                </span>
                <span style={{ color: pwRules.upper ? '#10B981' : 'var(--text-muted)' }}>
                  {pwRules.upper ? '✓' : '○'} Chữ HOA (A–Z)
                </span>
                <span style={{ color: pwRules.lower ? '#10B981' : 'var(--text-muted)' }}>
                  {pwRules.lower ? '✓' : '○'} Chữ thường (a–z)
                </span>
                <span style={{ color: pwRules.digit ? '#10B981' : 'var(--text-muted)' }}>
                  {pwRules.digit ? '✓' : '○'} Chữ số (0–9)
                </span>
                <span style={{ color: pwRules.special ? '#10B981' : 'var(--text-muted)' }}>
                  {pwRules.special ? '✓' : '○'} Ký tự đặc biệt (@#$%...)
                </span>
                <span style={{ color: pwRules.match ? '#10B981' : 'var(--text-muted)' }}>
                  {pwRules.match ? '✓' : '○'} Khớp xác nhận mật khẩu
                </span>
              </div>
              <p className="student-card__meta" style={{ margin: 0 }}>
                Sau khi đổi mật khẩu, phiên hiện tại trên thiết bị này sẽ được làm mới tự động và
                các thiết bị đăng nhập cũ khác sẽ bị đăng xuất.
              </p>
              <button type="submit" className="btn btn--primary btn--full" disabled={pwBusy}>
                {pwBusy ? 'Đang cập nhật...' : 'Xác nhận đổi mật khẩu'}
              </button>
            </form>
          </div>
        </div>
      )}

      <BottomNav />
    </>
  );
}
