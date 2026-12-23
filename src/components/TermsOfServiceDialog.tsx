import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface TermsOfServiceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The Terms of Service (rewritten 2026-12-07; visiting stores, gift lists and v1 added 2026-12-23; review doc "Unplayed copy, Terms & Privacy review"). */
const TERMS_EFFECTIVE = "December 23, 2026";

const TERMS: Array<[string, React.ReactNode]> = [
  ["Who can use it.", "You need to be 13 or older. To see your own library you need a Steam account whose profile and game details are public."],
  [
    "Your account.",
    "You sign in with Discord or Twitch and link Steam through Steam's own sign-in page. You're responsible for what happens under your account. We never see your Steam, Discord or Twitch password.",
  ],
  [
    "What you put on the site.",
    "Your tagline and notes are yours. Your name and avatar come from Steam. Anything other people can see (name, avatar and tagline) must not be hateful, harassing, sexual, impersonate someone, or advertise anything. We can change or remove it, or hide your member page and store, if it breaks this.",
  ],
  [
    "Your page and store.",
    "They're public unless you turn Public page off in your Member file, so anyone can look around your library. The Privacy Policy lists what visitors see and the switches for it.",
  ],
  [
    "Fair play.",
    "Don't use bots, scripts, fake accounts or other tricks to scrape the site, overload it, or change your place on the leaderboard. We can remove entries or accounts that do.",
  ],
  [
    "Our numbers are estimates.",
    "Dust, scores, grades, Library DNA and dollar figures are worked out from what Steam shares. Prices are Steam's current list prices in USD, not what you paid. Steam data can be incomplete or late. Nothing here is financial advice.",
  ],
  [
    "Other people's content.",
    "Game names, art, trailers and store details belong to their publishers and come from Steam. Review quotes are written by Steam users and shown as Steam provides them. Store characters and fortunes are for fun.",
  ],
  [
    "Buying games.",
    "We don't sell games. Store pages, sales and gift lists link to Steam, and anything you buy or gift there is between you and Steam.",
  ],
  ["Our stuff.", "The site's design, code, characters and writing belong to Unplayed. Don't copy or republish them without asking."],
  [
    "Steam.",
    "We use Valve's Steam Web API under its terms. Unplayed isn't affiliated with or endorsed by Valve. Breaking the Steam Subscriber Agreement through Unplayed can get your access removed.",
  ],
  ["No guarantees.", "The site is provided as is. We don't promise it will always be available, error-free or accurate. That goes for the data we get from Steam too, and Valve makes no promises about it here either."],
  ["Limits on liability.", "To the extent the law allows, Unplayed isn't liable for indirect, incidental or consequential damages from using the site."],
  ["Ending things.", "You can delete your account at any time. We can suspend or close accounts that break these terms."],
  ["Changes.", "We'll post changes here and update the date. Using the site after a change means you accept it. The old site on the wall of the store (v1) is a museum piece, old terms included; these are the ones that count."],
  [
    "Law.",
    <>
      These terms are governed by the laws of the State of California. Questions:{" "}
      <a className="text-unplayed-mint hover:underline" href="mailto:unplayed.wtf@gmail.com">
        unplayed.wtf@gmail.com
      </a>
      .
    </>,
  ],
];

export const TermsDates = () => <>Effective {TERMS_EFFECTIVE}. Replaces the version of December 7, 2026.</>;

/** The terms themselves, shared by the dialog and /terms. */
export const TermsBody = () => (
  <>
    <p>By using Unplayed you agree to these terms. If you don't, please don't use the site.</p>
    {TERMS.map(([title, body], k) => (
      <p key={title}>
        <span className="font-bold text-white">
          {k + 1}. {title}
        </span>{" "}
        {body}
      </p>
    ))}
  </>
);

const TermsOfServiceDialog = ({ open, onOpenChange }: TermsOfServiceDialogProps) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-h-[80vh] max-w-3xl overflow-y-auto">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-2xl font-bold">
          <span className="text-unplayed-mint">Terms of Service</span>
          <span className="text-unplayed-pink">– Unplayed</span>
        </DialogTitle>
        <DialogDescription className="text-sm text-gray-400"><TermsDates /></DialogDescription>
      </DialogHeader>

      <div className="mt-4 space-y-3 text-sm text-gray-300">
        <TermsBody />
      </div>
    </DialogContent>
  </Dialog>
);

export default TermsOfServiceDialog;
