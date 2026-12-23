import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { bffApi } from '../lib/apiClient';
import { formatVnd } from '../lib/tuition';
import { useOnlineStatus } from './OfflineBanner';
import { updated } from './CashForecastPanel';

export function useTuitionReview(enabled: boolean) {
  const online = useOnlineStatus();
  const { user } = useAuth();
  return useQuery({
    queryKey: ['tuition-review', user?.id], queryFn: () => bffApi.getTuitionReview(),
    enabled: enabled && online, staleTime: 0, refetchOnWindowFocus: false, gcTime: 0, retry: false,
  });
}

export function TuitionSnapshot({ query, classId, studentId }: {
  query: ReturnType<typeof useTuitionReview>; classId: string; studentId?: string;
}) {
  const online = useOnlineStatus();
  const data = query.data;
  const item = data?.enrollments.find(x => x.balance.studentId === studentId && x.balance.classId === classId);
  const course = data?.classes.find(c => c.id === classId);
  const rows = data?.enrollments.filter(e => e.balance.classId === classId && e.balance.outstandingAmount > 0) ?? [];
  return <section className="fc-review">
    <div className="fc-between">
      <h2>{studentId ? 'Sổ học phí' : 'Công nợ của lớp'}</h2>
      <button type="button" onClick={() => void query.refetch()} disabled={!online || query.isFetching}>↻ Cập nhật</button>
    </div>
    <small>{!online ? 'Ngoại tuyến' : query.isFetching ? 'Đang cập nhật…' : query.isError ? 'Không tải được sổ' : 'Đã cập nhật'}
      {data && ' · '+updated(data.asOfUtc)}</small>
    {data && (studentId ? item ? <>
      {item.needsReview && <div className="fc-note fc-risk">Kiểm tra hồ sơ trùng trước khi thu tiền.</div>}
      <div className="fc-between">Còn thu <b>{formatVnd(item.balance.outstandingAmount)}</b></div>
      <details><summary>Thu và hoàn · {item.entries.length}</summary>
        <ul className="fc-items">{item.entries.map((e, i) => <li key={i}>
          <div>{e.description}<small>{e.atUtc ? updated(e.atUtc) : 'Số dư đầu kỳ'}</small></div>
          <b className={e.amount < 0 ? 'fc-out' : 'fc-in'}>{formatVnd(e.amount)}</b>
        </li>)}</ul>
      </details>
    </> : <small>Không có ghi danh trong sổ của đơn vị này.</small> : course ? <>
      <div className="fc-between">{course.hasSchedule ? 'Còn '+course.remainingLessons+' buổi' : 'Chưa có lịch'}
        <b>{formatVnd(rows.reduce((n,r) => n + r.balance.outstandingAmount, 0))}</b></div>
      <details><summary>Học viên còn nợ · {rows.length}</summary>
        <ul className="fc-items">{rows.map(({ balance: r }) => <li key={r.studentId}>
          <Link to={'/students/'+classId+'/'+r.studentId}>{r.studentName} ↗</Link><b>{formatVnd(r.outstandingAmount)}</b>
        </li>)}</ul>
      </details>
    </> : <small>Lớp ngoài phạm vi sổ học phí.</small>)}
  </section>;
}
