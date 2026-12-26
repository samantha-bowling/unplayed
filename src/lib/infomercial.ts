/**
 * The 1997 infomercial on YouTube: on the signed-out front page, and on the TV at the back of the store. Both contact
 * YouTube (the no-cookie player) only once someone chooses to watch it, which is what the Privacy Policy says; keep
 * them in step.
 */
const VIDEO_ID = '2dm9TElbozk';
export const INFOMERCIAL_WATCH_URL = `https://youtu.be/${VIDEO_ID}`;
export const INFOMERCIAL_PLAYER_URL = `https://www.youtube-nocookie.com/embed/${VIDEO_ID}?autoplay=1&rel=0&playsinline=1`;
