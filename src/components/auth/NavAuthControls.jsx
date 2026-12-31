import { Link } from 'react-router-dom';
import { useAuth } from '../../context/authStore';
import { ShieldIcon } from '../common/Icons';

export function NavAuthControls() {
  const { player, isAdmin, openLoginModal, clearPlayer } = useAuth();

  if (!player) {
    return (
      <div className="nav-auth">
        {isAdmin && (
          <Link to="/admin" className="sc-btn sc-btn--sm sc-btn--peach">
            Admin
          </Link>
        )}
        <button
          type="button"
          className="sc-btn sc-btn--butter"
          onClick={() => openLoginModal()}
        >
          <ShieldIcon size={17} />
          Enter Details
        </button>
      </div>
    );
  }

  const initial = (player.name || '?').charAt(0).toUpperCase();

  return (
    <div className="nav-auth">
      {isAdmin && (
        <Link to="/admin" className="sc-btn sc-btn--sm sc-btn--peach">
          Admin
        </Link>
      )}
      <div className="nav-user-pill" title={`${player.name} • ${player.roll_no} • ${player.email}`}>
        <span className="nav-user-avatar">{initial}</span>
        <div className="nav-user-text">
          <span className="nav-user-name">{player.name}</span>
          <span className="nav-user-email">{player.roll_no}</span>
        </div>
      </div>
      <button
        type="button"
        className="sc-btn sc-btn--sm sc-btn--ghost"
        onClick={clearPlayer}
      >
        Switch
      </button>
    </div>
  );
}
