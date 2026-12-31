import { Link } from 'react-router-dom';
import { useAuth } from '../../context/authStore';
import { ShieldIcon } from '../common/Icons';

export function NavAuthControls() {
  const { user, profile, isAdmin, loading, openLoginModal, logout } = useAuth();

  if (loading) {
    return (
      <span className="sc-pill" style={{ opacity: 0.7 }}>
        Checking session…
      </span>
    );
  }

  if (!user) {
    return (
      <div className="nav-auth">
        <button
          type="button"
          className="sc-btn sc-btn--butter"
          onClick={() => openLoginModal({ mode: 'register' })}
        >
          <ShieldIcon size={17} />
          Register / Login
        </button>
      </div>
    );
  }

  const displayName = profile?.fullName || user.displayName || 'Participant';
  const subtitle = profile?.rollNumber || user.email || '';
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <div className="nav-auth">
      {isAdmin && (
        <Link to="/admin" className="sc-btn sc-btn--sm sc-btn--peach">
          Admin
        </Link>
      )}
      <div className="nav-user-pill" title={`${displayName} • ${user.email || ''}`}>
        <span className="nav-user-avatar">{initial}</span>
        <div className="nav-user-text">
          <span className="nav-user-name">{displayName}</span>
          <span className="nav-user-email">{subtitle}</span>
        </div>
      </div>
      <button
        type="button"
        className="sc-btn sc-btn--sm sc-btn--ghost"
        onClick={logout}
      >
        Logout
      </button>
    </div>
  );
}
