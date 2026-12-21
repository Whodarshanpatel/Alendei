function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Swipe Toast — faithful vanilla JS/CSS adaptation of React Bits Swipe Toast
 * (https://reactbits.dev/micro/swipe-toast)
 *
 * Features:
 * - Animated spring entry & exit
 * - Close (×) button on every notification
 * - Pointer swipe-to-dismiss (drag right to dismiss, snaps back if short)
 * - Burning countdown fuse progress bar
 * - Pause-on-hover (freezes countdown & resumes cleanly on leave)
 * - Theme-aware crisp contrast across Light, Dark, Midnight, Parul Red
 */

const TYPE_META = {
  success: {
    title: 'Success',
    icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
  },
  error: {
    title: 'Error',
    icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
  },
  warning: {
    title: 'Notice',
    icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  },
  info: {
    title: 'Update',
    icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
  },
};

export function showSwipeToast(message, type = 'info', options = {}) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const variant = TYPE_META[type] ? type : 'info';
  const meta = TYPE_META[variant];
  const duration = Number(options.duration) || (variant === 'error' ? 5200 : 3800);
  const title = options.title || meta.title;

  // Always remove any previous notification so only the latest shows
  container.querySelectorAll('.swipe-toast').forEach((prev) => {
    if (prev.__dismissImmediate) prev.__dismissImmediate();
    else prev.remove();
  });

  const el = document.createElement('div');
  el.className = `swipe-toast toast-${variant}`;
  el.setAttribute('role', variant === 'error' ? 'alert' : 'status');
  el.setAttribute('aria-live', variant === 'error' ? 'assertive' : 'polite');

  el.innerHTML = `
    <div class="swipe-toast-icon">${meta.icon}</div>
    <div class="swipe-toast-body">
      <div class="swipe-toast-title">${esc(title)}</div>
      <div class="swipe-toast-msg">${esc(message)}</div>
    </div>
    <button type="button" class="swipe-toast-close" aria-label="Close notification" title="Dismiss">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
    </button>
    <div class="swipe-toast-fuse"><div class="swipe-toast-fuse-bar"></div></div>
  `;

  container.appendChild(el);

  const fuseBar = el.querySelector('.swipe-toast-fuse-bar');
  const closeBtn = el.querySelector('.swipe-toast-close');

  let dismissed = false;
  let remaining = duration;
  let startTime = 0;
  let timerId = null;
  let paused = false;

  // Trigger entrance animation next frame
  requestAnimationFrame(() => {
    el.classList.add('is-entered');
    startTimer();
  });

  function startTimer() {
    if (dismissed || paused) return;
    startTime = performance.now();
    fuseBar.style.transition = `transform ${remaining}ms linear`;
    requestAnimationFrame(() => {
      if (!paused && !dismissed) {
        fuseBar.style.transform = 'scaleX(0)';
      }
    });
    clearTimeout(timerId);
    timerId = setTimeout(() => dismiss('timeout'), remaining);
  }

  function pauseTimer() {
    if (dismissed || paused) return;
    paused = true;
    clearTimeout(timerId);
    const elapsed = performance.now() - startTime;
    remaining = Math.max(0, remaining - elapsed);
    const frac = Math.max(0, Math.min(1, remaining / duration));
    fuseBar.style.transition = 'none';
    fuseBar.style.transform = `scaleX(${frac})`;
  }

  function resumeTimer() {
    if (dismissed || !paused) return;
    paused = false;
    if (remaining <= 100) {
      dismiss('timeout');
      return;
    }
    startTimer();
  }

  function dismiss(reason = 'manual') {
    if (dismissed) return;
    dismissed = true;
    clearTimeout(timerId);
    el.classList.add('is-leaving');
    if (reason === 'swipe') {
      el.classList.add('is-swiped');
    }
    setTimeout(() => {
      el.remove();
    }, 280);
  }

  el.__dismiss = dismiss;
  el.__dismissImmediate = () => {
    dismissed = true;
    clearTimeout(timerId);
    el.remove();
  };

  // Close button
  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    dismiss('manual');
  });

  // Pause fuse countdown on hover
  el.addEventListener('mouseenter', pauseTimer);
  el.addEventListener('mouseleave', resumeTimer);

  // Swipe-to-dismiss pointer interaction
  let dragging = false;
  let startX = 0;
  let dx = 0;

  el.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.swipe-toast-close')) return;
    dragging = true;
    startX = e.clientX;
    dx = 0;
    pauseTimer();
    el.classList.add('is-dragging');
    el.setPointerCapture?.(e.pointerId);
  });

  el.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    dx = e.clientX - startX;
    const clamped = Math.max(-24, dx);
    const fade = 1 - Math.min(0.8, Math.max(0, dx) / 220);
    el.style.transform = `translate3d(${clamped}px, 0, 0) rotate(${Math.max(-1, clamped * 0.02)}deg)`;
    el.style.opacity = String(fade);
  });

  function endDrag() {
    if (!dragging) return;
    dragging = false;
    el.classList.remove('is-dragging');
    if (dx > 92) {
      el.style.transform = `translate3d(125%, 0, 0)`;
      el.style.opacity = '0';
      dismiss('swipe');
    } else {
      el.style.transform = '';
      el.style.opacity = '';
      resumeTimer();
    }
  }

  el.addEventListener('pointerup', endDrag);
  el.addEventListener('pointercancel', endDrag);
}
