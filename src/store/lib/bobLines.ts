import type { WhyRoomId } from './backlogRooms';

/**
 * What Bob says when you talk to him in the Backlog. He's upbeat and happy to be here (SAM's the opposite), and in a
 * room he talks about that room. His first words in each room (what the room is) live with the room, in its beat.
 */
export const BOB_ROOM_LINES: Record<WhyRoomId, string[]> = {
  tried: [
    'Every sock in here has a partner. Somewhere! I believe that.',
    "The basket stays on if you don't think about it. Don't make me think about it!",
    "Warm laundry! Smell that? That's a second chance.",
    'I read all the care labels! They all say try again.',
    "You tried it once! That's one more than none.",
  ],
  free: [
    'Free mail! Best price there is for mail.',
    'This whole sack cost zero dollars! It weighs a lot more than that.',
    "I wave at the hopper every morning. One day it's waving back!",
    "Nobody's opened a single one! The suspense is incredible.",
    "I sorted these by how excited I am! It's one pile.",
  ],
  mood: [
    "The plastic ones get water too! It's only fair.",
    "What mood are you in? Don't tell me! Okay, tell me.",
    'Wide collar day! Every day in here is wide collar day.',
    'I sat in the pit once. Lost a whole afternoon! Great afternoon.',
    'The lava lamp did a really big one earlier! You just missed it.',
  ],
  big: [
    "The backpack's all snacks! There's a smaller backpack in there. Also snacks.",
    'I named the fire! Say hi to Dennis.',
    "Two whole days with no plans! Can you imagine? I'm imagining it.",
    "I know one knot! It's holding up the tent. Don't look at the tent.",
    'Something was blinking in the trees! I waved.',
  ],
  friends: [
    "They're just running late! Since we opened. Any minute now!",
    'I practiced yelling surprise. I surprised myself!',
    "One of these balloons is my favorite! I'm not saying which. They can hear.",
    "There's cake! I'm guarding it. Mostly from me.",
    "Player two? You? Really? Best party we've ever had!",
  ],
  bin: [
    "Everything must go! Except the gnome. The gnome's family.",
    "Cash box is empty! That's just more room for cash.",
    "I'll knock a dollar off! Two dollars! I'm terrible at this.",
    'Somebody almost bought a lamp once! What a morning.',
    "That's a good price! They're all good prices. I wrote them!",
  ],
};

/** Everything he might say in a room, in turn: its own lines, then the ones he'd say anywhere. */
export const bobRoomLines = (room: WhyRoomId, oldestSealed?: string): string[] => [
  ...BOB_ROOM_LINES[room],
  oldestSealed ? `One day I'm opening ${oldestSealed}! Big day. Not today.` : "One day I'm opening one! Big day. Not today.",
  'You came back here on purpose? Best day!',
];

/** Back in the Lobby on a later visit: you're checked in and the door's already open. */
export const BOB_WELCOME_BACK = [
  "Welcome back! Door's open. Your file's on the ledge!",
  'You again! Best news all day. Go on through!',
  "A regular! No ticket for you. Door's open!",
];
