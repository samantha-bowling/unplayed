import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import StoreExperience from './StoreExperience';
import { setHomeView } from './index';

/**
 * The store as the app's home page (desktop): the storefront first, with a way back to the classic
 * site before you go in ("Classic view"), which sticks for this browser until you choose the store again.
 * /store?in=1 skips the storefront and walks straight in: the signed-out front page's LOOK AROUND, whose
 * hero already showed the storefront. Visitors going back to the classic site don't change the saved home.
 */
export default function StoreHome() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [params] = useSearchParams();
  const toClassic = () => {
    if (user) setHomeView('classic');
    navigate('/');
  };
  return <StoreExperience mode="game" startInside={params.get('in') === '1'} onClassic={toClassic} />;
}
