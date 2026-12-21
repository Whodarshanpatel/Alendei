import { esc } from './api.js';

/**
 * Glide Select — faithful vanilla JS/CSS adaptation of React Bits Glide Select
 * (https://reactbits.dev/micro/glide-select)
 *
 * Features:
 * - Compact tactile chip trigger
 * - Corner-anchored pop-out menu with spring scale/fade transition
 * - Gliding rounded pill highlight that smoothly slides between rows on hover / keyboard nav
 * - Full keyboard navigation (ArrowUp, ArrowDown, Enter, Space, Escape)
 */
let openInstance = null;

document.addEventListener('click', (e) => {
  if (openInstance && !openInstance.root.contains(e.target)) {
    openInstance.close();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && openInstance) {
    const inst = openInstance;
    inst.close();
    inst.trigger.focus();
  }
});

export function createGlideSelect({
  container,
  id,
  options = [],
  value,
  placeholder = 'Select',
  ariaLabel = 'Select option',
  align = 'left', // 'left' | 'right'
  direction = 'down', // 'down' | 'up'
  fullWidth = false,
  prefix = '',
  compact = false,
  onChange,
}) {
  if (!container) return null;

  let currentValue = value;
  let activeIndex = Math.max(
    0,
    options.findIndex((o) => String(o.value) === String(currentValue))
  );
  let isOpen = false;

  const root = document.createElement('div');
  root.className = `glide-select${compact ? ' glide-compact' : ''}${align === 'right' ? ' align-right' : ''}${direction === 'up' ? ' open-up' : ''}${fullWidth ? ' glide-full' : ''}`;
  if (id) root.id = id;

  const selectedOpt = options.find((o) => String(o.value) === String(currentValue)) || options[0];

  root.innerHTML = `
    <button type="button" class="glide-trigger" aria-haspopup="listbox" aria-expanded="false" aria-label="${esc(ariaLabel)}">
      <span class="glide-trigger-content">
        ${prefix ? `<span class="glide-prefix">${esc(prefix)}</span>` : ''}
        <span class="glide-trigger-icon">${selectedOpt?.icon || ''}</span>
        <span class="glide-trigger-label">${esc(selectedOpt?.label ?? placeholder)}</span>
      </span>
      <svg class="glide-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="6 9 12 15 18 9"></polyline>
      </svg>
    </button>
    <div class="glide-menu" role="listbox" aria-hidden="true">
      <div class="glide-menu-inner">
        <div class="glide-highlight" aria-hidden="true"></div>
        ${options
          .map(
            (opt, i) => `
          <button
            type="button"
            class="glide-option${String(opt.value) === String(currentValue) ? ' is-selected' : ''}"
            role="option"
            data-index="${i}"
            data-value="${esc(opt.value)}"
            aria-selected="${String(opt.value) === String(currentValue)}"
          >
            ${opt.icon ? `<span class="glide-opt-icon">${opt.icon}</span>` : ''}
            <span class="glide-opt-text">
              <span class="glide-opt-label">${esc(opt.label)}</span>
              ${opt.meta ? `<span class="glide-opt-meta">${esc(opt.meta)}</span>` : ''}
            </span>
            <svg class="glide-check" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
          </button>
        `
          )
          .join('')}
      </div>
    </div>
  `;

  container.appendChild(root);

  const trigger = root.querySelector('.glide-trigger');
  const menu = root.querySelector('.glide-menu');
  const highlight = root.querySelector('.glide-highlight');
  const optionEls = Array.from(root.querySelectorAll('.glide-option'));
  const iconEl = root.querySelector('.glide-trigger-icon');
  const labelEl = root.querySelector('.glide-trigger-label');

  function moveHighlight(index, immediate = false) {
    const el = optionEls[index];
    if (!el || !highlight) return;
    if (immediate) {
      highlight.style.transition = 'none';
    } else {
      highlight.style.transition = '';
    }
    highlight.style.opacity = '1';
    highlight.style.transform = `translate3d(0, ${el.offsetTop}px, 0)`;
    highlight.style.height = `${el.offsetHeight}px`;
    if (immediate) {
      // Force reflow so subsequent movements glide smoothly
      void highlight.offsetHeight;
      highlight.style.transition = '';
    }
    optionEls.forEach((btn, i) => btn.classList.toggle('is-active', i === index));
    activeIndex = index;
  }

  function open() {
    if (openInstance && openInstance !== api) {
      openInstance.close();
    }
    isOpen = true;
    openInstance = api;
    root.classList.add('is-open');
    trigger.setAttribute('aria-expanded', 'true');
    menu.setAttribute('aria-hidden', 'false');

    const selIdx = Math.max(
      0,
      options.findIndex((o) => String(o.value) === String(currentValue))
    );
    requestAnimationFrame(() => {
      moveHighlight(selIdx, true);
      optionEls[selIdx]?.scrollIntoView({ block: 'nearest' });
    });
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    root.classList.remove('is-open');
    trigger.setAttribute('aria-expanded', 'false');
    menu.setAttribute('aria-hidden', 'true');
    if (openInstance === api) openInstance = null;
  }

  function selectByIndex(index) {
    const opt = options[index];
    if (!opt) return;
    const prev = currentValue;
    currentValue = opt.value;
    iconEl.innerHTML = opt.icon || '';
    labelEl.textContent = opt.label;
    optionEls.forEach((btn, i) => {
      const sel = i === index;
      btn.classList.toggle('is-selected', sel);
      btn.setAttribute('aria-selected', String(sel));
    });
    close();
    if (String(prev) !== String(currentValue) && typeof onChange === 'function') {
      onChange(opt.value, opt);
    }
  }

  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isOpen) close();
    else open();
  });

  trigger.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!isOpen) {
        open();
        return;
      }
      if (e.key === 'ArrowDown') moveHighlight((activeIndex + 1) % optionEls.length);
      else if (e.key === 'ArrowUp') moveHighlight((activeIndex - 1 + optionEls.length) % optionEls.length);
      else if (e.key === 'Enter' || e.key === ' ') selectByIndex(activeIndex);
    }
  });

  optionEls.forEach((btn, i) => {
    btn.addEventListener('mouseenter', () => moveHighlight(i));
    btn.addEventListener('focus', () => moveHighlight(i));
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      selectByIndex(i);
    });
  });

  const api = {
    root,
    trigger,
    open,
    close,
    setValue(nextVal) {
      const idx = options.findIndex((o) => String(o.value) === String(nextVal));
      if (idx === -1) return;
      currentValue = options[idx].value;
      iconEl.innerHTML = options[idx].icon || '';
      labelEl.textContent = options[idx].label;
      optionEls.forEach((btn, i) => {
        btn.classList.toggle('is-selected', i === idx);
        btn.setAttribute('aria-selected', String(i === idx));
      });
    },
  };

  return api;
}
