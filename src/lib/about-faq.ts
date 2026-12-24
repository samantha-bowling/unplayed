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
    "How well you actually play what you own, out of 100: how much of your library you've opened (35), how many games you've played in the last 30 days (30), proper sessions, meaning the average time you give a game once you start it (20), and variety (15). It has its own leaderboard, Clean Sweep. If it's high, we salute you. If it's low… you probably have 12 copies of Half-Life and no idea why.",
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
    "It shuffles three sealed cases, each with a game you own and haven't played, and you open one. Set a mood, take three rerolls, or swipe through the Pile to shortlist tonight's options. GIVE ME A REASON pulls a recent positive Steam review. It's like peer pressure, but helpful.",
  ],
  [
    "steam-account",
    "Why do you need my Steam account?",
    "You sign in with Discord or Twitch. Linking Steam lets us read your library, playtime, last-played dates and wishlist. It goes through Steam's own page, so we never see your password.",
  ],
  [
    "empty",
    "Why is my library empty?",
    "Steam only shares it if your profile and your Game details are both set to Public in your Steam privacy settings. Change them, wait a minute, then sync again.",
  ],
  [
    "sync",
    "I bought a game. Where is it?",
    "We check Steam about once a day, when you visit. Can't wait? Press SYNC in your Member file. Buying another one was a bold move, by the way.",
  ],
  ["phone", "Can I use it on my phone?", "Yes, everything but the 3D store, which needs a computer."],
  [
    "public",
    "Who can see my page and my games?",
    "Anyone, member or not, unless you turn Public page off in your Member file. While it's on, people can read your page and walk around your store, where every game you haven't ignored is on the shelves with your hours on the box. You can hide the hours. Prices and your gift list stay hidden until you turn them on. The leaderboard is separate and opt-in.",
  ],
  [
    "visit",
    "Can I walk into someone else's store?",
    "Yes, on a computer, if their page is public. Look for WALK INTO THEIR STORE on their member page. On a phone you can still see the page, and their gift list if they've turned it on.",
  ],
  [
    "look-around",
    "Can I look around first?",
    "Yes. The front page has a picker running on real games members own, and on a computer you can walk into the store with sample stock before joining.",
  ],
  ["supabase", "What's up with that supabase.unplayed.wtf URL when I sign in?", "We use Supabase for our database and sign-in. It's where your account lives."],
  [
    "delete",
    "How do I delete my account?",
    "DELETE ACCOUNT, in the footer or your Member file. It removes your library, scores, picks and notes, and it can't be undone. If you tell us why you left, we keep that, without your name on it. Your games stay on Steam, still unplayed.",
  ],
];

export const CONTACT_EMAIL = 'unplayed.wtf@gmail.com';
