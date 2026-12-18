import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BottomNav } from '../components/BottomNav';
import { useAuth } from '../context/AuthContext';
import { bffApi } from '../lib/apiClient';
import { formatVnd } from '../lib/tuition';
import { PERMISSIONS } from '../types/api';

type SelfTab = 'payslips' | 'requests' | 'approvals';

const LEAVE_LABELS: Record<string, string> = {
  Annual: 'Nghỉ phép năm',
  Sick: 'Nghỉ ốm',
  Unpaid: 'Nghỉ không lương',
  Maternity: 'Thai sản',
};

const STATUS_LABELS: Record<string, string> = {
  Pending: 'Chờ duyệt',
  Approved: 'Đã duyệt',
  Rejected: 'Từ chối',
};

export default function SelfServicePage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const canApprove = hasPermission(PERMISSIONS.EmployeesManage);

  const [tab, setTab] = useState<SelfTab>('payslips');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Bank form
  const [bankName, setBankName] = useState('');
  const [bankAcc, setBankAcc] = useState('');
  const [bankHolder, setBankHolder] = useState('');

  // Leave form
  const todayIso = new Date().toISOString().slice(0, 10);
  const [leaveType, setLeaveType] = useState('Annual');
  const [startDate, setStartDate] = useState(todayIso);
  const [endDate, setEndDate] = useState(todayIso);
  const [leaveDays, setLeaveDays] = useState('1');
  const [leaveReason, setLeaveReason] = useState('');

  // OT form
  const [otDate, setOtDate] = useState(todayIso);
  const [otHours, setOtHours] = useState('2');
  const [otMult, setOtMult] = useState('1.5');
  const [otReason, setOtReason] = useState('');

  const profileQuery = useQuery({
    queryKey: ['me-profile'],
    queryFn: () => bffApi.getMyProfile(),
  });

  useEffect(() => {
    if (profileQuery.data) {
      setBankName(profileQuery.data.bankName ?? '');
      setBankAcc(profileQuery.data.bankAccountNumber ?? '');
      setBankHolder(profileQuery.data.bankAccountHolder ?? '');
    }
  }, [profileQuery.data]);

  const payslipsQuery = useQuery({
    queryKey: ['me-self-payslips'],
    queryFn: () => bffApi.getMySelfPayslips(),
    enabled: tab === 'payslips',
  });

  const myLeavesQuery = useQuery({
    queryKey: ['me-leaves'],
    queryFn: () => bffApi.getMyLeaveRequests(),
    enabled: tab === 'requests',
  });

  const myOtQuery = useQuery({
    queryKey: ['me-ot'],
    queryFn: () => bffApi.getMyOvertimeRequests(),
    enabled: tab === 'requests',
  });

  const pendingLeavesQuery = useQuery({
    queryKey: ['hr-pending-leaves'],
    queryFn: () => bffApi.getPendingLeaveRequests(),
    enabled: tab === 'approvals' && canApprove,
  });

  const pendingOtQuery = useQuery({
    queryKey: ['hr-pending-ot'],
    queryFn: () => bffApi.getPendingOvertimeRequests(),
    enabled: tab === 'approvals' && canApprove,
  });

  const bankMutation = useMutation({
    mutationFn: () =>
      bffApi.updateMyBankDetails({
        bankName: bankName.trim() || null,
        bankAccountNumber: bankAcc.trim() || null,
        bankAccountHolder: bankHolder.trim() || null,
      }),
    onSuccess: () => {
      setFeedback('Đã cập nhật STK nhận lương thành công.');
      void qc.invalidateQueries({ queryKey: ['me-profile'] });
    },
    onError: (err: Error) => setFeedback(err.message),
  });

  const submitLeaveMutation = useMutation({
    mutationFn: () =>
      bffApi.submitMyLeaveRequest({
        leaveType,
        startDate,
        endDate,
        totalDays: Number(leaveDays) || 1,
        reason: leaveReason.trim(),
      }),
    onSuccess: () => {
      setLeaveReason('');
      setFeedback('Đã gửi đơn xin nghỉ phép.');
      void qc.invalidateQueries({ queryKey: ['me-leaves'] });
    },
    onError: (err: Error) => setFeedback(err.message),
  });

  const submitOtMutation = useMutation({
    mutationFn: () =>
      bffApi.submitMyOvertimeRequest({
        workDate: otDate,
        hours: Number(otHours) || 1,
        multiplier: Number(otMult) || 1.5,
        reason: otReason.trim(),
      }),
    onSuccess: () => {
      setOtReason('');
      setFeedback('Đã gửi đơn đăng ký tăng ca (OT).');
      void qc.invalidateQueries({ queryKey: ['me-ot'] });
    },
    onError: (err: Error) => setFeedback(err.message),
  });

  const approveLeaveMutation = useMutation({
    mutationFn: (id: string) => bffApi.approveLeaveRequest(id),
    onSuccess: () => {
      setFeedback('Đã duyệt đơn nghỉ phép & đồng bộ chấm công.');
      void qc.invalidateQueries({ queryKey: ['hr-pending-leaves'] });
    },
    onError: (err: Error) => setFeedback(err.message),
  });

  const rejectLeaveMutation = useMutation({
    mutationFn: (id: string) => bffApi.rejectLeaveRequest(id, 'Quản lý từ chối trên mobile'),
    onSuccess: () => {
      setFeedback('Đã từ chối đơn nghỉ phép.');
      void qc.invalidateQueries({ queryKey: ['hr-pending-leaves'] });
    },
    onError: (err: Error) => setFeedback(err.message),
  });

  const approveOtMutation = useMutation({
    mutationFn: (id: string) => bffApi.approveOvertimeRequest(id),
    onSuccess: () => {
      setFeedback('Đã duyệt tăng ca (OT).');
      void qc.invalidateQueries({ queryKey: ['hr-pending-ot'] });
    },
    onError: (err: Error) => setFeedback(err.message),
  });

  const rejectOtMutation = useMutation({
    mutationFn: (id: string) => bffApi.rejectOvertimeRequest(id, 'Quản lý từ chối trên mobile'),
    onSuccess: () => {
      setFeedback('Đã từ chối đơn tăng ca.');
      void qc.invalidateQueries({ queryKey: ['hr-pending-ot'] });
    },
    onError: (err: Error) => setFeedback(err.message),
  });

  return (
    <>
      <header className="app-topbar">
        <div className="app-topbar__title-wrap">
          <button type="button" className="text-link-btn" onClick={() => navigate('/')}>
            ← Tổng quan
          </button>
          <h1 className="app-topbar__title">Cá nhân · Lương & Đơn từ</h1>
        </div>
      </header>

      <main className="page-content">
        {feedback && (
          <div className="card" style={{ padding: '10px 12px', fontSize: 13 }}>
            {feedback}
          </div>
        )}

        {/* TAB SWITCHER */}
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className={`btn btn--sm ${tab === 'payslips' ? 'btn--primary' : 'btn--secondary'}`}
            style={{ flex: 1 }}
            onClick={() => setTab('payslips')}
          >
            Phiếu lương & STK
          </button>
          <button
            type="button"
            className={`btn btn--sm ${tab === 'requests' ? 'btn--primary' : 'btn--secondary'}`}
            style={{ flex: 1 }}
            onClick={() => setTab('requests')}
          >
            Nghỉ phép & OT
          </button>
          {canApprove && (
            <button
              type="button"
              className={`btn btn--sm ${tab === 'approvals' ? 'btn--primary' : 'btn--secondary'}`}
              style={{ flex: 1 }}
              onClick={() => setTab('approvals')}
            >
              Duyệt nhanh
            </button>
          )}
        </div>

        {/* TAB 1: PAYSLIPS & BANK DETAILS */}
        {tab === 'payslips' && (
          <>
            <section className="card" style={{ gap: 10 }}>
              <h2 className="card-title">Tài khoản ngân hàng nhận lương</h2>
              {!profileQuery.data ? (
                <div className="student-card__meta">
                  Tài khoản chưa liên kết hồ sơ nhân sự hoặc API chưa cập nhật.
                </div>
              ) : (
                <>
                  <input
                    className="input"
                    placeholder="Tên ngân hàng (VD: MBBank, Vietcombank)"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                  />
                  <input
                    className="input"
                    placeholder="Số tài khoản"
                    value={bankAcc}
                    onChange={(e) => setBankAcc(e.target.value)}
                  />
                  <input
                    className="input"
                    placeholder="Tên chủ tài khoản (VIẾT HOA)"
                    value={bankHolder}
                    onChange={(e) => setBankHolder(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    disabled={bankMutation.isPending}
                    onClick={() => bankMutation.mutate()}
                  >
                    {bankMutation.isPending ? 'Đang lưu...' : 'Lưu thông tin ngân hàng'}
                  </button>
                </>
              )}
            </section>

            <section className="card" style={{ gap: 10 }}>
              <h2 className="card-title">Phiếu lương cá nhân</h2>
              {(payslipsQuery.data ?? []).length === 0 ? (
                <div className="student-card__meta">Chưa có phiếu lương nào được phát hành.</div>
              ) : (
                (payslipsQuery.data ?? []).map((ps) => (
                  <div key={ps.id} className="student-card" style={{ padding: '10px 12px' }}>
                    <div className="student-card__top">
                      <span className="student-card__name">{ps.payrollPeriodName}</span>
                      <span className="student-card__money" style={{ color: 'var(--moly-success)' }}>
                        {formatVnd(ps.netSalary)}
                      </span>
                    </div>
                    <div className="student-card__meta" style={{ marginTop: 4 }}>
                      Thu nhập: {formatVnd(ps.totalIncome || ps.grossSalary)} · Khấu trừ:{' '}
                      {formatVnd(ps.totalDeductions || ps.deductions)}
                    </div>
                  </div>
                ))
              )}
            </section>
          </>
        )}

        {/* TAB 2: SUBMIT LEAVE & OT */}
        {tab === 'requests' && (
          <>
            <section className="card" style={{ gap: 8 }}>
              <h2 className="card-title">Nộp đơn nghỉ phép</h2>
              <select className="input" value={leaveType} onChange={(e) => setLeaveType(e.target.value)}>
                <option value="Annual">Nghỉ phép năm</option>
                <option value="Sick">Nghỉ ốm</option>
                <option value="Unpaid">Nghỉ không lương</option>
                <option value="Maternity">Thai sản</option>
              </select>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 80px', gap: 6 }}>
                <input className="input" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
                <input className="input" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                <input className="input" type="number" step="0.5" value={leaveDays} onChange={(e) => setLeaveDays(e.target.value)} />
              </div>
              <input
                className="input"
                placeholder="Lý do nghỉ phép *"
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
              />
              <button
                type="button"
                className="btn btn--primary btn--sm"
                disabled={!leaveReason.trim() || submitLeaveMutation.isPending}
                onClick={() => submitLeaveMutation.mutate()}
              >
                Gửi đơn nghỉ phép
              </button>
            </section>

            <section className="card" style={{ gap: 8 }}>
              <h2 className="card-title">Đăng ký tăng ca (OT)</h2>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 75px 95px', gap: 6 }}>
                <input className="input" type="date" value={otDate} onChange={(e) => setOtDate(e.target.value)} />
                <input className="input" type="number" step="0.5" placeholder="Giờ" value={otHours} onChange={(e) => setOtHours(e.target.value)} />
                <select className="input" value={otMult} onChange={(e) => setOtMult(e.target.value)}>
                  <option value="1.5">×1.5</option>
                  <option value="2.0">×2.0</option>
                  <option value="3.0">×3.0</option>
                </select>
              </div>
              <input
                className="input"
                placeholder="Nội dung tăng ca *"
                value={otReason}
                onChange={(e) => setOtReason(e.target.value)}
              />
              <button
                type="button"
                className="btn btn--primary btn--sm"
                disabled={!otReason.trim() || submitOtMutation.isPending}
                onClick={() => submitOtMutation.mutate()}
              >
                Gửi đăng ký OT
              </button>
            </section>

            <section className="card" style={{ gap: 8 }}>
              <h2 className="card-title">Lịch sử đơn của tôi</h2>
              {(myLeavesQuery.data ?? []).map((l) => (
                <div key={l.id} className="student-card" style={{ padding: '8px 10px' }}>
                  <div className="student-card__top">
                    <span className="student-card__name">
                      {LEAVE_LABELS[l.leaveType] || l.leaveType} ({l.totalDays} ngày)
                    </span>
                    <span className="pill">{STATUS_LABELS[l.status] || l.status}</span>
                  </div>
                  <div className="student-card__meta">
                    {l.startDate} → {l.endDate} · {l.reason}
                  </div>
                </div>
              ))}
              {(myOtQuery.data ?? []).map((o) => (
                <div key={o.id} className="student-card" style={{ padding: '8px 10px' }}>
                  <div className="student-card__top">
                    <span className="student-card__name">
                      OT {o.hours}h (×{o.multiplier}) · {o.workDate}
                    </span>
                    <span className="pill">{STATUS_LABELS[o.status] || o.status}</span>
                  </div>
                  <div className="student-card__meta">{o.reason}</div>
                </div>
              ))}
            </section>
          </>
        )}

        {/* TAB 3: MANAGER QUICK APPROVALS */}
        {tab === 'approvals' && canApprove && (
          <>
            <section className="card" style={{ gap: 8 }}>
              <h2 className="card-title">
                Đơn nghỉ phép chờ duyệt ({pendingLeavesQuery.data?.length ?? 0})
              </h2>
              {(pendingLeavesQuery.data ?? []).length === 0 ? (
                <div className="student-card__meta">Không có đơn nghỉ phép chờ duyệt.</div>
              ) : (
                (pendingLeavesQuery.data ?? []).map((item) => (
                  <div key={item.id} className="student-card" style={{ padding: '10px 12px', gap: 6 }}>
                    <div className="student-card__top">
                      <span className="student-card__name">{item.employeeName}</span>
                      <span className="pill">
                        {LEAVE_LABELS[item.leaveType] || item.leaveType} · {item.totalDays}d
                      </span>
                    </div>
                    <div className="student-card__meta">
                      {item.startDate} → {item.endDate} · {item.reason}
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        style={{ flex: 1 }}
                        onClick={() => approveLeaveMutation.mutate(item.id)}
                      >
                        ✓ Duyệt
                      </button>
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        style={{ flex: 1 }}
                        onClick={() => rejectLeaveMutation.mutate(item.id)}
                      >
                        ✕ Từ chối
                      </button>
                    </div>
                  </div>
                ))
              )}
            </section>

            <section className="card" style={{ gap: 8 }}>
              <h2 className="card-title">
                Đơn tăng ca (OT) chờ duyệt ({pendingOtQuery.data?.length ?? 0})
              </h2>
              {(pendingOtQuery.data ?? []).length === 0 ? (
                <div className="student-card__meta">Không có đơn tăng ca chờ duyệt.</div>
              ) : (
                (pendingOtQuery.data ?? []).map((item) => (
                  <div key={item.id} className="student-card" style={{ padding: '10px 12px', gap: 6 }}>
                    <div className="student-card__top">
                      <span className="student-card__name">{item.employeeName}</span>
                      <span className="pill">
                        {item.hours}h × {item.multiplier}
                      </span>
                    </div>
                    <div className="student-card__meta">
                      Ngày {item.workDate} · {item.reason}
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        style={{ flex: 1 }}
                        onClick={() => approveOtMutation.mutate(item.id)}
                      >
                        ✓ Duyệt OT
                      </button>
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        style={{ flex: 1 }}
                        onClick={() => rejectOtMutation.mutate(item.id)}
                      >
                        ✕ Từ chối
                      </button>
                    </div>
                  </div>
                ))
              )}
            </section>
          </>
        )}
      </main>
      <BottomNav />
    </>
  );
}
