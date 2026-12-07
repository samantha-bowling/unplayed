import { memo } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Mail } from "lucide-react";

interface AboutDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** About & FAQ (answers brought up to date 2026-12-07; review doc "Unplayed copy, Terms & Privacy review"). */
const FAQ: Array<[id: string, q: string, a: React.ReactNode]> = [
  [
    "accuracy",
    "How accurate is this?",
    "We use Steam's public Web APIs to give you a bird's-eye view of your library. It's not 100% precise, but it's a fun way to look at your data. ¯\\_(ツ)_/¯ Did somebody say unplayed Pizza?",
  ],
  ["affiliation", "Is this affiliated with Valve/Steam?", "Nope. We just love Steam (and its APIs). All trademarks are owned by their respective hoarders—I mean holders."],
  [
    "played",
    "What counts as played?",
    "30 minutes or more. Under that, a game is still sealed: it counts as unplayed everywhere on the site.",
  ],
  [
    "dust-score",
    "What's the Dust Score™?",
    "Every unplayed game gathers dust: more if it's old, well reviewed, pricey or from a genre that gathers it fast (strategy, RPG, sim), and much less once you've played it. Your Dust Score is the total. The Dust Report shows exactly where yours comes from, and your grade (A to F) is the average per game, so a big library isn't marked down just for being big.",
  ],
  [
    "clean-score",
    "What's the Clean Score™?",
    "How well you actually play what you own, out of 100: opening sealed games (35), playing anything recently (30), proper sessions of an hour or more (20), and variety (15). It has its own leaderboard, Clean Sweep. If it's high, we salute you. If it's low… you probably have 12 copies of Half-Life and no idea why.",
  ],
  [
    "damage",
    "What's The Damage?",
    "What your library would cost at Steam's prices today, in USD. Not what you paid: Steam doesn't tell us that. Free and delisted games count as $0. Emotional damage not included.",
  ],
  [
    "not-counted",
    "Why does a game say NOT COUNTED?",
    "Software, soundtracks, demos and other extras stay on your shelf but out of every number. You can also ignore a game yourself from the Library.",
  ],
  [
    "picker",
    "How does Tonight's Pick work?",
    "It shuffles three sealed cases and opens one: a game you own and haven't played. Set a mood, take three rerolls, or swipe through the Pile to shortlist tonight's options. GIVE ME A REASON pulls a recent positive Steam review. It's like peer pressure, but helpful.",
  ],
  [
    "steam-account",
    "Why do you need my Steam account?",
    "You sign in with Discord or Twitch. Linking Steam lets us read your library, playtime and last-played dates. It goes through Steam's own page, so we never see your password.",
  ],
  [
    "empty",
    "Why is my library empty?",
    "Steam only shares it if Game details is set to Public in your Steam privacy settings. Change it, wait a minute, then sync again.",
  ],
  ["phone", "Can I use it on my phone?", "Yes, everything but the 3D store, which needs a computer."],
  [
    "public",
    "Who can see my page?",
    "Anyone with the link, unless you turn Public page off in your Member file. The leaderboard is separate and opt-in.",
  ],
  [
    "look-around",
    "Can I look around first?",
    "Yes. The front page has a sample shelf of made-up games, and on a computer you can walk into the store with sample stock before joining.",
  ],
  ["supabase", "What's up with that supabase.unplayed.wtf URL when I log in?", "We use Supabase for our database and sign-in. It's where your account lives."],
];

const AboutDialog = ({ open, onOpenChange }: AboutDialogProps) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-h-[80vh] max-w-3xl overflow-y-auto">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-2xl font-bold">
          <span className="text-unplayed-mint">About</span>
          <span className="text-unplayed-pink">unplayed.wtf</span>
        </DialogTitle>
      </DialogHeader>

      <div className="mt-4 space-y-4 text-sm text-gray-300">
        <p className="text-lg">Got 400 games in your Steam library and no idea what to play? (Yeah, same.)</p>
        <p>
          unplayed is your backlog's worst nightmare and your decision fatigue's best friend. It helps you figure out what to play next from your Steam library
          using actual data—like how long games have been out, genre hoarding tendencies, and what your sealed games are worth at today's Steam prices.
        </p>
        <p>
          We help you embrace the chaos, pick something at random, and maybe—just maybe—finally play that game you bought 6 Steam sales ago. No pressure. No
          judgment. Just good ol' fashioned PC gaming indecision at its finest. Or worst. That's for you to decide.
        </p>
      </div>

      <div className="mt-8">
        <h3 className="mb-4 text-xl font-bold text-unplayed-amber">FAQ (Frequently Avoided Questions)</h3>
        <Accordion type="single" collapsible className="w-full">
          {FAQ.map(([id, q, a]) => (
            <AccordionItem key={id} value={id}>
              <AccordionTrigger className="text-sm font-medium text-unplayed-mint">{q}</AccordionTrigger>
              <AccordionContent className="text-sm text-gray-300">
                <p>{a}</p>
              </AccordionContent>
            </AccordionItem>
          ))}
          <AccordionItem value="more-questions">
            <AccordionTrigger className="text-sm font-medium text-unplayed-mint">I have more questions.</AccordionTrigger>
            <AccordionContent className="text-sm text-gray-300">
              <p className="flex flex-wrap items-center gap-1">
                Cool, we probably have more answers. Email us at
                <a href="mailto:unplayed.wtf@gmail.com" className="ml-1 flex items-center text-unplayed-pink hover:underline">
                  <Mail className="mr-1 h-4 w-4" />
                  unplayed.wtf@gmail.com
                </a>
              </p>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </div>
    </DialogContent>
  </Dialog>
);

// Memoize the AboutDialog to prevent unnecessary re-renders
export default memo(AboutDialog);
