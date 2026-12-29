export type TestimonialText = string | { text: string; href: string };

export interface Testimonial {
  id: string;
  name: string;
  /** X handle; the avatar lives at /testimonials/<handle>.jpg */
  handle: string;
  verified: boolean;
  body: TestimonialText[];
}

// Posts are stored here rather than fetched from X at render time: X's embed API started
// returning 403 in December 2026 and every card turned into "Tweet not found".
// Copy posts verbatim, and only include ones whose claims about the product are accurate
// (e.g. no "free plan/tier" posts: Rybbit has a trial, not a free tier).
export const testimonials: Testimonial[] = [
  {
    id: "1991296442611184125",
    name: "Agnay Srivastava",
    handle: "AgnaySrivastava",
    verified: true,
    body: [
      "Love how lightweight Rybbit Analytics is compared to Posthog. Its open source, provides session replays, real-time data and is perfect for our 0->1 startup. Shoutout to the dev ",
      { text: "@yang_frog", href: "https://x.com/yang_frog" },
      " ! Screenshots below!",
    ],
  },
  {
    id: "1921928423284629758",
    name: "Vlad Cx",
    handle: "vladcx",
    verified: true,
    body: ["Rybbit is undeniably the best open-source analytics available"],
  },
  {
    id: "2000974573005889706",
    name: "Vu Nguyen",
    handle: "hoangvuzxc12",
    verified: true,
    body: ["Moved to rybbit analytics. Happy with it so far!"],
  },
  {
    id: "1927817460993884321",
    name: "Marcelo granzotto",
    handle: "_mgztt",
    verified: false,
    body: [
      "Fully switched from PostHog to Rybbit in the past month. I had been using PostHog on 15+ Next.js projects and was encountering issues with speed and page loads. With Rybbit, most of the transition involved cleaning up code and adding the no-brainer single-line script tag.",
    ],
  },
  {
    id: "1920899082253434950",
    name: "Teygeta",
    handle: "vitto_gi_",
    verified: false,
    body: ["My favourite open source and privacy friendly alternative to Google Analytics: Rybbit"],
  },
  {
    id: "2000788904778326334",
    name: "Felix Devon",
    handle: "future_dev_",
    verified: true,
    body: [
      "Hi bill yang, thanks a lot for making this wonderful product. I can convince someone to invest with me by just showing them rybbit dashboard.\n\nYou are very underrated and should gain more recognition. Good luck mate!",
    ],
  },
  {
    id: "1976495558480232672",
    name: "Kaden Reese",
    handle: "kdenreese",
    verified: false,
    body: [
      "What happened to my DataFast?\n\nWell this isn’t DataFast and nothing happened to my Rybbit\n\nBut why is no one mentioning this free open source analytics tool that has a lot of great features (no fun people icons that I know of)?\n\nSpent a little bit setting up custom events but👨🏼‍💻🤷🏼‍♂️ ",
    ],
  },
  {
    id: "1977471983278535071",
    name: "MorisDev",
    handle: "moris_dev",
    verified: false,
    body: [
      "Just self-hosted Rybbit for analytics to see what is happening in the ",
      { text: "airarcade.top", href: "http://airarcade.top" },
      " 🕹️\n\nI can see:\n\n- Sessions, unique users, page views 📊\n- RealTime functionality 🎲\n- Session Replay 🎥\n- Goals for pages and events 🎯\n\nI personally recommend it 🚀",
    ],
  },
  {
    id: "1982378431166963982",
    name: "Muhammed Milan",
    handle: "itsmilan090",
    verified: true,
    body: [
      "I have been using @__rybbit  on our app for almost a week now and it's 10x better than Google Analytics and most Paid stuff out there",
    ],
  },
  {
    id: "2009548405488615871",
    name: "Mircea Rilă",
    handle: "zawasp",
    verified: true,
    body: [
      "Not anymore. I switched to Rybbit because it's way easier to look at all my apps at a glance.\nHave a look - it's awesome and self-hostable.",
    ],
  },
  {
    id: "1920470706761929048",
    name: "karthik",
    handle: "karthikforsure",
    verified: false,
    body: [
      "Tried Rybbit - the open-source, privacy-friendly alternative to Google Analytics.\nBlown away by how intuitive it is easily 10x simpler to set up and use.\nIf you’re done with cookies and complexity, give it a spin.\n",
      { text: "#PrivacyFirst", href: "https://x.com/hashtag/PrivacyFirst" },
      " ",
      { text: "#Analytics", href: "https://x.com/hashtag/Analytics" },
      " ",
      { text: "#OpenSource", href: "https://x.com/hashtag/OpenSource" },
    ],
  },
  {
    id: "1970265809122705759",
    name: "Haste",
    handle: "hastes",
    verified: true,
    body: [
      "OSS Highlight: Rybbit Analytics.\n\nWithout a doubt the best replacement for Google Analytics I have found. No annoyances, no missing features that magically are only missing in the open source version. Fantastic UI/UX. 10/10.\n\n",
      { text: "github.com/rybbit-io/rybb…", href: "https://github.com/rybbit-io/rybbit" },
    ],
  },
  {
    id: "1979830490006974510",
    name: "Krish",
    handle: "krishnalpanara",
    verified: true,
    body: [
      "I recently shifted from Plausible to @__rybbit , was sad to see that Plausible doesn't any real data to export but still worth it for the insights that Rybbit gives and their discord community is always lively and helpful if you get stuck somewhere.",
    ],
  },
];
