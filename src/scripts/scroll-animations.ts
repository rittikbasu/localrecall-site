import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

type RevealOptions = {
  y?: number;
  duration?: number;
  stagger?: number;
  start?: string;
};

function getStartOffset(start: string): number {
  const offsetToken = start.trim().split(/\s+/)[1];
  if (!offsetToken) {
    return window.innerHeight * 0.8;
  }

  if (offsetToken.endsWith('%')) {
    const percent = Number.parseFloat(offsetToken);
    if (!Number.isNaN(percent)) {
      return window.innerHeight * (percent / 100);
    }
  }

  return window.innerHeight * 0.8;
}

function revealOnEnter(
  elements: HTMLElement[],
  trigger: HTMLElement,
  {
    y = 24,
    duration = 0.6,
    stagger = 0.12,
    start = 'top 80%',
  }: RevealOptions = {},
): void {
  if (elements.length === 0) {
    return;
  }

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    gsap.set(elements, { clearProps: 'opacity,transform' });
    return;
  }

  const shouldHideInitially =
    trigger.getBoundingClientRect().top > getStartOffset(start);

  if (shouldHideInitially) {
    gsap.set(elements, {
      y,
      opacity: 0,
    });
  } else {
    gsap.set(elements, { clearProps: 'opacity,transform' });
  }

  ScrollTrigger.create({
    trigger,
    start,
    once: true,
    onEnter: () => {
      if (!shouldHideInitially) {
        return;
      }

      gsap.to(elements, {
        y: 0,
        opacity: 1,
        duration,
        stagger,
        ease: 'power2.out',
        overwrite: 'auto',
        clearProps: 'opacity,transform',
      });
    },
  });
}

export function initScrollAnimations(): void {
  // How It Works cards
  const howCards = Array.from(document.querySelectorAll<HTMLElement>('.how-card'));
  const howSection = document.querySelector<HTMLElement>('#how-it-works');
  if (howSection) {
    revealOnEnter(howCards, howSection, {
      y: 40,
      duration: 0.7,
      stagger: 0.15,
      start: 'top 80%',
    });
  }

  // Feature cards
  const featureCards = Array.from(document.querySelectorAll<HTMLElement>('.feature-card'));
  const featureSection = document.querySelector<HTMLElement>('#features');
  if (featureSection) {
    revealOnEnter(featureCards, featureSection, {
      y: 30,
      duration: 0.6,
      stagger: 0.12,
      start: 'top 80%',
    });
  }

  // Section headings
  const sectionHeadings = Array.from(document.querySelectorAll<HTMLElement>('.section-heading'));
  sectionHeadings.forEach((heading) => {
    revealOnEnter([heading], heading, {
      y: 25,
      duration: 0.6,
      stagger: 0,
      start: 'top 85%',
    });
  });

  // Waitlist section
  const waitlistSection = document.querySelector<HTMLElement>('#waitlist');
  if (waitlistSection) {
    const waitlistAnimated = Array.from(
      waitlistSection.querySelectorAll<HTMLElement>('.waitlist-animate'),
    );
    revealOnEnter(waitlistAnimated, waitlistSection, {
      y: 20,
      duration: 0.5,
      stagger: 0.1,
      start: 'top 75%',
    });
  }
}
