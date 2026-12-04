import { useNavigate } from 'react-router-dom';
import StoreExperience from './StoreExperience';
import { setHomeView } from './index';

/**
 * The store as the app's home page (desktop): the storefront first, with a way back to the classic
 * site before you go in ("Classic view"), which sticks for this browser until you choose the store again.
 */
export default function StoreHome() {
  const navigate = useNavigate();
  const toClassic = () => {
    setHomeView('classic');
    navigate('/');
  };
  return <StoreExperience mode="game" onClassic={toClassic} />;
}
