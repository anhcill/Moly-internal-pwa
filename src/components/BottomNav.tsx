import { NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { PERMISSIONS } from '../types/api';

export function BottomNav() {
  const { hasPermission } = useAuth();
  const canViewFinance =
    hasPermission(PERMISSIONS.FinanceReportsView) ||
    hasPermission(PERMISSIONS.FinanceTransactionsView);

  return (
    <nav className="bottom-nav" aria-label="Điều hướng chính">
      <div className="bottom-nav__inner">
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `bottom-nav__item ${isActive ? 'bottom-nav__item--active' : ''}`
          }
        >
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1v-9.5Z"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
          </svg>
          <span>Tổng quan</span>
        </NavLink>

        <NavLink
          to="/students"
          className={({ isActive }) =>
            `bottom-nav__item ${isActive ? 'bottom-nav__item--active' : ''}`
          }
        >
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="9" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.9" />
            <path
              d="M3 19c0-3 2.5-5 6-5s6 2 6 5"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
            <circle cx="17" cy="9" r="2.5" stroke="currentColor" strokeWidth="1.8" />
            <path
              d="M16.5 14.5c2.2.3 4 1.7 4.5 4.2"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
          <span>Học viên</span>
        </NavLink>

        <NavLink
          to="/classes"
          className={({ isActive }) =>
            `bottom-nav__item ${isActive ? 'bottom-nav__item--active' : ''}`
          }
        >
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="3" y="4" width="18" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.9" />
            <path d="M8 21h8M12 18v3" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
          </svg>
          <span>Lớp học</span>
        </NavLink>

        {canViewFinance ? (
          <NavLink
            to="/finance"
            className={({ isActive }) =>
              `bottom-nav__item ${isActive ? 'bottom-nav__item--active' : ''}`
            }
          >
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="3" y="5" width="18" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.9" />
              <path d="M3 10h18M15 14h2" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
            </svg>
            <span>Tài chính</span>
          </NavLink>
        ) : (
          <span className="bottom-nav__item" style={{ opacity: 0.4 }}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="3" y="5" width="18" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.9" />
              <path d="M3 10h18M15 14h2" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
            </svg>
            <span>Tài chính</span>
          </span>
        )}

        <NavLink
          to="/account"
          className={({ isActive }) =>
            `bottom-nav__item ${isActive ? 'bottom-nav__item--active' : ''}`
          }
        >
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="8.5" r="3.5" stroke="currentColor" strokeWidth="1.9" />
            <path
              d="M5 19.5c1-3.2 3.6-5 7-5s6 1.8 7 5"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
          </svg>
          <span>Tài khoản</span>
        </NavLink>
      </div>
    </nav>
  );
}
