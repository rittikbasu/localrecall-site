import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

export function initScrollAnimations(): void {
  // How It Works cards
  const howCards = document.querySelectorAll<HTMLElement>('.how-card');
  if (howCards.length > 0) {
    gsap.from(howCards, {
      scrollTrigger: {
        trigger: howCards[0].closest('section') || howCards[0],
        start: 'top 80%',
      },
      y: 40,
      opacity: 0,
      duration: 0.7,
      stagger: 0.15,
      ease: 'power2.out',
    });
  }

  // Feature cards
  const featureCards = document.querySelectorAll<HTMLElement>('.feature-card');
  if (featureCards.length > 0) {
    gsap.from(featureCards, {
      scrollTrigger: {
        trigger: featureCards[0].closest('section') || featureCards[0],
        start: 'top 80%',
      },
      y: 30,
      opacity: 0,
      duration: 0.6,
      stagger: 0.12,
      ease: 'power2.out',
    });
  }

  // Section headings
  const sectionHeadings = document.querySelectorAll<HTMLElement>('.section-heading');
  sectionHeadings.forEach((heading) => {
    gsap.from(heading, {
      scrollTrigger: {
        trigger: heading,
        start: 'top 85%',
      },
      y: 25,
      opacity: 0,
      duration: 0.6,
      ease: 'power2.out',
    });
  });

  // Waitlist section
  const waitlistSection = document.querySelector<HTMLElement>('#waitlist');
  if (waitlistSection) {
    gsap.from(waitlistSection.querySelectorAll('.waitlist-animate'), {
      scrollTrigger: {
        trigger: waitlistSection,
        start: 'top 75%',
      },
      y: 20,
      opacity: 0,
      duration: 0.5,
      stagger: 0.1,
      ease: 'power2.out',
    });
  }
}
