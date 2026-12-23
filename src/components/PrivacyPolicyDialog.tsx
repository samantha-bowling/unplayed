import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface PrivacyPolicyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The Privacy Policy (rewritten 2026-12-07 to match what the app does; visitor counts added 2026-12-23; review doc "Unplayed copy, Terms & Privacy review"). */
const PRIVACY_EFFECTIVE = "December 23, 2026";

const H = ({ children }: { children: React.ReactNode }) => <h3 className="mb-2 text-lg font-bold text-white">{children}</h3>;
const B = ({ children }: { children: React.ReactNode }) => <span className="font-medium text-unplayed-mint">{children}</span>;

export const PrivacyDates = () => <>Effective {PRIVACY_EFFECTIVE}. Replaces the version of December 7, 2026.</>;

/** The policy itself, shared by the dialog and /privacy. */
export const PrivacyBody = () => (
  <>
    <p>
      Unplayed ("we") helps you see the Steam games you own and haven't played. This policy explains what we collect, why, who else is involved, and what
      you can do about it. Questions: <a className="text-unplayed-mint hover:underline" href="mailto:unplayed.wtf@gmail.com">unplayed.wtf@gmail.com</a>.
    </p>

    <div>
      <H>1. What we collect</H>
      <ul className="list-disc space-y-1 pl-5">
        <li>
          <B>Your sign-in account.</B> You sign in with Discord or Twitch. They give us your username, avatar and email address. We use the email only to run
          your account; we don't send you marketing.
        </li>
        <li>
          <B>Your Steam data.</B> When you link Steam (through Steam's own sign-in page), we store your SteamID, Steam name and avatar, the games you own,
          your total playtime and when you last played each one. Steam only shares this if your profile's game details are public. We never see your Steam
          password.
        </li>
        <li>
          <B>What we work out from it.</B> Dust scores, your Clean Score and streak, grades, your Library DNA and membership card, prices at today's Steam
          prices, and daily leaderboard snapshots.
        </li>
        <li>
          <B>What you add.</B> Your profile settings and tagline, notes on games (only you can see them), games you ignore, your last 50 picks from the
          picker (with the playtime each game had when picked), and the date of your first visit to the store.
        </li>
        <li>
          <B>Service logs.</B> Records of our calls to Steam (time, result, your user ID) so we can keep within Steam's limits and fix errors.
        </li>
      </ul>
    </div>

    <div>
      <H>2. What's public</H>
      <ul className="list-disc space-y-1 pl-5">
        <li>
          <B>Your member page is public unless you turn it off</B> (Member file → Customize → Public page). It shows your Steam name, avatar, a link to your
          Steam profile, your tagline, the stats you choose, and your membership card.
        </li>
        <li>
          <B>The leaderboard is opt-in.</B> You can appear by name, anonymously, or not at all, and change it any time.
        </li>
        <li>Your notes, picks, ignored games and email are never public.</li>
      </ul>
    </div>

    <div>
      <H>3. In your browser</H>
      <p>
        We keep your sign-in session and a few settings (view, sound, picker rules, today's Pile, dismissed tips) in your browser's local storage. We don't use advertising or tracking cookies.
      </p>
    </div>

    <div>
      <H>4. Counting visits</H>
      <p>
        Lovable, which hosts the site, counts visits for us: pages viewed, the site you came from, country, browser, device type, time on the page, how fast
        pages load, errors, and which buttons get clicked. It uses no cookies, stores nothing in your browser for this, and doesn't keep your IP address, so it
        can't recognize you from one visit to the next. Visit details are kept for 90 days and totals for a year. If your browser sends Global Privacy Control,
        your clicks aren't recorded.
      </p>
    </div>

    <div>
      <H>5. Other services involved</H>
      <ul className="list-disc space-y-1 pl-5">
        <li>Supabase stores our database and runs sign-in. Your data is stored in the United States.</li>
        <li>Discord and Twitch handle sign-in.</li>
        <li>Valve's Steam Web API and store provide library data, prices, reviews and game images (images load from Steam's servers).</li>
        <li>Google Fonts serves the site's fonts (your browser requests them from Google).</li>
        <li>Lovable hosts and builds the site, and counts visits (above).</li>
        <li>Translate on review quotes uses your browser's built-in translator; the text doesn't come to us.</li>
      </ul>
      <p className="mt-2">We don't sell your data, run ads, or share it with advertisers.</p>
    </div>

    <div>
      <H>6. Keeping and deleting</H>
      <p>
        We keep your data while your account exists. Leaderboard snapshots are kept 30 days. You can delete your account at any time from the footer or
        your Member file; that removes your account, Steam data, scores, picks and notes. If you fill in the optional reason or feedback on the way out, we
        keep those with your username so we can learn from them.
      </p>
    </div>

    <div>
      <H>7. Children</H>
      <p>Unplayed isn't for anyone under 13. If we learn we hold data from a child under 13, we delete it.</p>
    </div>

    <div>
      <H>8. Changes</H>
      <p>We'll post changes here and update the date above. If a change affects what's public or what we share, we'll say so on the site first.</p>
    </div>

    <p className="text-xs text-gray-400">Unplayed isn't affiliated with or endorsed by Valve. Steam and the Steam logo are trademarks of Valve Corporation.</p>
  </>
);

const PrivacyPolicyDialog = ({ open, onOpenChange }: PrivacyPolicyDialogProps) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-h-[80vh] max-w-3xl overflow-y-auto">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-2xl font-bold">
          <span className="text-unplayed-mint">Privacy Policy</span>
          <span className="text-unplayed-pink">– Unplayed</span>
        </DialogTitle>
        <DialogDescription className="text-sm text-gray-400"><PrivacyDates /></DialogDescription>
      </DialogHeader>

      <div className="mt-4 space-y-4 text-sm text-gray-300">
        <PrivacyBody />
      </div>
    </DialogContent>
  </Dialog>
);

export default PrivacyPolicyDialog;
