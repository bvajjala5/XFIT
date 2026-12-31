import { navigateBack } from '@/lib/navigateBack'
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import usePageMeta from '@/hooks/usePageMeta';

const RELEASES = [
  {
    date: '2026-12-31',
    title: 'XP bonuses now shown clearly for habits and challenges',
    items: [
      'Daily habits now pay +15 XP once a day when your workout (or rest day), check-in and meal are complete.',
      'Weekly challenges in Achievements pay +25 XP for each selected challenge you complete that week.',
      'Group consistency challenges now pay +50 XP when you reach the target — once per challenge.',
      'The How XP works guide, Health XP preview and group challenge screens now list these bonuses and the 100 XP daily cap. Everything stays server-verified, and manual health entries never earn XP.',
    ],
  },
  {
    date: '2026-12-14',
    title: 'Cleaner setup, steadier tour, more native Android feel',
    items: [
      'Onboarding now guides you through setup without a “set up later” detour. You can change your choices anytime in Profile settings.',
      'The Uttar AI show-around tour is steadier: it stays on “Next” while stops remain, waits for tab changes, skips missing steps, and no longer closes unexpectedly. Its self-intro now mentions that long-pressing the icon starts a show-around.',
      'First run now starts with Uttar AI: the show-around introduces the app, then asks you to tap Check-in on your own. Uttar AI explains each answer inside the sheet, and the tour continues from the next stop when you finish or skip.',
      'Stats charts are easier to read and more accurate: activity follows the selected range with properly spaced labels, All time rolls up by month, and Weekly Volume always shows the last eight calendar weeks with empty weeks kept as zero bars.',
      'Readiness now has a home: today’s check-in becomes a 0–100 score with a short explanation and a 7-check-in trend at the top of Insights → Health → Overview.',
      'Uttar AI now knows the newer parts of the app — readiness, progress check-ins, friend groups, challenges, Focus Mode, and the show-around — so it can point you to the right screen.',
      'Home shows burned calories as a weekly total instead of comparing it to an invented target, so it can’t be mistaken for your daily food calorie goal.',
      'Re-running setup no longer rewrites goals you did not change, so a saved value such as active calories is not reset to its default.',
      'Workouts is easier to scan: a recommended “Start here” card appears first, with a collapsed Browse all workouts section when you want the full library.',
      'Deleting an account now shows a clear deleting screen and handles re-auth more safely; local app data is cleared after deletion.',
      'Android app feel improvements: themed status bar, hardware back handling, light haptics for key actions, and smoother touch behavior.',
      'AI limit messages now tell you when the daily limit resets.',
    ],
  },
  {
    date: '2026-12-13',
    title: 'Friend groups, private check-ins, sharper Focus',
    items: [
      'Rank has a new Groups tab: create a private group of up to 20 friends, share its eight-character code, and see each member’s XP. One group at a time keeps the list easy to read and leave.',
      'Consistency challenges let a group run a 7, 14 or 30-day target for workouts, active days, or health-synced steps. Scores are counted on our servers from saved workouts and synced health data only — manual entries never count. Tap refresh to update the board.',
      'Health Hub has a new Progress tab for private progress check-ins: weight, waist, chest, arms and thighs, an optional photo and a note. Everything stays in your account and is never shown to friends or on a leaderboard. Add a photo, save it compressed on your device, and delete any check-in with one tap.',
      'Health Connect now connects per device. If the account was connected on another phone, this device shows “Connect on this phone” instead of a misleading Connected state, and a successful sync marks the device as ready.',
      'Focus Mode now shows a live countdown for the unlock window and the exact time your chosen apps lock again. A completed check-in no longer says “in-app only” after a reload when apps were actually locked; a check-in without app locking now says so plainly.',
      'Camera rep counting is steadier: joint angles are smoothed, the squat, push-up, curl and press thresholds are more forgiving, and the live cue tells you which half of the rep to do next. A single odd frame no longer flickers the counter.',
      'Health Hub is simpler: the old “Connect a Fitness Device” card is replaced by one compact sync/connect control.',
      'Step XP is now explained in place: steps earn 1 XP per 1,000 steps (max 20), so a short walk under 1,000 steps is still 0 XP. That is intended, not a bug.',
    ],
  },
  {
    date: '2026-12-06',
    title: 'Full-screen Profile, cleaner Rank, stricter Focus Mode',
    items: [
      'Profile now opens as the full-screen sheet from every entry point — the avatar, health links, the Rank page and Focus Mode — instead of sometimes landing inside the tab layout.',
      'Rank no longer shows a back arrow, since it already has its own tab.',
      'Focus Mode now uses dropdowns for the movement and the rep target. Only eligible movements are listed, so the movement you pick is recorded exactly, instead of guessing from free text or a misspelling.',
      'Focus Mode now counts reps with the on-device camera and completes the check-in automatically at your target. The manual +/- buttons are gone for eligible movements, and no video or landmarks leave your phone.',
      'Focus Mode, Workout History and Personal Records now open as their own full-screen pages without the tab bar, with a back arrow that returns to the full-screen Profile.',
      'Food logging has a new “Log from a photo” option for meals without a barcode. The photo is sent to Uttar AI (Google Gemini) to identify foods, then discarded; every item and gram amount is matched to the local food database and you review it before it is added. Barcode scanning and search are unchanged.',
      'Home’s “Start a workout” list now shows three sessions at most, with the suggestion softly highlighted. The suggestion follows your goal, experience level, preferred training types, session length and recent history instead of always defaulting to the same workout.',
      'Workout calories now follow the time you actually spend. Shortening a session no longer awards the full workout’s estimate — a one-minute version of Core Crusher now counts a few calories instead of 200+ — and the shortest duration per exercise is now 30 seconds instead of 15.',
    ],
  },
  {
    date: '2026-12-04',
    title: 'Health sources and the Rank preview',
    items: [
      'Profile now has a Health data card with separate Connect options for Apple Health and Google Health, so you can choose one or both. Your choice is remembered on this device and in your profile.',
      'A one-time notification reminds you to connect Apple Health or Google Health after setup; it disappears on its own instead of sitting on Home. Turning on the leaderboard now requires a connected health source, because step-based XP and the Rank tab need one.',
      'Profile now has Focus Mode (in-app only): a manual check-in gate with honest copy and an off switch. It does not lock other apps, and emergency calling is never blocked. (App locking in the Android app followed — see the 2026-12-13 entry above.)',
      'The Rank preview now explains friend codes, leagues instead of a raw top-100, and the block/report/profile-visibility controls that arrived with the social layer on 2026-12-13 (see above).',
      'Health sync copy now says Google Health (Health Connect, Android) and Apple Health (HealthKit, iOS) explicitly, and repeats that access stays opt-in, read-only and on-device.',
      'Stats empty states now explain that a wider date range may help, and a note clarifies that streak is always live while the other totals follow the selected range.',
    ],
  },
  {
    date: '2026-11-30',
    title: 'Android status-bar spacing',
    items: [
      'The packaged Android app now keeps screens below the status bar on edge-to-edge phones. Profile, Home and every sheet start under the battery and notification icons instead of overlapping them.',
    ],
  },
  {
    date: '2026-11-28',
    title: 'Clearer controls and a calmer look',
    items: [
      'Buttons and navigation tiles now have visible surfaces, stronger spacing, and clearer active states so you can tell a control from a label at a glance.',
      'The navigation rail floats away from the screen edges on desktop and mobile, with rounded transparent surfaces instead of a white bar.',
      'The workout player now fits on one phone screen: tap the timer to pause or resume, use plus/minus to adjust time or reps, and one adaptive Complete set / Next exercise button replaces the separate typed-time box, Apply button and next button.',
      'Camera counting and optional weight now sit in a compact row above the main action, with the exercise demo kept below the timer.',
      'Player spacing, timer size and demo size now scale with the device: compact on short phones and roomier on tall ones, while still fitting one screen.',
      'The pre-workout page now centres the workout title above the Duration, Calories, Level and Equipment cards, with the back arrow beside the title.',
      'Reps exercises without camera counting can now use opt-in voice counting: tap the mic chip and say the next rep number. It waits for English numbers, shows what it heard, stops when you pause, and plus/minus remain available. The app does not record or store audio.',
      'The run tracker now has a close control on every screen, including an active run. Leaving mid-run asks first and returns to the screen you came from.',
      'Profile now has one Customization card for theme and an accent choice: Neutral ink or any custom colour, with colour kept for CTAs, active states and the centre AI action.',
      'The loading logo now sits directly on the app background without a tile or box, and the U keeps spinning inside the emblem.',
      'Sign-in now explains the whole app — AI coaching, plans, nutrition, health and progress — instead of three short labels.',
      'New accounts now set the numbers behind Insights → My Goals during setup, then get a short tour and a few training questions. Those goals can be changed any time on the Insights page.',
      'The mobile navigation is now a floating frosted-glass pill with a detached dark AI action, like a native iOS app, and the greeting sits safely below the status bar.',
      'Accent-coloured labels and icons now share one ink token, so a custom colour reaches every intended label, icon and glyph without tinting ordinary cards or body text.',
      'Every tab and page now opens at the top. Reopening the tab you are already on also returns to the top.',
      'In-flow cards no longer use backdrop blur, so headings such as “Good afternoon” stay crisp in Safari on iPhone.',
      'The pre-workout stats now wrap into two rows on phones, so “Intermediate” and long equipment names stay inside their own tiles.',
      'The top of the app is crisper: in-flow cards are opaque and their entrance animations no longer leave composited layers on iOS.',
      'Minutes and calories icons, the Plan and Run quick links, Uttar AI, the active tab and the AI mode chips now follow your chosen accent.',
      'The Customization card on Profile is collapsed by default; tap its header to open theme and accent choices.',
      'Jump Squats in Athletic HIIT Cardio now use a bundled vector coaching loop: clean line art, smooth motion trails, accented working muscles and synced form cues. It works offline and follows your chosen accent.',
      'Duration sliders and edited duration tags on the pre-workout page now follow the chosen accent.',
      'Workout minutes now come from one shared calculation, so cards, the weekly plan picker, the pre-workout page, the start button and the player agree — including Core Crusher.',
      'Voice cues now use a single natural US English coach voice, and the voice picker has been removed.',
      'Voice rep counting now reacts as soon as it hears the next number instead of waiting for the end of a sentence, while still accepting only the exact next rep, and the site now explicitly allows microphone use for it.',
      'Home, History, Stats and Profile now share one workout-log source, so the same completed sessions and offline-saved workouts appear everywhere. Very short under-10-second sessions are excluded from completed totals, and failed loads show a retry message instead of zero.',
      'Home weekly targets now follow your saved goals: workouts and minutes show what you chose in My Goals, while active calories uses your daily goal × 7. “This week” resets every Sunday instead of rolling seven days.',
      'Fast consecutive voice reps no longer get merged into “12”: the counter now understands that “1” followed by “2” means two reps, without accepting a number that skips ahead.',
      'The original home, health, stats, workouts and profile screen previews now drift automatically on both the landing page and the sign-in page; swipe or drag left and right to browse them yourself.',
      'Home-screen web apps on iPhone now use an opaque status bar so the greeting and name stay crisp instead of softening under a translucent bar.',
      'The between-exercise break now shows and demonstrates the upcoming exercise, and coaching no longer announces the exercise you just finished after introducing the next one.',
      'Hiding the exercise demo now gives the timer and controls the space it used to take, with larger numbers and buttons that still fit one phone screen.',
      'Uttar AI now adds short, data-grounded snippets on Home, workout details, the workout completion screen, and Insights. Each one uses your training counts and goals, falls back to clear text if AI is unavailable, and never reads health data or writes anything by itself.',
      'Uttar AI chat now has Next actions buttons for starting a workout, updating My Goals, and adjusting your weekly plan. They only take you to the right screen; you still confirm every change.',
      'Uttar AI can now suggest a weekly-plan adjustment after a missed session. The move is shown for review and only applied when you tap Apply.',
      'The workout player can show a short adaptive cue from set, rep and timing state. It never speaks by itself and never changes your session.',
      'My Goals now offers a suggestion based on your training history. Accept saves it; Edit opens the existing goal row. Nothing changes until you confirm.',
      'Workout details can suggest a shorter workout of the same type, and Workout History can compare a session with a similar past one. “Ask Uttar AI” opens the chat with your question already typed, ready for you to send.',
      'Nutrition search now understands typed amounts such as “2 eggs” or “200g chicken”. Uttar AI can also read a messy meal description into an editable list; every food is matched locally and nothing is logged until you tap Add to Log.',
      'Run imports now include a count-only Uttar AI check that flags unusual rows without sending file contents, dates, or row values.',
      'Daily check-in now includes stress and an optional Uttar AI suggestion built from broad readiness buckets. It stays manual only — no Health Connect or Apple Health reading happens automatically.',
      'Form check now reviews one still only when you tap Capture, returns two or three practical tips, and never records or stores frames.',
      'Home now shows one Today’s Focus card with your next workout, nutrition target, small habit and a grounded Uttar AI tip. The X hides that message until your focus changes, then it returns automatically.',
      'Form check now shows a quick good-light / whole-body / steady-phone checklist, and voice counting now states that it is experimental, US English only and next-number-only while keeping +/− available.',
      'Your chosen accent now reaches the Profile settings, Workout History and Personal Records icons, plus the workout type chip on the pre-workout page.',
      'The Uttar AI clear-chat confirmation now uses the normal card surface and readable foreground text instead of low-contrast orange.',
      'Starting a workout now shows a 3–2–1 countdown before the timer begins, so you can get ready instead of losing the first seconds.',
    ],
  },
  {
    date: '2026-11-24',
    title: 'Trust tools and a calmer player',
    items: [
      'Food results now show where each entry came from, and you can keep an on-device correction when a label looks wrong.',
      'You can export your Uttar Fitness data as a JSON file from Profile.',
      'Added this changelog and a status page with links to the services Uttar relies on.',
      'Workout controls moved into one gear menu; the set counter is centered and the demo/body map fits small screens properly.',
      'Past runs can be imported from CSV, GPX, or TCX files, including Strava exports. Drop several files at once, download samples, and preview everything on your device before saving. Re-importing the same activity will not create duplicates.',
      'Profile photos now load at a higher resolution, so your picture looks sharp on high-density screens.',
      'Small fixes: closing the Google sign-in popup no longer shows an error, workout history shows a loading state, and demo/privacy copy matches what the app actually does.',
      'The installable app now uses a pure black splash colour instead of a leftover blue tint.',
      'The Run Tracker title is readable in Light mode and now clears off the screen once a run starts.',
      'Tempo cues now live in the workout gear menu, and hiding the demo no longer leaves an “exercise demo is hidden” message.',
      'The small input button now says “Apply” so it is clear it changes the typed reps or time without ending the set.',
      'Share buttons now open the device share sheet with a real link; on desktop they copy the link instead of failing. Custom workouts can also be shared from the three-dot menu in Workouts.',
      'Shared workout links open a preview anyone can add to their own workouts. The link carries the workout itself, so nothing is published to the community list without your say-so.',
      'Removed an invalid metadata link and added a real Android asset-links file so app links and a TWA can verify.',
      'Import and export tools now live under Profile → Advanced / Data tools instead of cluttering the Run and Workouts screens. Native health sync in the Android app is opt-in and permission-based.',
      'Uttar AI stays included with every account — no payment, subscription, or top-up is required.',
      'Added an Admin Control Hub analytics view for AI usage, engagement, retention, runs, nutrition, reliability and safety. Health data appears only as counts — never raw values.',
    ],
  },
  {
    date: '2026-11',
    title: 'Auto theme and a shared preview theme',
    items: [
      'Added Auto mode, which switches between Light and Dark at 7am and 7pm using your device clock.',
      'The landing page and demo now share one preview theme, while Login stays light.',
      'Theme changes cross-fade instead of snapping.',
    ],
  },
  {
    date: '2026-10',
    title: 'Guided workout foundations',
    items: [
      'Animated exercise demos, body maps, timers, reps, rest periods and personal records are available in the full app.',
      'Added weekly planning, nutrition logging with Open Food Facts, and GPS-mapped runs.',
    ],
  },
];

