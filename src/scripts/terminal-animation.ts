import gsap from 'gsap';

type Scene =
  | HomeScene
  | PromptScene
  | ThinkingScene
  | ToolScene
  | AssistantScene
  | MemoryWriteScene
  | DiffScene;

interface HomeScene {
  kind: 'home';
  holdMs: number;
}

interface PromptScene {
  kind: 'prompt';
  text: string;
}

interface ThinkingScene {
  kind: 'thinking';
  durationMs: number;
  words: string[];
}

interface ToolScene {
  kind: 'tool';
  dot: 'tool' | 'memory';
  header: string;
  lines: string[];
}

interface AssistantScene {
  kind: 'assistant';
  lines: string[];
}

interface DiffScene {
  kind: 'diff';
  header: string;
  summary: string;
  diffLines: Array<{
    kind: 'remove' | 'add' | 'neutral';
    left: string;
    right: string;
  }>;
}

interface MemoryWriteScene {
  kind: 'memory_write';
  header: string;
  lines: string[];
}

interface CleanupState {
  cancelled: boolean;
  intervals: number[];
  timeouts: number[];
}

interface TokenProfile {
  min: number;
  max: number;
  burstChance: number;
  burstMin: number;
  burstMax: number;
}

interface RunStatusState {
  startedAt: number;
  preciseTokens: number;
  displayTokens: number;
  wordIndex: number;
  profile: TokenProfile;
  tokenIntervalId: number | null;
  wordIntervalId: number | null;
}

interface AnimationContext {
  output: HTMLElement;
  viewport: HTMLElement;
  statusbar: HTMLElement;
  statusText: HTMLElement;
  inputBar: HTMLElement;
  inputText: HTMLElement;
  cursor: HTMLElement;
  modeLine: HTMLElement;
  replayBtn: HTMLElement;
  cleanup: CleanupState;
  reducedMotion: boolean;
  compact: boolean;
  mobile: boolean;
  runStatus: RunStatusState | null;
}

const THINKING_WORDS = [
  'Tinkering...',
  'Moonwalking...',
  'Concocting...',
  'Determining...',
  'Enchanting...',
  'Gallivanting...',
  'Hashing...',
  'Inferring...',
  'Mulling...',
  'Pollinating...',
  'Simmering...',
  'Sprouting...',
  'Transfiguring...',
  'Vibing...',
  'Warping...',
];

let animationCleanup: (() => void) | null = null;

function registerTimeout(cleanup: CleanupState, callback: () => void, ms: number): void {
  const timeoutId = window.setTimeout(() => {
    cleanup.timeouts = cleanup.timeouts.filter((id) => id !== timeoutId);
    callback();
  }, ms);

  cleanup.timeouts.push(timeoutId);
}

function registerInterval(cleanup: CleanupState, callback: () => void, ms: number): number {
  const intervalId = window.setInterval(callback, ms);
  cleanup.intervals.push(intervalId);
  return intervalId;
}

function clearCleanup(cleanup: CleanupState): void {
  cleanup.cancelled = true;
  cleanup.timeouts.forEach((id) => window.clearTimeout(id));
  cleanup.intervals.forEach((id) => window.clearInterval(id));
  cleanup.timeouts = [];
  cleanup.intervals = [];
}

function unregisterInterval(cleanup: CleanupState, intervalId: number | null): void {
  if (intervalId === null) {
    return;
  }

  window.clearInterval(intervalId);
  cleanup.intervals = cleanup.intervals.filter((id) => id !== intervalId);
}

function wait(cleanup: CleanupState, ms: number): Promise<void> {
  if (cleanup.cancelled || ms <= 0) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    registerTimeout(cleanup, resolve, ms);
  });
}

