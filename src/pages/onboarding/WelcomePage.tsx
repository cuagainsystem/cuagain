import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react';
import { Button } from '../../components/common/Button';
import { Logo } from '../../components/common/Logo';
import { PageLoader } from '../../components/common/PageLoader';
import { useAuth } from '../../hooks/useAuth';
import { completeOnboarding } from '../../services/profileService';
import { isAdminRole } from '../../types/database';
import { ROUTES } from '../../utils/routes';
import styles from './WelcomePage.module.css';

type Step = { title: string; text: string; points: string[]; image: string };

const STEPS: Step[] = [
  {
    title: 'Welcome to CUAgain',
    text: 'Lost something? Find it again. CUAgain is where Capitol University students and staff report missing belongings and discover items that were found on campus.',
    points: ['One place for lost and found items', 'Made for the Capitol University community'],
    image: '/onboarding/pose-1.webp',
  },
  {
    title: 'Report what you lost or found',
    text: 'Add a few details and a clear photo. A good report is the fastest way back to its owner.',
    points: ['Pick lost or found, then add the place and date', 'Possible matches appear on your own reports'],
    image: '/onboarding/pose-2.webp',
  },
  {
    title: 'Find it, claim it, collect it',
    text: 'Browse the Campus item board or search by photo. If something is yours, send a claim with proof.',
    points: ['An administrator reviews every claim', 'Collect your item with a handover code'],
    image: '/onboarding/pose-3.webp',
  },
  {
    title: 'Stay in touch, stay safe',
    text: 'Message the person who posted an item once they accept, and use Community Chat to help each other out.',
    points: ['Never share phone numbers or ID details', 'Use Report if anything looks unsafe'],
    image: '/onboarding/pose-4.webp',
  },
];

/*
  The welcome tutorial: four short screens, shown once. It is optional. Skip is in the top right
  of every screen, works at once with no confirmation, and saves the same "done" flag as finishing.
  It sits after sign-in and email checks, so it never stands in for them.
*/
export function WelcomePage() {
  const { user, profile, profileStatus, markOnboardingDone } = useAuth();
  const navigate = useNavigate();
  const [index, setIndex] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);

  // Move reading focus to the new screen's heading, but not on the very first load.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [index]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
      if (event.key === 'ArrowRight') setIndex((i) => Math.min(i + 1, STEPS.length - 1));
      if (event.key === 'ArrowLeft') setIndex((i) => Math.max(i - 1, 0));
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (profileStatus === 'loading') return <PageLoader label="Getting your welcome ready" />;
  if (!profile || isAdminRole(profile.role) || (profile.onboarding_completed && !leaving)) {
    return <Navigate to={profile && isAdminRole(profile.role) ? ROUTES.admin : ROUTES.portal} replace />;
  }

  /** Skip and Finish do the same thing: remember it on the account, then open the dashboard. */
  async function finish() {
    if (leaving || !user) return;
    setLeaving(true);
    const saved = await completeOnboarding(user.id);
    // Even if the save did not go through, do not keep the person here. Try once more quietly.
    if (!saved.ok) void completeOnboarding(user.id);
    markOnboardingDone();
    navigate(ROUTES.portal, { replace: true });
  }

  const step = STEPS[index];
  const last = index === STEPS.length - 1;

  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <Logo size="md" />
        <Button variant="ghost" size="md" trailingIcon={X} onClick={() => void finish()} disabled={leaving} aria-label="Skip tutorial">
          Skip
        </Button>
      </header>

      <main className={styles.main} id="main">
        <section className={styles.card} aria-roledescription="tutorial" aria-label={`Welcome tutorial, step ${index + 1} of ${STEPS.length}`}>
          <div className={styles.art} aria-hidden="true">
            <img key={step.image} className={styles.pose} src={step.image} alt="" width={408} height={501} draggable={false} />
          </div>

          <div className={styles.body} key={index}>
            <p className={styles.eyebrow}>
              Step {index + 1} of {STEPS.length}
            </p>
            <h1 className={styles.title} ref={headingRef} tabIndex={-1}>
              {step.title}
            </h1>
            <p className={styles.text}>{step.text}</p>
            <ul className={styles.points}>
              {step.points.map((point) => (
                <li key={point}>
                  <Check aria-hidden="true" />
                  {point}
                </li>
              ))}
            </ul>
          </div>

          <footer className={styles.footer}>
            <ol className={styles.dots} aria-label="Progress">
              {STEPS.map((item, i) => (
                <li key={item.title}>
                  <button
                    type="button"
                    className={styles.dot}
                    aria-label={`Go to step ${i + 1}: ${item.title}`}
                    aria-current={i === index ? 'step' : undefined}
                    onClick={() => setIndex(i)}
                  />
                </li>
              ))}
            </ol>
            <div className={styles.actions}>
              {index > 0 ? (
                <Button variant="secondary" leadingIcon={ArrowLeft} onClick={() => setIndex(index - 1)}>
                  Back
                </Button>
              ) : null}
              {last ? (
                <Button trailingIcon={ArrowRight} onClick={() => void finish()} loading={leaving}>
                  Go to my dashboard
                </Button>
              ) : (
                <Button trailingIcon={ArrowRight} onClick={() => setIndex(index + 1)}>
                  Next
                </Button>
              )}
            </div>
          </footer>
        </section>
      </main>
    </div>
  );
}