export default function Changelog() {
  const navigate = useNavigate();
  usePageMeta({
    title: 'Changelog — Uttar Fitness',
    description: 'A plain-language record of what changed in Uttar Fitness and when.',
    path: '/changelog',
  });

  return (
    <div className="min-h-dvh-screen bg-background">
      <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-border/40 bg-background/80 pb-3 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[calc(0.75rem+var(--safe-top))] backdrop-blur">
        <button onClick={() => navigateBack(navigate, '/')} aria-label="Go back" className="rounded-xl p-2 hover:bg-secondary/50 transition-colors"><ArrowLeft className="h-4 w-4" aria-hidden="true" /></button>
        <h1 className="text-lg font-bold">Changelog</h1>
      </div>
      <main className="mx-auto max-w-2xl space-y-6 px-6 pt-8 pb-[calc(2rem+env(safe-area-inset-bottom))] text-sm leading-relaxed text-muted-foreground">
        <p className="text-xs">Uttar Fitness is a newer app. This page is our honest record of what shipped, not a marketing claim.</p>
        {RELEASES.map((release) => (
          <section key={release.date} className="space-y-2 rounded-2xl glass p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold text-foreground">{release.title}</h2>
              <time className="text-xs text-muted-foreground">{release.date}</time>
            </div>
            <ul className="list-disc space-y-1.5 pl-5">
              {release.items.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </section>
        ))}
        <section className="space-y-2">
          <h2 className="text-base font-semibold text-foreground">How releases happen</h2>
          <p>Every change goes through lint, automated tests and a production build before it reaches the live site. We keep this changelog updated as features ship.</p>
        </section>
      </main>
    </div>
  );
}
