import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface PrivacyPolicyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The Privacy Policy (rewritten 2026-12-07 to match what the app does; checked against the code again 2026-12-23: store visits, wishlists, visit counting, share links, what outlives an account; review doc "Unplayed copy, Terms & Privacy review"). */
const PRIVACY_EFFECTIVE = "December 27, 2026";

const H = ({ children }: { children: React.ReactNode }) => <h3 className="mb-2 text-lg font-bold text-white">{children}</h3>;
const B = ({ children }: { children: React.ReactNode }) => <span className="font-medium text-unplayed-mint">{children}</span>;

export const PrivacyDates = () => <>Effective {PRIVACY_EFFECTIVE}. Replaces the version of December 26, 2026.</>;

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
          your account; we don't send you marketing. Our sign-in service also keeps basic records of each sign-in, which can include your IP address and
          browser.
        </li>
        <li>
          <B>Your Steam data.</B> When you link Steam (through Steam's own sign-in page), we store your SteamID, Steam name and avatar, the date your Steam
          account was made, the games you own, your total playtime and when you last played each one. After that we ask Steam again about once a day when you visit, or when you press SYNC. Steam
          only shares this if your profile and its game details are public. We never see your Steam password.
        </li>
        <li>
          <B>Your Steam wishlist.</B> We read it from Steam for the wishlist rack in your store, and for your gift list if you turn that on. We don't save it
          to our database; our server and your browser each hold a copy for a few hours so we don't keep asking Steam.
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
          <B>Service logs.</B> Records of our calls to Steam (time, result, your user ID) so we can keep within Steam's limits and fix errors, and a record of
          each time you link Steam (your user ID and SteamID).
        </li>
      </ul>
    </div>

    <div>
      <H>2. What's public</H>
      <p className="mb-2">
        <B>Your member page and your store are public unless you turn them off.</B> One switch covers both: Member file → Customize → Public page. While it's on,
        anyone can look, with or without an account. We ask search engines not to list either one.
      </p>
      <ul className="list-disc space-y-1 pl-5">
        <li>
          <B>Your member page</B> shows your Steam name, a link to your Steam profile, your tagline, the stats you choose, your most played and dustiest
          games, your leaderboard rank if you're on the board by name, and your membership card (which has your avatar on it).
        </li>
        <li>
          <B>Your store</B> shows every game in your library except the ones you ignore, with hours played, when you last played each one and its dust.
        </li>
        <li>
          <B>You choose what visitors see</B> (Member file → Your store, for visitors). Playtime starts on; turn it off and your hours and last-played dates
          are hidden on your page and in your store, and games only say sealed or played. Prices and your gift list (your Steam wishlist) start off.
        </li>
        <li>
          <B>Shared links have a picture.</B> While your page is public, we keep two preview pictures made from your card, so links to you look right in chat
          apps. Go private and we delete them. Chat apps may keep their own copy.
        </li>
        <li>
          <B>The leaderboard is opt-in.</B> You can appear by name, anonymously, or not at all, and change it any time. Leave, and your past entries are
          deleted; go anonymous, and your name comes off them.
        </li>
        <li>
          <B>Totals across members.</B> We show how many members own a game or haven't played it, only when at least five own it, and never who. Every
          member's library counts toward these, private ones too, minus ignored games.
        </li>
        <li>Your notes, picks, ignored games and email are never public.</li>
      </ul>
    </div>

    <div>
      <H>3. In your browser</H>
      <p>
        We keep your sign-in session, your settings (view, sound, picker rules, dismissed tips), today's Pile, your recent picks, and copies of your wishlist
        and game art in your browser's storage. We don't use advertising or tracking cookies. If you play the infomercial or turn on Unplayed TV, YouTube's
        player may store its own data (see section 5).
      </p>
    </div>

    <div>
      <H>4. Counting visits</H>
      <p>
        Lovable, which hosts the site, counts visits for us: pages viewed, the site you came from, country, browser, device type, time on the page, how fast
        pages load, and errors. It doesn't record what you click. It uses no cookies, stores nothing in your browser for this, and doesn't keep your IP
        address, so it can't recognize you from one visit to the next. Visit details are kept for 90 days, and a summary of each visit for a year.
      </p>
    </div>

    <div>
      <H>5. Other services involved</H>
      <ul className="list-disc space-y-1 pl-5">
        <li>Supabase stores our database and preview pictures, runs our server code and runs sign-in. Your data is stored in the United States.</li>
        <li>Discord and Twitch handle sign-in.</li>
        <li>Valve's Steam Web API and store provide library and wishlist data, prices, reviews, game images and trailers.</li>
        <li>Google Fonts serves the site's fonts.</li>
        <li>
          YouTube plays the infomercial on the front page and in About, and Unplayed TV, our YouTube channel, in the store and on the site. Nothing loads from YouTube until you press play or turn the channel on. Then YouTube sees your IP address and what you
          watched, and can keep its own data in your browser, under Google's privacy policy.
        </li>
        <li>Lovable hosts and builds the site, and counts visits (above).</li>
        <li>Vercel runs card.unplayed.wtf, the address behind shared member links. It looks up the public page and sends you on to it.</li>
        <li>Translate on review quotes uses your browser's built-in translator; the text doesn't come to us.</li>
      </ul>
      <p className="mt-2">
        Images and trailers load from Steam, fonts from Google, and shared links through Vercel, so those companies see your IP address, the way any site you
        visit does.
      </p>
      <p className="mt-2">We don't sell your data, run ads, or share it with advertisers.</p>
    </div>

    <div>
      <H>6. Keeping and deleting</H>
      <ul className="list-disc space-y-1 pl-5">
        <li>
          <B>While you're a member,</B> we keep your data. Leaderboard snapshots and the records of our calls to Steam are kept 30 days. If a game leaves your
          Steam library, or you link a different Steam account, we keep the old entries and your notes but stop showing or counting them.
        </li>
        <li>
          <B>Deleting your account</B> (from the footer or your Member file, any time) removes your account, library, scores, picks, notes, leaderboard entries,
          preview pictures and the log of when you linked Steam.
        </li>
        <li>
          <B>What we keep after that:</B> the date an account was deleted, plus the reason and feedback if you gave any. We don't keep your name, user ID or
          SteamID with it. Supabase, which runs our sign-in, may keep its own security log entries longer.
        </li>
      </ul>
    </div>

    <div>
      <H>7. Children</H>
      <p>Unplayed isn't for anyone under 13. If we learn we hold data from a child under 13, we delete it.</p>
    </div>

    <div>
      <H>8. Changes</H>
      <p>We'll post changes here and update the date above. If a change affects what's public or what we share, we'll say so on the site first.</p>
      <p className="mt-2">
        <B>New in this version:</B> Unplayed TV, which plays our YouTube channel in the store and on the site if you turn it on. The versions of
        December 25 and 26, 2026 added the infomercial that plays from YouTube, if you press play, on the front page and in About. The version of December 23, 2026 added what visitors
        see in your store (open to visitors since December 8, 2026), wishlists, visit counting, shared links, and what we keep after an account is deleted.
      </p>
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
