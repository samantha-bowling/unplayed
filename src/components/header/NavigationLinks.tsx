
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { isDesktop, isStoreEnabled, setHomeView } from '@/store';

const NavigationLinks = () => {
  const { user } = useAuth();

  return (
    <>
      <NavLink href="/" label="Dashboard" />
      {user && (
        <>
          <NavLink href="/library" label="Library" />
          <NavLink href="/dust" label="Dust Score" />
          <NavLink href="/spend" label="Spending" />
        </>
      )}
      <NavLink href="/leaderboard" label="Leaderboard" />
      {user && isStoreEnabled() && isDesktop() && <StoreLink />}
    </>
  );
};

/** Back to the store (desktop): makes it home again for this browser. */
const StoreLink = () => {
  const navigate = useNavigate();
  return (
    <button
      onClick={() => {
        setHomeView('store');
        navigate('/');
      }}
      className="font-vt text-lg uppercase leading-none text-unplayed-mint transition-colors duration-200 hover:text-unplayed-pink"
    >
      ▶ The store
    </button>
  );
};

const NavLink = ({ href, label }: { href: string; label: string }) => (
  <Link 
    to={href} 
    className="text-gray-300 hover:text-unplayed-mint transition-colors duration-200"
  >
    {label}
  </Link>
);

export default NavigationLinks;
