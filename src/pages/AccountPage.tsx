import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BottomNav } from '../components/BottomNav';
import { useAuth } from '../context/AuthContext';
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
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);
  const [locking, setLocking] = useState(false);
  const [bioBusy, setBioBusy] = useState(false);
  const [bioMessage, setBioMessage] = useState<{ type: 'success' | 'danger'; text: string } | null>(
    null,
  );
  const [capability, setCapability] = useState<BiometricCapability>({ supported: false });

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

  if (!user) return null;

  const keyChecks = [
    { label: 'Xem danh sách học viên', ok: hasPermission(PERMISSIONS.EdTechCustomersView) },
    { label: 'Ghi danh & sửa học viên', ok: hasPermission(PERMISSIONS.CscaStudentsManage) },
    { label: 'Xem & tạo lớp CSCA', ok: hasPermission(PERMISSIONS.CscaClassesManage) },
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
      <BottomNav />
    </>
  );
}
