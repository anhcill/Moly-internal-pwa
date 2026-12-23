import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { bffApi } from '../lib/apiClient';
import { formatVnd } from '../lib/tuition';
import { PERMISSIONS, type CashForecast, type ForecastRequest, type ForecastItem } from '../types/api';
import { useOnlineStatus } from './OfflineBanner';
import '../styles/forecast.css';

const initial: ForecastRequest = { scope: 'company', threshold: 0, openingBalance: null, payrollDate: null };
const scopes = { company: 'Toàn công ty', education: 'Giáo dục', fashion: 'Thời trang' };
const short = (date: string) => date.slice(8) + '/' + date.slice(5, 7);
const money = (value: number | null) => value == null ? '—' : formatVnd(value);
export const updated = (time: string) => new Date(time).toLocaleString('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit',
});

function BalanceChart({ data }: { data: CashForecast }) {
  const id = useId().replace(/:/g, '');
  if (data.openingBalance == null) return null;
  const series = (field: 'expected' | 'conservative') =>
    [data.openingBalance!, ...data.days.map(day => day[field]!)];
  const expected = series('expected'), careful = series('conservative');
  const min = Math.min(data.threshold, ...careful);
  const max = Math.max(data.threshold, ...expected);
  const y = (value: number) => 88 - (value - min) * 76 / Math.max(1, max - min);
  const path = (values: number[]) => values.map((v, i) => (i ? 'L' : 'M') + (i * 10) + ' ' + y(v)).join(' ');
  return <div className="fc-chart">
    <svg viewBox="0 0 300 100" preserveAspectRatio="none" role="img" aria-label="Diễn biến số dư cuối ngày. Đường nét đứt là ngưỡng cảnh báo.">
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop stopColor="#42e9cb" stopOpacity=".28"/><stop offset="1" stopColor="#42e9cb" stopOpacity="0"/>
      </linearGradient></defs>
      {[12,50,88].map(n => <path key={n} d={'M0 '+n+'H300'} stroke="#ffffff20" />)}
      <path d={path(expected)+'L300 100H0Z'} fill={'url(#'+id+')'} />
      <path d={'M0 '+y(data.threshold)+'H300'} stroke="#fff" strokeDasharray="3 4" opacity=".65"/>
      <path d={path(careful)} stroke="#ffca72" fill="none" strokeWidth="2.5"/>
      <path d={path(expected)} stroke="#57ebcf" fill="none" strokeWidth="2.5"/>
    </svg>
    <div className="fc-between">{[0,9,19,29].map(i => <span key={i}>{short(data.days[i]!.date)}</span>)}</div>
  </div>;
}

function ItemList({ items }: { items: ForecastItem[] }) {
  const { hasPermission } = useAuth();
  return <ul className="fc-items">{items.map(item => {
    const to = item.kind === 'tuition' && item.classId && hasPermission(PERMISSIONS.EdTechCustomersView)
      ? '/students/'+item.classId+'/'+item.id : item.kind === 'payroll' ? '/payroll/'+item.id : null;
    return <li key={item.kind+item.id}>
      <div>{to ? <Link to={to}>{item.title} ↗</Link> : item.title}
        <small>{item.detail}{item.dueDate ? ' · '+short(item.dueDate) : ''}</small></div>
      <b className={item.amount > 0 ? 'fc-in' : 'fc-out'}>{item.amount > 0 ? '+' : ''}{money(item.amount)}</b>
    </li>;
  })}</ul>;
}

