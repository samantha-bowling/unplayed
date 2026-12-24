import { Suspense, useMemo } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import PageMeta from '@/components/PageMeta';
import SteamLoader from '@/components/SteamLoader';
import { useAuth } from '@/context/AuthContext';
import { useUserGames } from '@/hooks/use-user-games';
import { canWalkIn, useVisitorStore } from '@/hooks/use-visitor-store';
import { membershipFrom, readSnapshot } from '@/lib/card-snapshot';
import { isCounted } from '@/lib/library-rules';
import { StoreExperience } from '@/store';
import type { StoreVisit } from '@/store/lib/visit';

const Dark = ({ children }: { children: React.ReactNode }) => (
  <div className="flex h-[100dvh] w-full flex-col items-center justify-center gap-4 bg-[#0d0b1e] p-6 text-center font-mono text-[#f6f3ea]">{children}</div>
);

/**
 * /u/<id>/store: walking into someone else's store (board VisitStore). Anyone can, while their page is
 * public, on a computer with the store on. Their shelf comes from get_visitor_store (only what their
 * switches allow); signed-in visitors also see what they own too. Your own id goes to your own store,
 * unless you asked to see it as a visitor (?as=visitor, from the Member file).
 */
export default function VisitStorePage() {
  const { userId = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const asVisitor = params.get('as') === 'visitor';
  const own = !!user && user.id === userId;
  const open = canWalkIn();
  const store = useVisitorStore(open && (!own || asVisitor) ? userId : null);
  const mineQ = useUserGames();

  const visit = useMemo<StoreVisit | null>(() => {
    const s = store.data;
    if (!s) return null;
    const snapshot = readSnapshot(s.member.publicCard);
    const card = snapshot ? { ...membershipFrom(snapshot, `${window.location.origin}/u/${userId}`), theme: s.member.theme ?? snapshot.theme } : null;
    // your own library, for YOU OWN THIS TOO (not when you're looking at your own store as a visitor)
    const mine = user && !own && mineQ.data ? new Map(mineQ.data.filter((r) => isCounted(r)).map((r) => [r.game_id, r.playtime_minutes ?? 0])) : null;
    return { memberId: s.member.id, name: s.member.name, steamId: s.member.steamId, rows: s.rows, show: s.show, card, mine, onLeave: () => navigate(`/u/${userId}`) };
  }, [store.data, userId, user, own, mineQ.data, navigate]);

  if (!open) return <Navigate to={`/u/${userId}`} replace />;
  if (own && !asVisitor) return <Navigate to="/store" replace />;

  if (store.isLoading || (user && !own && mineQ.isLoading)) {
    return (
      <Dark>
        <PageMeta title="A member's store" noindex />
        <SteamLoader message="Unlocking the front door…" />
      </Dark>
    );
  }
  if (store.isError) {
    return (
      <Dark>
        <PageMeta title="A member's store" noindex />
        <p className="font-pixel text-xs text-unplayed-amber">THE DOOR'S STUCK</p>
        <p className="max-w-sm text-sm">Couldn't load their store just now. Try again in a moment.</p>
        <div className="flex gap-3">
          <button onClick={() => store.refetch()} className="border-2 border-black bg-unplayed-mint px-3 py-1 font-bold text-black shadow-[3px_3px_0_#000]">
            TRY AGAIN
          </button>
          <Link to={`/u/${userId}`} className="border-2 border-black bg-[#f6f3ea] px-3 py-1 font-bold text-black shadow-[3px_3px_0_#000]">
            ◀ THEIR PAGE
          </Link>
        </div>
      </Dark>
    );
  }
  // private or no such member: their page shows FACE DOWN, same as the file
  if (!visit) return <Navigate to={`/u/${userId}`} replace />;

  return (
    <>
      <PageMeta title={`${visit.name}'s store`} description={`Walk into ${visit.name}'s store on Unplayed and browse their Steam library on the shelves.`} path={`/u/${userId}/store`} noindex />
      <Suspense
        fallback={
          <Dark>
            <SteamLoader message="Turning the lights on…" />
          </Dark>
        }
      >
        <StoreExperience mode="game" visit={visit} />
      </Suspense>
    </>
  );
}