function createElement(tagName: string, className?: string, html?: string): HTMLElement {
  const element = document.createElement(tagName);
  if (className) {
    element.className = className;
  }
  if (typeof html === 'string') {
    element.innerHTML = html;
  }
  return element;
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function profileForScene(scene: Scene): TokenProfile {
  switch (scene.kind) {
    case 'thinking':
      return { min: 5, max: 9, burstChance: 0.1, burstMin: 3, burstMax: 6 };
    case 'tool':
      if (scene.header.includes('search_memory')) {
        return { min: 7, max: 12, burstChance: 0.16, burstMin: 4, burstMax: 8 };
      }
      if (scene.header.startsWith('Read(')) {
        return { min: 3, max: 7, burstChance: 0.08, burstMin: 2, burstMax: 5 };
      }
      if (scene.header.startsWith('Bash(')) {
        return { min: 6, max: 10, burstChance: 0.14, burstMin: 3, burstMax: 7 };
      }
      return { min: 4, max: 8, burstChance: 0.1, burstMin: 2, burstMax: 5 };
    case 'assistant':
      return { min: 6, max: 11, burstChance: 0.12, burstMin: 3, burstMax: 6 };
    case 'diff':
      return { min: 9, max: 15, burstChance: 0.22, burstMin: 5, burstMax: 10 };
    case 'memory_write':
      return { min: 4, max: 8, burstChance: 0.1, burstMin: 2, burstMax: 4 };
    case 'home':
    case 'prompt':
    default:
      return { min: 3, max: 6, burstChance: 0.08, burstMin: 1, burstMax: 3 };
  }
}

function renderRunStatus(ctx: AnimationContext): void {
  if (!ctx.runStatus) {
    return;
  }

  const elapsedSeconds = Math.max(1, Math.round((Date.now() - ctx.runStatus.startedAt) / 1000));
  const word = THINKING_WORDS[ctx.runStatus.wordIndex] ?? THINKING_WORDS[0];
  const meta = ctx.mobile
    ? `(${elapsedSeconds}s · ${ctx.runStatus.displayTokens} tokens)`
    : `(${elapsedSeconds}s · ${ctx.runStatus.displayTokens} tokens · esc to interrupt)`;
  ctx.statusText.innerHTML = `<span class="cc-status-word">${word}</span><span class="cc-status-meta">${meta}</span>`;
}

function startRunStatus(ctx: AnimationContext, initialScene: Scene): void {
  ctx.runStatus = {
    startedAt: Date.now(),
    preciseTokens: 0,
    displayTokens: 0,
    wordIndex: 0,
    profile: profileForScene(initialScene),
    tokenIntervalId: null,
    wordIntervalId: null,
  };

  ctx.statusbar.classList.remove('cc-statusbar-hidden');
  renderRunStatus(ctx);

  ctx.runStatus.tokenIntervalId = registerInterval(ctx.cleanup, () => {
    if (!ctx.runStatus || ctx.cleanup.cancelled) {
      return;
    }

    const now = Date.now();
    const deltaSeconds = 0.08;
    const { min, max, burstChance, burstMin, burstMax } = ctx.runStatus.profile;
    const rate = randomInt(min, max);
    let increment = rate * deltaSeconds;
    if (Math.random() < burstChance * deltaSeconds) {
      increment += randomInt(burstMin, burstMax);
    }

    ctx.runStatus.preciseTokens += increment;
    const nextDisplay = Math.floor(ctx.runStatus.preciseTokens);

    if (nextDisplay !== ctx.runStatus.displayTokens) {
      ctx.runStatus.displayTokens = nextDisplay;
      renderRunStatus(ctx);
      return;
    }

    if (Math.round((now - ctx.runStatus.startedAt) / 1000) !== Math.round((now - 80 - ctx.runStatus.startedAt) / 1000)) {
      renderRunStatus(ctx);
    }
  }, 80);

  ctx.runStatus.wordIntervalId = registerInterval(ctx.cleanup, () => {
    if (!ctx.runStatus || ctx.cleanup.cancelled) {
      return;
    }

    ctx.runStatus.wordIndex = (ctx.runStatus.wordIndex + 1) % THINKING_WORDS.length;
    if (ctx.reducedMotion) {
      renderRunStatus(ctx);
      return;
    }

    renderRunStatus(ctx);
    void gsap.fromTo(
      ctx.statusText,
      { opacity: 0.72, y: 1 },
      { opacity: 1, y: 0, duration: 0.18, ease: 'power2.out', overwrite: true }
    );
  }, ctx.reducedMotion ? 999999 : 2400);
}

function updateRunStatusProfile(ctx: AnimationContext, scene: Scene): void {
  if (!ctx.runStatus) {
    return;
  }

  ctx.runStatus.profile = profileForScene(scene);
}

function stopRunStatus(ctx: AnimationContext): void {
  if (!ctx.runStatus) {
    ctx.statusbar.classList.add('cc-statusbar-hidden');
    ctx.statusText.innerHTML = '';
    return;
  }

  unregisterInterval(ctx.cleanup, ctx.runStatus.tokenIntervalId);
  unregisterInterval(ctx.cleanup, ctx.runStatus.wordIntervalId);
  ctx.runStatus = null;
  ctx.statusbar.classList.add('cc-statusbar-hidden');
  ctx.statusText.innerHTML = '';
}

function scrollToBottom(viewport: HTMLElement, reducedMotion: boolean): void {
  viewport.scrollTo({
    top: viewport.scrollHeight,
    behavior: reducedMotion ? 'auto' : 'smooth',
  });
}

async function reveal(element: HTMLElement, cleanup: CleanupState, reducedMotion: boolean): Promise<void> {
  if (cleanup.cancelled) {
    return;
  }

  if (reducedMotion) {
    element.style.opacity = '1';
    element.style.transform = 'none';
    return;
  }

  element.style.transform = 'translateY(7px)';
  await gsap.to(element, {
    opacity: 1,
    y: 0,
    duration: 0.24,
    ease: 'power2.out',
  });
}

async function typeText(
  target: HTMLElement,
  text: string,
  cleanup: CleanupState,
  speedMs: number
): Promise<void> {
  if (cleanup.cancelled) {
    return;
  }

  if (speedMs <= 0) {
    target.textContent = text;
    return;
  }

  target.textContent = '';
  let index = 0;

  await new Promise<void>((resolve) => {
    const intervalId = registerInterval(cleanup, () => {
      if (cleanup.cancelled) {
        window.clearInterval(intervalId);
        cleanup.intervals = cleanup.intervals.filter((id) => id !== intervalId);
        resolve();
        return;
      }

      index += 1;
      target.textContent = text.slice(0, index);

      if (index >= text.length) {
        window.clearInterval(intervalId);
        cleanup.intervals = cleanup.intervals.filter((id) => id !== intervalId);
        resolve();
      }
    }, speedMs);
  });
}

function buildScenes(compact: boolean): Scene[] {
  return [
    { kind: 'home', holdMs: compact ? 1450 : 1900 },
    {
      kind: 'prompt',
      text: compact
        ? 'add a real Claude Code terminal demo for LocalRecall. use saved project context before wasting steps.'
        : 'add a real Claude Code terminal demo for LocalRecall. use saved project context before wasting steps, keep the warm copper system, and do not run builds until the end.',
    },
    {
      kind: 'thinking',
      durationMs: compact ? 1200 : 1650,
      words: THINKING_WORDS,
    },
    {
      kind: 'tool',
      dot: 'memory',
      header: 'localrecall - search_memory (MCP)',
      lines: compact
        ? [
            '<span class="cc-branch">└</span> found 3 relevant memories <span class="cc-inline-muted">(ctrl+r to expand)</span>',
            '<span class="cc-branch">└</span> workflow preference: <span class="cc-green">do not run build or compile commands until edits are ready</span>',
            '<span class="cc-branch">└</span> design memory: keep the <span class="cc-orange">warm copper</span> palette and restrained shell',
          ]
        : [
            '<span class="cc-branch">└</span> found 4 relevant memories <span class="cc-inline-muted">(ctrl+r to expand)</span>',
            '<span class="cc-branch">└</span> workflow preference: <span class="cc-green">do not run build or compile commands until the user asks or the edits are ready</span>',
            '<span class="cc-branch">└</span> design memory: keep the <span class="cc-orange">warm copper</span> palette and the restrained dark shell',
            '<span class="cc-branch">└</span> codebase note: hero proportions were tuned manually, so preserve the current spacing',
            '<span class="cc-branch">└</span> pitfall: local dev Node and deployed runtime may diverge, so verify once at the end',
          ],
    },
    {
      kind: 'assistant',
      lines: compact
        ? [
            "Great. I don't need to rediscover the project constraints.",
            'I will keep the copper system, preserve the hero spacing, and defer build verification until the final pass.',
          ]
        : [
            "Great. I don't need to rediscover the project constraints.",
            'I will keep the copper system, preserve the hero spacing, and refactor the terminal transcript-first.',
            'Build verification moves to the final pass so I do not waste steps rediscovering what the project already knows.',
          ],
    },
    {
      kind: 'tool',
      dot: 'tool',
      header: 'Read(src/components/Terminal.astro, src/scripts/terminal-animation.ts)',
      lines: [
        '<span class="cc-branch">└</span> mapped the existing shell and found a custom memory-card timeline to replace',
      ],
    },
    {
      kind: 'diff',
      header: 'Update(src/components/Terminal.astro)',
      summary: 'Added 2 lines, removed 1 line',
      diffLines: compact
        ? [
            { kind: 'neutral', left: '190', right: '// terminal transcript shell' },
            { kind: 'remove', left: '191', right: '- marketing memory-card rows' },
            { kind: 'add', left: '191', right: '+ Claude Code-style prompt row + run status' },
          ]
        : [
            { kind: 'neutral', left: '214', right: '// preserve the startup card while the transcript grows' },
            { kind: 'remove', left: '215', right: '- const divider = createElement("div", "cc-divider-line")' },
            { kind: 'add', left: '215', right: '+ const promptRow = createElement("section", "cc-user-prompt-row")' },
            { kind: 'add', left: '216', right: '+ status line now tracks elapsed time and token burn for the whole run' },
          ],
    },
    {
      kind: 'tool',
      dot: 'tool',
      header: 'Bash(npm run build)',
      lines: [
        '<span class="cc-branch">└</span> completed after the refactor, not before it',
      ],
    },
    {
      kind: 'memory_write',
      header: 'localrecall - write_memory (MCP)',
      lines: compact
        ? [
            '<span class="cc-branch">└</span> type: "preference"',
            '<span class="cc-branch">└</span> gist: "show LocalRecall with a transcript-first Claude Code demo"',
            '<span class="cc-branch">└</span> status: <span class="cc-green">created</span>',
          ]
        : [
            '<span class="cc-branch">└</span> type: "preference"',
            '<span class="cc-branch">└</span> gist: "for LocalRecall demos, Claude Code should be shown as a transcript-first terminal, not as abstract cards"',
            '<span class="cc-branch">└</span> confidence: 0.93',
            '<span class="cc-branch">└</span> status: <span class="cc-green">created</span>',
          ],
    },
    {
      kind: 'assistant',
      lines: [
        'Saved. Next session I can start from the project memory instead of rediscovering these constraints from scratch.',
      ],
    },
  ];
}

function createEvent(dotClass: string, header: string, lines: string[]): HTMLElement {
  const event = createElement('section', 'cc-event');
  event.appendChild(createElement('span', `cc-dot ${dotClass}`));

  const content = createElement('div');
  content.appendChild(createElement('div', 'cc-event-header', header));

  if (lines.length > 0) {
    const lineWrap = createElement('div', 'cc-event-lines');
    lines.forEach((line) => {
      lineWrap.appendChild(createElement('div', 'cc-event-line', line));
    });
    content.appendChild(lineWrap);
  }

  event.appendChild(content);
  return event;
}

async function renderHome(scene: HomeScene, ctx: AnimationContext): Promise<void> {
  const home = ctx.output.querySelector<HTMLElement>('.cc-home');
  if (home) {
    home.style.opacity = '1';
    home.style.transform = 'none';
  }
  ctx.viewport.scrollTop = 0;
  ctx.inputText.textContent = '';
  ctx.cursor.classList.remove('hidden');
  ctx.modeLine.innerHTML = '<span class="cc-mode-content"><span class="cc-mode-prefix">▸▸</span><span class="cc-mode-copy">accept edits on</span><span class="cc-mode-hint">(shift+tab to cycle)</span></span>';
  await wait(ctx.cleanup, scene.holdMs);
}

async function renderPrompt(scene: PromptScene, ctx: AnimationContext): Promise<void> {
  ctx.cursor.classList.remove('hidden');
  await typeText(ctx.inputText, scene.text, ctx.cleanup, ctx.reducedMotion ? 0 : 15);
  if (ctx.cleanup.cancelled) {
    return;
  }

  await wait(ctx.cleanup, ctx.reducedMotion ? 0 : 140);
  const prompt = createElement(
    'section',
    'cc-user-prompt-row',
    `
      <div class="cc-user-prompt">
        <span class="cc-user-prompt-marker">&gt;</span>
        <div class="cc-user-prompt-text">${scene.text}</div>
      </div>
    `
  );
  ctx.output.appendChild(prompt);
  await reveal(prompt, ctx.cleanup, ctx.reducedMotion);
  scrollToBottom(ctx.viewport, ctx.reducedMotion);
  ctx.inputText.textContent = '';
  ctx.cursor.classList.add('hidden');
}

async function renderThinking(scene: ThinkingScene, ctx: AnimationContext): Promise<void> {
  await wait(ctx.cleanup, scene.durationMs);
}

async function renderTool(scene: ToolScene, ctx: AnimationContext): Promise<void> {
  const dotClass = scene.dot === 'memory' ? 'cc-dot-memory' : 'cc-dot-tool';
  const event = createEvent(dotClass, scene.header, scene.lines);
  ctx.output.appendChild(event);
  await reveal(event, ctx.cleanup, ctx.reducedMotion);
  scrollToBottom(ctx.viewport, ctx.reducedMotion);
}

async function renderAssistant(scene: AssistantScene, ctx: AnimationContext): Promise<void> {
  const event = createElement('section', 'cc-event');
  event.appendChild(createElement('span', 'cc-dot cc-dot-assistant'));

  const content = createElement('div');
  scene.lines.forEach((line, index) => {
    content.appendChild(
      createElement(
        'div',
        index === 0 ? 'cc-event-header' : 'cc-assistant-line',
        index === 0 ? line : `<span class="cc-branch">└</span> ${line}`
      )
    );
  });
  event.appendChild(content);
  ctx.output.appendChild(event);
  await reveal(event, ctx.cleanup, ctx.reducedMotion);
  scrollToBottom(ctx.viewport, ctx.reducedMotion);
}

async function renderDiff(scene: DiffScene, ctx: AnimationContext): Promise<void> {
  const event = createElement('section', 'cc-event');
  event.appendChild(createElement('span', 'cc-dot cc-dot-tool'));

  const content = createElement('div');
  content.appendChild(createElement('div', 'cc-event-header', scene.header));
  content.appendChild(createElement('div', 'cc-event-line cc-inline-muted', `<span class="cc-branch">└</span> ${scene.summary}`));

  const diff = createElement('div', 'cc-diff');
  scene.diffLines.forEach((line) => {
    const className =
      line.kind === 'remove'
        ? 'cc-diff-line cc-diff-line-remove'
        : line.kind === 'add'
          ? 'cc-diff-line cc-diff-line-add'
          : 'cc-diff-line cc-diff-line-neutral';

    diff.appendChild(createElement('div', className, `<span>${line.left}</span><span>${line.right}</span>`));
  });

  content.appendChild(diff);
  event.appendChild(content);
  ctx.output.appendChild(event);
  await reveal(event, ctx.cleanup, ctx.reducedMotion);
  scrollToBottom(ctx.viewport, ctx.reducedMotion);
}

async function renderMemoryWrite(scene: MemoryWriteScene, ctx: AnimationContext): Promise<void> {
  const event = createEvent('cc-dot-memory', scene.header, scene.lines);
  ctx.output.appendChild(event);
  await reveal(event, ctx.cleanup, ctx.reducedMotion);
  scrollToBottom(ctx.viewport, ctx.reducedMotion);
}

export async function initTerminalAnimation(containerEl: HTMLElement): Promise<void> {
  if (animationCleanup) {
    animationCleanup();
    animationCleanup = null;
  }

  const output = containerEl.querySelector<HTMLElement>('#terminal-output');
  const viewport = containerEl.querySelector<HTMLElement>('#terminal-viewport');
  const statusbar = containerEl.querySelector<HTMLElement>('#terminal-statusbar');
  const statusText = containerEl.querySelector<HTMLElement>('#terminal-status-text');
  const inputBar = containerEl.querySelector<HTMLElement>('#terminal-inputbar');
  const inputText = containerEl.querySelector<HTMLElement>('#terminal-input-text');
  const cursor = containerEl.querySelector<HTMLElement>('#terminal-cursor');
  const modeLine = containerEl.querySelector<HTMLElement>('#terminal-mode-line');
  const replayBtn = containerEl.querySelector<HTMLElement>('#replay-btn');

  if (!output || !viewport || !statusbar || !statusText || !inputBar || !inputText || !cursor || !modeLine || !replayBtn) {
    return;
  }

  const cleanup: CleanupState = {
    cancelled: false,
    intervals: [],
    timeouts: [],
  };

  animationCleanup = () => {
    clearCleanup(cleanup);
    gsap.killTweensOf(Array.from(output.children));
    gsap.killTweensOf(replayBtn);
  };

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const compact = window.matchMedia('(max-width: 720px)').matches;
  const mobile = window.matchMedia('(max-width: 560px)').matches;
  const staticHome = output.querySelector<HTMLElement>('.cc-home');
  const preservedHome = staticHome?.cloneNode(true) as HTMLElement | undefined;

  output.innerHTML = '';
  if (preservedHome) {
    output.appendChild(preservedHome);
  }
  inputText.textContent = '';
  cursor.classList.add('hidden');
  statusText.textContent = '';
  statusbar.classList.add('cc-statusbar-hidden');
  replayBtn.style.opacity = '0';
  replayBtn.style.pointerEvents = 'none';
  modeLine.innerHTML = '';
  viewport.scrollTop = 0;

  const ctx: AnimationContext = {
    output,
    viewport,
    statusbar,
    statusText,
    inputBar,
    inputText,
    cursor,
    modeLine,
    replayBtn,
    cleanup,
    reducedMotion,
    compact,
    mobile,
    runStatus: null,
  };

  const scenes = buildScenes(compact);

  try {
    for (const scene of scenes) {
      if (cleanup.cancelled) {
        return;
      }

      if (scene.kind !== 'home' && scene.kind !== 'prompt') {
        if (!ctx.runStatus) {
          startRunStatus(ctx, scene);
        } else {
          updateRunStatusProfile(ctx, scene);
        }
      }

      switch (scene.kind) {
        case 'home':
          await renderHome(scene, ctx);
          break;
        case 'prompt':
          await renderPrompt(scene, ctx);
          break;
        case 'thinking':
          await renderThinking(scene, ctx);
          break;
        case 'tool':
          await renderTool(scene, ctx);
          break;
        case 'assistant':
          await renderAssistant(scene, ctx);
          break;
        case 'diff':
          await renderDiff(scene, ctx);
          break;
        case 'memory_write':
          await renderMemoryWrite(scene, ctx);
          break;
        default:
          break;
      }

      await wait(cleanup, reducedMotion ? 0 : 180);
    }

    stopRunStatus(ctx);

    if (!cleanup.cancelled) {
      replayBtn.style.pointerEvents = 'auto';
      await gsap.to(replayBtn, { opacity: 1, duration: 0.22, ease: 'power2.out' });
    }
  } catch (error) {
    // Ignore interruptions caused by replay resets.
  }
}
