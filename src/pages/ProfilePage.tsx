import { useParams, useSearchParams } from 'react-router-dom';
import PageMeta from '@/components/PageMeta';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import type { UserProfile } from '@/hooks/use-profile';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import SteamLoader from '@/components/SteamLoader';
import ClassicMember, { FaceDown } from '@/components/classic/member/ClassicMember';
import ClassicVisitor from '@/components/classic/member/ClassicVisitor';

/**
 * /u/:id. Your own file is Classic v2's Member file (board V2Member). Anyone else's public file, and
 * yours with ?as=visitor, is the visitor page with the member's card (board V2MemberVisitor). Private
 * files (and ids with no public file) show THIS CARD IS FACE DOWN.
 */
export default function ProfilePage() {
  const { userId } = useParams<{ userId: string }>();
  const [params] = useSearchParams();
  const { user: currentUser } = useAuth();
  if (currentUser && currentUser.id === userId && params.get('as') !== 'visitor') {
    return (
      <div className="min-h-screen flex flex-col">
        <PageMeta title="Your member file" noindex />
        <Header />
        <ClassicMember />
        <Footer />
      </div>
    );
  }
  return <PublicProfile userId={userId} />;
}

function PublicProfile({ userId }: { userId: string | undefined }) {
  // Visitors (and you, viewing as a visitor) read the public view only: it has no row for a private file.
  const { data: profile, isLoading } = useQuery({
    queryKey: ['public-profile', userId, 'visitor'],
    queryFn: async () => {
      if (!userId) throw new Error('User ID required');
      const { data, error } = await supabase.from('v_public_profiles').select('*').eq('id', userId).maybeSingle();
      if (error) throw error;
      return data as unknown as UserProfile | null;
    },
    enabled: !!userId,
  });

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      {isLoading ? (
        <div className="classic-page flex-grow py-24">
          <SteamLoader message="Pulling the file..." />
        </div>
      ) : !profile || profile.profile_visibility === 'private' || !userId ? (
        <>
          <PageMeta title="Member file" noindex />
          <FaceDown />
        </>
      ) : (
        <ClassicVisitor userId={userId} profile={profile} />
      )}
      <Footer />
    </div>
  );
}
