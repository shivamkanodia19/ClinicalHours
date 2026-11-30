/**
 * Real-people clips for the student-facing site (hero, section backdrops).
 * Source: Pexels (free commercial use, no attribution required). Credits are
 * kept in docs/revamp/media-credits.md as a courtesy.
 *
 * Every clip is an 8s muted loop. Serve AV1 first, then H.264, with the
 * 720p H.264 file for small screens or slow connections.
 */
export interface HumanClip {
  id: string;
  alt: string;
  sources: {
    av1: string;
    h264: string;
    h264_720: string;
  };
  poster: string;
  /** Pixel size of the largest (AV1) source. */
  width: number;
  height: number;
  durationSec: number;
  pexelsUrl: string;
  author: string;
}

const clip = (
  n: number,
  data: Omit<HumanClip, "id" | "sources" | "poster">,
): HumanClip => ({
  id: `human-${n}`,
  sources: {
    av1: `/media/human-${n}.av1.mp4`,
    h264: `/media/human-${n}.mp4`,
    h264_720: `/media/human-${n}.720.mp4`,
  },
  poster: `/media/human-${n}.poster.jpg`,
  ...data,
});

export const humanClips: HumanClip[] = [
  clip(1, {
    alt: "A nurse in blue scrubs wraps a blood pressure cuff around the arm of a woman lying in a hospital bed.",
    width: 1920,
    height: 1080,
    durationSec: 8,
    pexelsUrl: "https://www.pexels.com/video/nurse-measuring-patient-s-blood-pressure-6130120/",
    author: "RDNE Stock project",
  }),
  clip(2, {
    alt: "A young man with a stethoscope and ID badge writes in a notebook while an older woman beside him checks her blood pressure.",
    width: 1920,
    height: 1080,
    durationSec: 8,
    pexelsUrl: "https://www.pexels.com/video/a-nurse-writing-down-on-the-notebook-what-the-patient-is-saying-7475239/",
    author: "Antoni Shkraba",
  }),
  clip(3, {
    alt: "A young woman in a flannel shirt fills out a form at a clinic front desk while the receptionist walks her through it.",
    width: 1920,
    height: 1080,
    durationSec: 8,
    pexelsUrl: "https://www.pexels.com/video/nurse-talking-a-patient-6997947/",
    author: "Pavel Danilyuk",
  }),
  clip(4, {
    alt: "A nurse in scrubs and a doctor in a white coat talk in a hospital hallway while other staff chat by an open doorway.",
    width: 1920,
    height: 1080,
    durationSec: 8,
    pexelsUrl: "https://www.pexels.com/video/healthcare-workers-talking-on-hospital-corridor-6130553/",
    author: "RDNE Stock project",
  }),
  clip(5, {
    alt: "Two young caregivers straighten the blanket and check on an older man resting in bed.",
    width: 2560,
    height: 1440,
    durationSec: 8,
    pexelsUrl: "https://www.pexels.com/video/man-and-woman-making-the-patient-s-bed-7522357/",
    author: "Kampus Production",
  }),
];

export const getHumanClip = (id: string): HumanClip | undefined =>
  humanClips.find((c) => c.id === id);
