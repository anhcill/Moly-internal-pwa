import { useDeferredValue, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BottomNav } from '../components/BottomNav';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { bffApi } from '../lib/apiClient';
import { formatVnd } from '../lib/tuition';
import { PaymentStatus, PERMISSIONS, type CscaStudentDirectoryDto } from '../types/api';

type FilterTab = 'all' | 'debt' | 'paid' | 'pending' | 'trial' | 'cancelled';

const FILTER_TABS: readonly { key: FilterTab; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'debt', label: 'Còn nợ' },
  { key: 'paid', label: 'Đã đóng' },
  { key: 'pending', label: 'Chưa đóng' },
  { key: 'trial', label: 'Học thử' },
  { key: 'cancelled', label: 'Đã hủy' },
];

function formatShortDate(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

export function StudentsPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const canEnroll = hasPermission(PERMISSIONS.CscaStudentsManage);

  const [searchInput, setSearchInput] = useState('');
  const deferredSearch = useDeferredValue(searchInput.trim());
  const [filter, setFilter] = useState<FilterTab>('all');
  const [visibleCount, setVisibleCount] = useState(30);

  const studentsQuery = useQuery({
    queryKey: ['csca-students', deferredSearch],
    queryFn: () => bffApi.getStudents(deferredSearch || undefined),
    staleTime: 20_000,
  });

  const filteredStudents = useMemo(() => {
    const items = studentsQuery.data ?? [];
    return items.filter((s) => {
      switch (filter) {
        case 'debt':
          return !s.isTrial && s.debtAmount > 0 && s.paymentStatus !== PaymentStatus.Cancelled;
        case 'paid':
          return !s.isTrial && s.paymentStatus === PaymentStatus.Paid;
        case 'pending':
          return !s.isTrial && s.paymentStatus === PaymentStatus.Pending;
        case 'trial':
          return s.isTrial;
        case 'cancelled':
          return s.paymentStatus === PaymentStatus.Cancelled || s.paymentStatus === PaymentStatus.Refunded;
        default:
          return true;
      }
    });
  }, [studentsQuery.data, filter]);

  const visibleStudents = filteredStudents.slice(0, visibleCount);

  const handleOpenStudent = (student: CscaStudentDirectoryDto) => {
    navigate(`/students/${student.classId}/${student.id}`, {
      state: { student },
    });
  };

  const handleEnrollAnotherClass = (
    e: React.MouseEvent,
    student: CscaStudentDirectoryDto,
  ) => {
    e.stopPropagation();
    navigate('/students/new', {
      state: { prefillStudent: student },
    });
  };

  return (
    <>
      <header className="app-topbar">
        <div className="app-topbar__title-wrap">
          <div className="eyebrow">MOLY · CSCA</div>
          <div className="title-with-count">
            <h1 className="app-topbar__title">Học viên</h1>
            <span className="pill pill--soft">{filteredStudents.length}</span>
          </div>
        </div>

        {canEnroll && (
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => navigate('/students/new')}
          >
            + Thêm
          </button>
        )}
      </header>

      <main className="page-content">

        <div className="search-box">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="11" cy="11" r="7" stroke="#526B7A" strokeWidth="2" />
            <path d="m20 20-3.5-3.5" stroke="#526B7A" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setVisibleCount(30);
            }}
            placeholder="Tìm tên, mã CSCA, SĐT, email hoặc mã lớp..."
            aria-label="Tìm học viên"
          />
          {searchInput && (
            <button
              type="button"
              className="text-link-btn"
              onClick={() => setSearchInput('')}
              aria-label="Xóa từ khóa tìm kiếm"
            >
              Xóa
            </button>
          )}
        </div>

        <div className="chip-row" role="tablist" aria-label="Lọc trạng thái học viên">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={filter === tab.key}
              className={`chip ${filter === tab.key ? 'chip--active' : ''}`}
              onClick={() => {
                setFilter(tab.key);
                setVisibleCount(30);
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {studentsQuery.isLoading && (
          <div className="card empty-state">Đang tải danh sách học viên...</div>
        )}

        {studentsQuery.isError && (
          <div className="alert alert--danger" role="alert">
            <span>
              {studentsQuery.error instanceof Error
                ? studentsQuery.error.message
                : 'Không thể tải danh sách học viên.'}
            </span>
            <button
              type="button"
              className="btn btn--neutral btn--sm"
              onClick={() => studentsQuery.refetch()}
            >
              Thử lại
            </button>
          </div>
        )}

        {!studentsQuery.isLoading && !studentsQuery.isError && filteredStudents.length === 0 && (
          <div className="card empty-state">
            <div style={{ fontWeight: 600, color: 'var(--moly-text)' }}>Không có học viên phù hợp</div>
            <div style={{ marginTop: 4, fontSize: 12.5 }}>
              Thử đổi bộ lọc hoặc bấm &ldquo;+ Thêm&rdquo; để ghi danh mới.
            </div>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {visibleStudents.map((s) => {
            const dueStr = formatShortDate(s.debtDueDate);
            const hasDebt = !s.isTrial && s.debtAmount > 0;
            const moneyColor = s.isTrial
              ? 'var(--moly-muted)'
              : hasDebt
                ? s.paymentStatus === PaymentStatus.Pending
                  ? 'var(--moly-danger)'
                  : 'var(--moly-warning)'
                : 'var(--moly-success)';

            return (
              <div
                key={s.id}
                role="button"
                tabIndex={0}
                className="student-card"
                onClick={() => handleOpenStudent(s)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleOpenStudent(s);
                  }
                }}
              >
                <div className="student-card__top">
                  <span className="student-card__name">{s.studentName}</span>
                  <StatusBadge status={s.paymentStatus} isTrial={s.isTrial} />
                </div>

                <div className="student-card__meta">
                  {s.studentCode || 'Chưa có mã'} · {s.classCode}
                  {s.className ? ` · ${s.className}` : ''}
                </div>

                <div className="student-card__bottom">
                  <span className="student-card__meta">
                    {s.isTrial
                      ? 'Lớp học thử miễn phí'
                      : hasDebt
                        ? `Đã đóng ${formatVnd(s.paidAmount)}${dueStr ? ` · Hẹn ${dueStr}` : ''}`
                        : `Phải thu ${formatVnd(s.payableAmount)}`}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="student-card__money" style={{ color: moneyColor }}>
                      {s.isTrial
                        ? '0 ₫'
                        : hasDebt
                          ? `Nợ ${formatVnd(s.debtAmount)}`
                          : formatVnd(s.paidAmount)}
                    </span>
                    {canEnroll && (
                      <button
                        type="button"
                        className="chip chip--sm chip--preset-active"
                        style={{ minHeight: 28, padding: '3px 9px', fontSize: 11.5 }}
                        onClick={(e) => handleEnrollAnotherClass(e, s)}
                      >
                        + Lớp
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {filteredStudents.length > visibleCount && (
          <button
            type="button"
            className="btn btn--neutral btn--full"
            onClick={() => setVisibleCount((c) => c + 30)}
          >
            Xem thêm ({filteredStudents.length - visibleCount} hồ sơ)
          </button>
        )}
      </main>
      <BottomNav />
    </>
  );
}
