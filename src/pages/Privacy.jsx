import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

export default function Privacy() {
  const navigate = useNavigate();
  return (
    <div className="min-h-dvh-screen bg-background">
      <div className="sticky top-0 z-10 bg-background/80 backdrop-blur border-b border-border/40 pb-3 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[calc(0.75rem+var(--safe-top))] flex items-center gap-3">
        <button onClick={() => navigate(-1)} aria-label="Go back" className="p-2 rounded-xl hover:bg-secondary/50 transition-colors"><ArrowLeft className="w-5 h-5" aria-hidden="true" /></button>
        <h1 className="font-bold text-lg">Privacy Policy</h1>
      </div>
      <main className="max-w-2xl mx-auto px-6 pt-8 pb-[calc(2rem+env(safe-area-inset-bottom))] space-y-6 text-sm text-muted-foreground leading-relaxed">
        <p className="text-xs">Last updated: December 2026</p>
        <section className="space-y-2"><h2 className="text-base font-semibold text-foreground">1. Introduction</h2><p>Welcome to Uttar Fitness, developed by Bhanu Vajjala. We are committed to protecting your personal information.</p></section>
        <section className="space-y-2"><h2 className="text-base font-semibold text-foreground">2. Information We Collect</h2><ul className="list-disc pl-5 space-y-1"><li>Google account info (name, email, profile photo)</li><li>Workout logs, health metrics, nutrition data, fitness goals</li><li>Text you submit to Uttar AI (sent to Google Gemini to generate an answer)</li><li>Form-check camera frames you choose to capture, and food photos you choose to take for photo logging (sent to Google Gemini to generate the answer or identify foods, and not retained by Uttar Fitness)</li><li>Run files you choose to import (parsed on your device before saving)</li><li>Anonymous daily counts of feature use, such as workout starts and AI requests — never raw health values or message content</li><li>Your age-band confirmation, kept only on this device and never sent to our servers</li></ul></section>
        <section className="space-y-2"><h2 className="text-base font-semibold text-foreground">3. Age Requirement</h2><p>Uttar Fitness is intended for people aged 13 and over. We ask you to confirm your age band before an account is created, and we do not knowingly collect personal information from children under 13. If you believe a child under 13 has signed up, email us at bhanu.charan.vajjala@gmail.com and we will delete the account and its data.</p></section>
        <section className="space-y-2"><h2 className="text-base font-semibold text-foreground">4. How We Use Your Information</h2><ul className="list-disc pl-5 space-y-1"><li>To provide and improve the Uttar Fitness service</li><li>To personalize your fitness experience</li><li>To show your imported runs alongside runs recorded in the app</li><li>To power AI coaching via Google Gemini</li></ul><p>We do not run session replay, record keystrokes or form input, or use your data for advertising.</p></section>
        <section className="space-y-2"><h2 className="text-base font-semibold text-foreground">5. Data Storage</h2><p>Your account data is stored securely using Google Firebase. We do not sell your personal data to third parties. Fonts are served from our own domain rather than Google Fonts, so visiting our site does not send your IP address to a font provider.</p></section>
        <section className="space-y-2"><h2 className="text-base font-semibold text-foreground">6. Third-Party Services</h2><ul className="list-disc pl-5 space-y-1"><li>Google Firebase</li><li>Google Gemini AI</li><li>Open Food Facts</li><li>USDA FoodData Central</li></ul></section>
        <section className="space-y-2"><h2 className="text-base font-semibold text-foreground">7. Marketing Email</h2><p>We do not send marketing, promotional or newsletter emails, and we do not have a subscription email list. The only email you will receive from us is a reply to a message you send us. Uttar AI is included free with every account — there is no paid plan, renewal, or checkout.</p></section>
        <section className="space-y-2"><h2 className="text-base font-semibold text-foreground">8. Data Deletion</h2><p>You can delete your account and all data at any time from the Profile tab.</p></section>
        <section className="space-y-2"><h2 className="text-base font-semibold text-foreground">9. Copyright (DMCA) Notices</h2><p>If you believe content in Uttar Fitness infringes your copyright, email bhanu.charan.vajjala@gmail.com with: (1) your name and contact details, (2) identification of the copyrighted work, (3) the material you believe infringes and where it appears, (4) a statement that you believe the use is not authorized, (5) a statement under penalty of perjury that you are authorized to act on the copyright owner's behalf, and (6) your physical or electronic signature. We will review and respond to complete notices.</p></section>
        <section className="space-y-2"><h2 className="text-base font-semibold text-foreground">10. Contact</h2><p>Questions? Email us at bhanu.charan.vajjala@gmail.com</p></section>
      </main>
    </div>
  );
}
