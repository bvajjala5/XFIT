import { navigateBack } from '@/lib/navigateBack'
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

export default function Terms() {
  const navigate = useNavigate();
  return (
    <div className="min-h-dvh-screen bg-background">
      <div className="sticky top-0 z-10 bg-background/80 backdrop-blur border-b border-border/40 pb-3 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[calc(0.75rem+var(--safe-top))] flex items-center gap-3">
        <button onClick={() => navigateBack(navigate, '/')} aria-label="Go back" className="p-2 rounded-xl hover:bg-secondary/50 transition-colors"><ArrowLeft className="w-5 h-5" aria-hidden="true" /></button>
        <h1 className="font-bold text-lg">Terms of Service</h1>
      </div>
      <main className="max-w-2xl mx-auto px-6 pt-8 pb-[calc(2rem+env(safe-area-inset-bottom))] space-y-6 text-sm text-muted-foreground leading-relaxed">
        <p className="text-xs">Last updated: December 2026</p>
        <section className="space-y-2"><h2 className="text-base font-semibold text-foreground">1. Acceptance of Terms</h2><p>By using Uttar Fitness, you agree to these Terms of Service.</p></section>
        <section className="space-y-2"><h2 className="text-base font-semibold text-foreground">2. Use of Service</h2><ul className="list-disc pl-5 space-y-1"><li>Uttar Fitness is a fitness tracking application for personal use</li><li>You must be at least 13 years old to create an account and use Uttar Fitness</li><li>You must provide accurate information when creating your account</li><li>You must not use Uttar Fitness for any unlawful purpose</li></ul><p>Uttar Pro is an optional subscription. Review the price and renewal terms shown before subscribing.</p></section>
        <section className="space-y-2"><h2 className="text-base font-semibold text-foreground">3. Health Disclaimer</h2><p>Uttar Fitness is not a medical application. Always consult a qualified healthcare professional before starting any fitness program.</p></section>
        <section className="space-y-2"><h2 className="text-base font-semibold text-foreground">4. AI Features</h2><p>Uttar Fitness uses Google Gemini AI for features such as workout and meal suggestions, chat, food-photo identification, run-import notes and form-check tips. Responses are AI-generated, may be inaccurate, and should not replace professional medical or fitness advice. You review AI suggestions before anything is saved.</p></section>
        <section className="space-y-2"><h2 className="text-base font-semibold text-foreground">5. Community Content</h2><p>The Community feed shows workouts that users have chosen to share. There is zero tolerance for objectionable content. Do not share content that is unlawful, hateful, harassing, sexually explicit, violent, or otherwise offensive. You keep ownership of your workouts and give us permission to display shared workouts in the app. We may remove shared content and suspend accounts that break these rules. To report a shared workout or user, use the flag icon on the workout or email bhanu.charan.vajjala@gmail.com.</p></section>
        <section className="space-y-2"><h2 className="text-base font-semibold text-foreground">6. Copyright</h2><p>We respect intellectual property rights. To report content you believe infringes your copyright, follow the notice steps in our Privacy Policy and email bhanu.charan.vajjala@gmail.com.</p></section>
        <section className="space-y-2"><h2 className="text-base font-semibold text-foreground">7. Contact</h2><p>Questions? Email us at bhanu.charan.vajjala@gmail.com</p></section>
        <section className="space-y-2"><h2 className="text-base font-semibold text-foreground">8. Third-party content</h2><p>Exercise animation demos in Uttar Fitness are provided by <a href="https://vitalanimations.com" target="_blank" rel="noopener noreferrer" className="underline text-foreground/80">Vital Animations</a> and used under license.</p></section>
      </main>
    </div>
  );
}
