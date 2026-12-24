/** About & FAQ, shown in the footer's dialog and on /about (answers brought up to date 2026-12-23). */
export const FAQ: Array<[id: string, q: string, a: string]> = [
  [
    "unplayed-games",
    "How do I see which Steam games I haven't played?",
    "Join and link Steam. Your Library opens on the games you own and haven't played, dustiest first, with how old each one is and its price on Steam today.",
  ],
  ["free", "Is it free?", "Yes. No ads, either."],
  [
    "accuracy",
    "How accurate is this?",
    "We use Steam's public Web APIs to give you a bird's-eye view of your library. It's not 100% precise, but it's a fun way to look at your data. ¯\\_(ツ)_/¯ Did somebody say Unplayed Pizza?",
  ],
  ["affiliation", "Is this affiliated with Valve/Steam?", "Nope. We just love Steam (and its APIs). All trademarks are owned by their respective hoarders—I mean holders."],
  [
    "played",
    "What counts as played?",
    "30 minutes or more. Under that, a game is still sealed: it counts as unplayed everywhere on the site.",
  ],
  [
    "dust-score",
    "What's the Dust Score?",
    "Every unplayed game gathers dust: more if it's old, well reviewed, pricey or from a genre that gathers it fast (strategy, RPG, sim), and much less once you've played it. Your Dust Score is the total. The Dust Report shows exactly where yours comes from, and your grade (A to F) is the average per game, so a big library isn't marked down just for being big.",
  ],
  [
    "clean-score",
    "What's the Clean Score?",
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
    "Yes. The front page has a picker running on real games members own, and on a computer you can walk into the store with sample stock before joining.",
  ],
  ["supabase", "What's up with that supabase.unplayed.wtf URL when I sign in?", "We use Supabase for our database and sign-in. It's where your account lives."],
];

export const CONTACT_EMAIL = 'unplayed.wtf@gmail.com';