export function CashForecastPanel({ payroll = false }: { payroll?: boolean }) {
  const { user, hasPermission } = useAuth();
  const online = useOnlineStatus();
  const [input, setInput] = useState<ForecastRequest>(initial);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('activity');
  const query = useQuery({
    queryKey: ['cash-forecast', user?.id, input], queryFn: () => bffApi.getForecast(input),
    enabled: online, retry: false, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false,
  });
  const data = query.data;
  const last = data?.days[29];
  const below = data?.firstBelow;
  const status = !online ? 'Ngoại tuyến' : query.isFetching ? 'Đang cập nhật…' :
    query.isError ? 'Chưa cập nhật được' : 'Đã cập nhật';
  const days = data?.days.filter(day => filter === 'all' ||
    (filter === 'activity' ? day.items.length > 0 :
      filter === 'low' ? day.expected != null && day.expected < data.threshold :
        filter === 'income' ? day.income > 0 : day.expense > 0)) ?? [];
  return <section className="fc" aria-label="Dự báo dòng tiền 30 ngày">
    <div className="fc-hero">
      <div className="fc-between">
        <span className="fc-kicker">{payroll ? 'Quỹ sau trả lương' : 'Dòng tiền'} · 30 ngày</span>
        <button className="fc-refresh" type="button" disabled={!online || query.isFetching}
          onClick={() => void query.refetch()} aria-label="Làm mới dự báo">↻ Làm mới</button>
      </div>
      <div role="status" className="fc-status">{status}{data && ' · '+updated(data.generatedAtUtc)+' · '+scopes[data.scope]}</div>
      {data && last && <>
        <div className="fc-opening">{data.manualOpening ? 'Số dư giả định' : 'Số dư đầu kỳ'} <strong>{money(data.openingBalance)}</strong></div>
        <BalanceChart data={data}/>
        <div className="fc-columns">
          <div><small>● Dự kiến</small><b>{money(last.expected)}</b></div>
          <div><small>● Thận trọng</small><b>{money(last.conservative)}</b></div>
        </div>
      </>}
    </div>
    {data && <>
      {data.openingBalance != null && <div className={'fc-note '+(below ? 'fc-risk' : '')}>
        {below ? 'Dự kiến dưới '+money(data.threshold)+' từ '+short(below)
          : 'Dự kiến giữ được ngưỡng '+money(data.threshold)}
        {data.conservativeBelow && <small>Thận trọng dưới ngưỡng từ {short(data.conservativeBelow)}</small>}
      </div>}
      {data.notices.map(note => <p key={note} className="fc-note fc-risk">{note}</p>)}
    </>}
    <button type="button" className="fc-toggle fc-between" aria-expanded={open} onClick={() => setOpen(!open)}>
      <span>{open ? 'Thu gọn' : payroll ? 'Giả định ngày trả lương' : 'Xem lịch và đặt ngưỡng'}</span>
      <span>{data?.unscheduled.length ? data.unscheduled.length+' cần xếp lịch ' : ''}{open ? '−' : '+'}</span>
    </button>
    {open && <div className="fc-body">
      <form key={input.scope} className="fc-form" onSubmit={e => {
        e.preventDefault();
        const values = new FormData(e.currentTarget);
        const next = { ...input, threshold: Number(values.get('threshold')),
          openingBalance: values.get('opening') ? Number(values.get('opening')) : null,
          payrollDate: values.get('payday')?.toString() || null };
        if (JSON.stringify(next) === JSON.stringify(input)) void query.refetch();
        else setInput(next);
      }}>
        <label>Phạm vi<select value={input.scope} onChange={e =>
          setInput({ ...initial, scope: e.target.value as ForecastRequest['scope'] })}>
          {Object.entries(scopes).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select></label>
        <label>Ngưỡng (đ)<input name="threshold" type="number" min="0" required inputMode="numeric" defaultValue={input.threshold}/></label>
        <label>Số dư giả định (đ)<input name="opening" type="number" placeholder="Theo quỹ" defaultValue={input.openingBalance ?? ''}/></label>
        {hasPermission(PERMISSIONS.PayrollViewAll) && <label>Ngày trả lương<input name="payday" type="date"
          defaultValue={input.payrollDate ?? ''} min={data?.days[0]?.date} max={last?.date}/></label>}
        <button type="submit" className="btn btn--primary" disabled={!online || query.isFetching}>Tính lại dự báo</button>
      </form>
      <small>Ngày chi giả định áp dụng cho tất cả kỳ lương đã duyệt. Thao tác này không ghi sổ. Cả hai kịch bản trừ các khoản chi đến hạn, riêng dự kiến cộng thêm thu theo lịch.</small>
      {data && <>
        {data.unscheduled.length > 0 && <details className="fc-unscheduled">
          <summary>Chưa tính vào dự báo · {data.unscheduled.length}</summary>
          <small>Khoản thiếu ngày hoặc cần hẹn lại ngày thu</small>
          <ItemList items={data.unscheduled}/>
        </details>}
        <div className="fc-between"><b>Lịch theo ngày</b>
          <select aria-label="Lọc lịch" value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="activity">Có thu chi</option><option value="all">Cả 30 ngày</option>
            <option value="income">Có thu</option><option value="expense">Có chi</option><option value="low">Dưới ngưỡng</option>
          </select>
        </div>
        {!days.length && <small>Không có ngày phù hợp.</small>}
        {days.map(day => <details key={day.date} className="fc-day">
          <summary><b>{short(day.date)}</b><span>{day.income > 0 && <span className="fc-in">+{money(day.income)}</span>}
              {day.expense > 0 && <small className="fc-out">−{money(day.expense)}</small>}
              {!day.income && !day.expense && '—'}</span>
            <strong className={day.expected != null && day.expected < data.threshold ? 'fc-out' : ''}>{money(day.expected)} ›</strong></summary>
          <small>Thận trọng {money(day.conservative)} · Dự kiến {money(day.expected)}</small>
          <ItemList items={day.items}/>
        </details>)}
      </>}
    </div>}
  </section>;
}
