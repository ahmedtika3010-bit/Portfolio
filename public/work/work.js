// "Work" design. Same data as the classic design (inline JSON from render.js), built with
// DOM APIs only. The light behind the page takes its colour from the project in view.
(() => {
  'use strict';

  const data = JSON.parse(document.getElementById('site-data').textContent);
  const { profile, settings, stats, socials, skills, services, projects, experience, certificates } = data;

  const root = document.documentElement;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const firstName = profile.name.trim().split(/\s+/)[0];
  const paragraphs = (text) => String(text || '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const external = (href) => (/^https?:/.test(href) ? { target: '_blank', rel: 'noopener noreferrer' } : {});
  const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
  const sentence = (text) => (/[.!?]$/.test(text) ? text : `${text}.`);
  const list = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

  // "ATHR — Bilingual Fashion Store" -> name "ATHR", kind "Bilingual Fashion Store".
  const works = projects.map((p) => {
    const [name, ...rest] = p.title.split(/\s+[—–-]\s+/);
    return { ...p, name, kind: rest.join(' — ') };
  });
  const featured = works.filter((p) => p.featured);
  const lead = (featured.length ? featured : works).slice(0, 6);
  // The opening already shows the first one, so the close-ups start with the second.
  const cases = lead.length > 1 ? lead.slice(1, 4) : lead;

  // ------------------------------------------------------ ground colour ----

  // The picture's most present hue, as OKLCH. The CSS decides lightness, so text contrast never changes.
  const tones = new Map();
  function toneOf(img) {
    const canvas = document.createElement('canvas');
    canvas.width = 48;
    canvas.height = 30;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, 48, 30);
    const { data: px } = ctx.getImageData(0, 0, 48, 30);
    const bins = Array.from({ length: 24 }, () => ({ weight: 0, a: 0, b: 0 }));
    const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    for (let i = 0; i < px.length; i += 4) {
      const [r, g, b] = [lin(px[i]), lin(px[i + 1]), lin(px[i + 2])];
      const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
      const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
      const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
      const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
      const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
      const chroma = Math.hypot(A, B);
      if (chroma < 0.02) continue;
      const bin = bins[Math.floor((((Math.atan2(B, A) * 180) / Math.PI + 360) % 360) / 15)];
      bin.weight += chroma;
      bin.a += A * chroma;
      bin.b += B * chroma;
    }
    const top = bins.reduce((best, bin) => (bin.weight > best.weight ? bin : best));
    if (!top.weight) return { hue: 250, chroma: 0 };
    const [a, b] = [top.a / top.weight, top.b / top.weight];
    return { hue: Math.round(((Math.atan2(b, a) * 180) / Math.PI + 360) % 360), chroma: Math.min(0.12, Math.hypot(a, b)).toFixed(3) };
  }

  const paint = (el, tone) => {
    el.classList.toggle('tinted', Boolean(tone));
    if (!tone) return;
    el.style.setProperty('--hue', tone.hue);
    el.style.setProperty('--chroma', tone.chroma);
  };

  const toneReady = (work) => {
    document.querySelectorAll(`[data-tone="${work.id}"]`).forEach((el) => paint(el, tones.get(work.id)));
    if (current === work.id) wear(work);
  };

  let current = null; // the project whose colour the page is wearing
  const wear = (work) => {
    current = work?.id ?? null;
    paint(document.body, work ? tones.get(work.id) : null);
  };

  function picture(work, { eager = false } = {}) {
    if (!work.image) return h('div', { class: 'picture blank' }, h('span', { dir: 'auto' }, work.name));
    const img = h('img', { alt: `${work.name}: ${work.summary || work.kind}`, decoding: 'async' });
    img.crossOrigin = 'anonymous'; // lets the canvas read its colours
    if (!eager) img.loading = 'lazy';
    img.addEventListener('load', () => {
      if (!tones.has(work.id)) {
        try { tones.set(work.id, toneOf(img)); } catch { return; /* host without CORS: stay neutral */ }
      }
      toneReady(work);
    });
    img.addEventListener('error', () => {
      // An image host that refuses CORS still shows, just without lending its colour.
      if (img.crossOrigin) { img.removeAttribute('crossorigin'); img.src = work.image; }
    }, { once: true });
    img.src = work.image;
    return h('div', { class: 'picture' }, img);
  }

  // ------------------------------------------------------------ project ----

  const linksFor = (work) => [
    work.liveUrl && h('a', { class: 'link', href: work.liveUrl, ...external(work.liveUrl) }, /play\.google|\.apk/.test(work.liveUrl) ? 'Get the app' : 'Visit the site'),
    work.repoUrl && h('a', { class: 'link', href: work.repoUrl, ...external(work.repoUrl) }, 'See the code'),
  ];

  // The picture you clicked grows into the project page, and shrinks back when it closes.
  const canMorph = Boolean(document.startViewTransition) && !reduceMotion;
  root.classList.toggle('morphs', canMorph);
  function morph(from, change, to) {
    if (!canMorph) return change();
    if (from) from.style.viewTransitionName = 'shot';
    const transition = document.startViewTransition(async () => {
      if (from) from.style.viewTransitionName = '';
      change();
      const target = to();
      if (!target) return;
      target.style.viewTransitionName = 'shot';
      const img = target.querySelector('img');
      if (img) await Promise.race([img.decode().catch(() => {}), new Promise((done) => setTimeout(done, 400))]);
    });
    transition.finished.finally(() => { const target = to(); if (target) target.style.viewTransitionName = ''; });
  }
  const onScreen = (el) => { const box = el?.getBoundingClientRect(); return box && box.bottom > 0 && box.top < innerHeight ? el : null; };
  let source = null; // the picture the open project came from

  const dialog = h('dialog', { class: 'project', 'aria-labelledby': 'project-name' });
  function closeProject() {
    if (!dialog.open) return;
    morph(onScreen(dialog.querySelector('.picture')), () => dialog.close(), () => onScreen(source));
  }
  function openProject(work) {
    const opener = document.activeElement?.closest('.stage, .case, .cards li, .shown li');
    if (!dialog.open) source = opener?.querySelector('.picture.on') ?? opener?.querySelector('.picture') ?? null;
    morph(dialog.open ? null : onScreen(source), () => showProject(work), () => (source ? dialog.querySelector('.picture') : null));
  }
  function showProject(work) {
    const close = h('button', { class: 'button quiet', type: 'button', onclick: closeProject }, 'Close');
    const next = works[(works.indexOf(work) + 1) % works.length];
    dialog.replaceChildren(
      h('div', { class: 'project-bar' }, close),
      h('div', { class: 'project-page' },
        h('h2', { id: 'project-name', dir: 'auto' }, work.name),
        work.kind && h('p', { class: 'kind', dir: 'auto' }, work.kind),
        picture(work, { eager: true }),
        h('div', { class: 'project-text' },
          h('div', { class: 'prose' }, paragraphs(work.description || work.summary).map((p) => h('p', { dir: 'auto' }, p))),
          h('div', { class: 'project-facts' },
            work.tags.length > 0 && [h('h3', null, 'Built with'), h('p', null, sentence(list(work.tags)))],
            h('div', { class: 'links' }, linksFor(work)),
            settings.showContact && h('button', { class: 'button', type: 'button', onclick: () => { dialog.close(); ask(work); } }, 'Ask for something similar'),
            next !== work && h('button', { class: 'link', type: 'button', onclick: () => openProject(next) }, `Next: ${next.name}`)))));
    const tone = tones.get(work.id);
    paint(dialog, tone);
    if (!tone) dialog.querySelector('img')?.addEventListener('load', () => paint(dialog, tones.get(work.id)));
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    root.classList.add('locked');
    history.replaceState(null, '', `#project-${work.id}`);
  }
  dialog.addEventListener('cancel', (e) => { if (canMorph) { e.preventDefault(); closeProject(); } });
  dialog.addEventListener('close', () => {
    root.classList.remove('locked');
    if (location.hash.startsWith('#project-')) history.replaceState(null, '', location.pathname);
  });

  // ------------------------------------------------------------ opening ----

  // The last two words carry the accent gradient.
  function highlight(title) {
    const words = title.trim().split(/\s+/);
    const word = (text, i, extra = '') => [h('span', { class: `word${extra}`, style: `--i:${i}` }, text), ' '];
    if (words.length < 4) return word(title, 0, ' grad');
    return [words.slice(0, -2).map((w, i) => word(w, i)), word(words.slice(-2).join(' '), words.length - 2, ' grad')];
  }

  function opening() {
    const [first, ...rest] = (profile.headline || profile.role).split(/\s+[—–]\s+/);
    const title = first.length <= 90 ? first : profile.role;
    const context = first.length <= 90 ? rest.join(' — ') : profile.headline;

    const menu = [
      projects.length > 0 && settings.showProjects && ['#work', 'Work'],
      hasTools && ['#tools', 'Tools'],
      settings.showAbout && profile.about && ['#about', 'About'],
      settings.showContact && ['#contact', 'Contact'],
    ].filter(Boolean).map(([href, label]) => h('a', { href }, label));

    document.querySelector('main').before(h('nav', { class: 'menu', 'aria-label': 'Main' },
      h('a', { class: 'name', href: '#top', dir: 'auto' }, profile.name), menu));
    const section = h('header', { class: 'opening' },
      profile.available && h('p', { class: 'pill' }, h('i'), profile.availabilityText || 'Available for work'),
      h('h1', { class: 'title', dir: 'auto' }, highlight(title)),
      context && h('p', { class: 'context', dir: 'auto' }, sentence(capital(context))),
      h('div', { class: 'action' },
        settings.showContact && h('a', { class: 'button', href: '#contact' }, `Contact ${firstName}`),
        profile.resume && h('a', { class: 'link', href: profile.resume, target: '_blank', rel: 'noopener' }, 'Read my CV')));

    if (settings.showProjects && lead.length) section.append(...showcase());
    return section;
  }

  // Large project names; choosing one swaps the picture and the colour of the page.
  function showcase() {
    const frames = lead.map((work, i) => picture(work, { eager: i === 0 }));
    const open = h('button', { class: 'button glass', type: 'button' });
    const buttons = lead.map((work, i) => h('button', {
      type: 'button',
      dir: 'auto',
      onclick: () => { endTour(); choose(i); },
      onpointerenter: (e) => { if (e.pointerType === 'mouse') { endTour(); choose(i); } },
      onfocus: (e) => { if (e.currentTarget.matches(':focus-visible')) { endTour(); choose(i); } },
    }, h('b', null, work.name.replace(/\s*\([^)]*\)$/, '')), h('span', null, work.kind || work.tags.slice(0, 3).join(', '))));
    let chosen = -1;
    function choose(i) {
      if (i === chosen) return;
      const before = chosen;
      chosen = i;
      buttons.forEach((b, n) => b.setAttribute('aria-pressed', String(n === i)));
      frames.forEach((f, n) => {
        f.classList.toggle('on', n === i);
        f.classList.toggle('was', n === before);
        f.classList.toggle('back', i < before);
        f.setAttribute('aria-hidden', String(n !== i));
        const img = f.querySelector('img');
        if (n === i && img) img.loading = 'eager';
      });
      open.textContent = `Open ${lead[i].name}`;
      open.onclick = () => openProject(lead[i]);
      showcase.current = lead[i];
      wear(lead[i]);
    }
    choose(0);

    // Shows each project in turn. Stops for good at the first hover, focus or tap, and waits off screen.
    let tour = null;
    const names = h('div', { class: 'names', role: 'group', 'aria-label': 'Preview a project' }, buttons);
    const stage = h('div', { class: 'stage', onpointerenter: () => endTour(), onfocusin: () => endTour() }, h('div', { class: 'frames' }, frames), open);
    const endTour = () => { clearInterval(tour); tour = null; names.classList.remove('touring'); };
    if (!reduceMotion && lead.length > 1) {
      names.classList.add('touring');
      tour = setInterval(() => { if (!document.hidden && !dialog.open && scrollY < innerHeight * 0.6) choose((chosen + 1) % lead.length); }, 5000);
    }
    return [names, stage];
  }

  // --------------------------------------------------------------- work ----

  const caseOf = (work, i) => {
    const built = paragraphs(work.description).find((p) => /^I (designed|built)/.test(p));
    return h('article', { class: 'case', dataset: { work: work.id, tone: work.id } },
      picture(work),
      h('div', { class: 'case-text' },
        h('h3', { dir: 'auto' }, work.name),
        h('p', { class: 'lede', dir: 'auto' }, work.summary),
        built && h('p', { dir: 'auto' }, built.length > 330 ? `${built.slice(0, 330).replace(/[^.]*$/, '') || `${built.slice(0, 330).replace(/\s\S*$/, '')}…`}` : built),
        work.tags.length > 0 && h('ul', { class: 'tags' }, work.tags.slice(0, 6).map((t) => h('li', null, t))),
        h('div', { class: 'links' },
          h('button', { class: 'button', type: 'button', 'aria-label': `How ${work.name} was built`, onclick: () => openProject(work) }, 'How it was built'),
          linksFor(work))));
  };

  const workSection = () => h('section', { id: 'work', class: 'work' },
    h('h2', null, 'Selected work'),
    cases.map(caseOf));

  const indexSection = () => h('section', { id: 'all', class: 'all' },
    h('h2', null, `All ${works.length} projects`),
    h('ul', { class: 'cards' }, works.map((work) => h('li', null,
      h('button', { type: 'button', dataset: { tone: work.id }, onclick: () => openProject(work) },
        picture(work),
        h('span', { class: 'card-text' },
          h('b', { dir: 'auto' }, work.name),
          h('span', { dir: 'auto' }, work.kind || work.summary),
          (work.liveUrl || work.repoUrl) && h('i', { class: work.liveUrl ? 'state live' : 'state' }, work.liveUrl ? 'Live' : 'Code')))))));

  // -------------------------------------------------------------- tools ----

  // Tools come from the projects themselves, so each one has evidence behind it.
  const key = (tag) => tag.toLowerCase().replace(/\.?js$/, '').replace(/\d+$/, '').trim() || tag.toLowerCase();
  const tools = new Map();
  for (const work of works) {
    for (const tag of work.tags) {
      const k = /^javascript$/i.test(tag) ? 'javascript' : key(tag);
      if (!tools.has(k)) tools.set(k, { label: tag, works: [] });
      const tool = tools.get(k);
      if (!tool.works.includes(work)) tool.works.push(work);
      if (/[a-z][A-Z]/.test(tag)) tool.label = tag; // prefer "TypeScript" over "Typescript"
    }
  }
  const ranked = [...tools.values()].sort((a, b) => b.works.length - a.works.length || a.label.localeCompare(b.label));
  const shared = ranked.filter((t) => t.works.length > 1).slice(0, 14);
  const hasTools = settings.showSkills && (shared.length > 0 || skills.length > 0);

  function toolsSection() {
    const count = (n) => `${n} ${n === 1 ? 'project' : 'projects'}`;
    const shown = h('div', { class: 'shown', 'aria-live': 'polite' });
    const buttons = new Map();
    function pick(tool) {
      buttons.forEach((button, t) => button.setAttribute('aria-pressed', String(t === tool)));
      shown.replaceChildren(
        h('p', null, `${tool.label} in ${count(tool.works.length)}`),
        h('ul', null, tool.works.map((work, i) => h('li', { style: `--i:${i}` },
          h('button', { type: 'button', onclick: () => openProject(work) }, picture(work), h('span', { dir: 'auto' }, work.name))))));
      toolsSection.current = tool.works[0];
      if (toolsSection.inView) wear(tool.works[0]);
    }
    const choice = (tool) => {
      const button = h('button', { type: 'button', onclick: () => pick(tool) }, h('span', null, tool.label), h('span', { class: 'count', 'aria-label': count(tool.works.length) }, String(tool.works.length)));
      buttons.set(tool, button);
      return button;
    };
    const main = shared.length ? shared : ranked.slice(0, 10);
    const rest = ranked.filter((t) => !main.includes(t));
    // Skills from the admin that no project mentions are still listed, but plainly.
    const also = skills.map((s) => s.name).filter((n) => !tools.has(key(n)));
    const section = h('section', { id: 'tools', class: 'tools' },
      h('h2', null, main.length ? 'Pick a tool, see the work' : 'Tools I work with'),
      main.length > 0 && h('div', { class: 'choices' },
        main.map(choice),
        rest.length > 0 && h('details', null, h('summary', null, `${rest.length} more tools`), h('div', null, rest.map(choice)))),
      main.length > 0 && shown,
      also.length > 0 && h('p', { class: 'also' }, `I also work with ${sentence(list(also))}`));
    if (main.length) pick(main[0]);
    return section;
  }

  // ----------------------------------------------- services, about, past ----

  const servicesSection = () => h('section', { id: 'services', class: 'services' },
    h('h2', null, 'What I can build for you'),
    h('dl', null, services.map((s) => h('div', null, icon(s.icon, 26), h('dt', { dir: 'auto' }, s.title), h('dd', { dir: 'auto' }, s.description)))));

  const aboutSection = () => h('section', { id: 'about', class: 'about' },
    profile.avatar && h('img', { src: profile.avatar, alt: `Portrait of ${profile.name}`, loading: 'lazy', decoding: 'async' }),
    h('div', { class: 'about-text' },
      h('h2', { dir: 'auto' }, `About ${firstName}`),
      h('div', { class: 'prose' }, paragraphs(profile.about).map((p) => h('p', { dir: 'auto' }, p))),
      stats.length > 0 && h('ul', { class: 'figures' }, stats.map((s) => h('li', null, h('b', { dataset: { to: s.value, suffix: s.suffix } }, `${s.value.toLocaleString('en-US')}${s.suffix}`), ` ${s.label.toLowerCase()}`)))));

  const span = (period) => period.replace(/\s+-\s+/g, ' — ');
  const pastSection = () => h('section', { id: 'experience', class: 'past' },
    h('h2', null, experience.some((e) => e.kind === 'work') ? 'Where I’ve worked and studied' : 'Where I studied'),
    h('ol', null, experience.map((item) => h('li', null,
      h('p', { class: 'when' }, span(item.period)),
      h('div', null,
        h('h3', { dir: 'auto' }, item.company),
        h('p', { class: 'what', dir: 'auto' }, item.role.replace(/\s+/g, ' ')),
        paragraphs(item.description).map((p) => h('p', { dir: 'auto' }, sentence(p))))))));

  const certificatesSection = () => h('section', { id: 'certificates', class: 'certificates' },
    h('h2', null, 'Certificates'),
    h('ul', { class: 'prints' }, certificates.map((c) => h('li', null,
      c.image && h('a', { href: c.image, target: '_blank', rel: 'noopener' }, h('img', { src: c.image, alt: `${c.title}, ${c.issuer}`, loading: 'lazy' })),
      h('h3', { dir: 'auto' }, c.title),
      h('p', { dir: 'auto' }, [c.issuer, c.date].filter(Boolean).join(', ')),
      c.credentialUrl && h('a', { class: 'link', href: c.credentialUrl, ...external(c.credentialUrl) }, 'Check the certificate')))));

  // ------------------------------------------------------------ contact ----

  let about = null;
  function ask(work) {
    if (about) { about.value = work.id; about.dispatchEvent(new Event('change')); }
    document.getElementById('contact').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
    document.getElementById('c-message')?.focus({ preventScroll: true });
  }

  function contactSection() {
    const status = h('p', { class: 'status', role: 'status' });
    const submit = h('button', { class: 'button', type: 'submit' }, 'Send message');
    const field = (id, text, control) => h('div', { class: 'field' }, h('label', { for: id }, text), control);
    const reminder = h('div', { class: 'reminder' });

    about = h('select', { id: 'c-about' }, h('option', { value: '' }, 'Something new'), works.map((w) => h('option', { value: w.id }, `Something like ${w.name}`)));
    about.addEventListener('change', () => {
      const work = works.find((w) => w.id === about.value);
      reminder.replaceChildren(...(work ? [picture(work, { eager: true })] : []));
      wear(work ?? showcase.current ?? null);
    });

    const form = h('form', null,
      works.length > 0 && field('c-about', 'What do you need?', about),
      field('c-name', 'Your name', h('input', { id: 'c-name', name: 'name', required: true, minlength: 2, maxlength: 80, autocomplete: 'name', dir: 'auto' })),
      field('c-email', 'Your email', h('input', { type: 'email', id: 'c-email', name: 'email', required: true, maxlength: 120, autocomplete: 'email' })),
      field('c-message', 'Your message', h('textarea', { id: 'c-message', name: 'message', rows: 5, required: true, minlength: 10, maxlength: 2800, dir: 'auto' })),
      h('div', { class: 'hp', 'aria-hidden': 'true' }, h('label', { for: 'c-site' }, 'Leave this empty'), h('input', { id: 'c-site', name: 'website', tabindex: -1, autocomplete: 'off' })),
      submit, status);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      status.textContent = '';
      submit.disabled = true;
      submit.textContent = 'Sending…';
      const body = Object.fromEntries(new FormData(form));
      const work = works.find((w) => w.id === about.value);
      if (work) body.message = `[Something like ${work.name}]\n${body.message}`;
      try {
        const res = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const reply = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(reply.error || 'The message was not sent. Please try again.');
        form.reset();
        reminder.replaceChildren();
        status.textContent = `Your message was sent. ${firstName} will answer by email.`;
      } catch (err) {
        status.textContent = err instanceof TypeError ? 'No connection, so the message was not sent. Check your internet and send it again.' : err.message;
      } finally {
        submit.disabled = false;
        submit.textContent = 'Send message';
      }
    });

    const digits = profile.phone.replace(/\D/g, '');
    return h('section', { id: 'contact', class: 'contact' },
      h('div', { class: 'contact-side' },
        h('h2', null, 'Tell me what you need built'),
        h('ul', { class: 'ways' },
          profile.email && h('li', null, h('a', { class: 'link', href: `mailto:${profile.email}` }, profile.email)),
          profile.phone && h('li', null, h('a', { class: 'link', href: `tel:${profile.phone.startsWith('+') ? '+' : ''}${digits}` }, profile.phone)),
          digits.length >= 11 && profile.phone.startsWith('+') && h('li', null, h('a', { class: 'link', href: `https://wa.me/${digits}`, ...external('https:') }, 'Message me on WhatsApp'))),
        profile.available && h('p', null, sentence(profile.availabilityText || 'Available for work'), profile.location ? ` Based in ${profile.location}.` : ''),
        reminder),
      form);
  }

  const SOCIAL = { github: 'GitHub', linkedin: 'LinkedIn', twitter: 'X', facebook: 'Facebook', instagram: 'Instagram', youtube: 'YouTube', behance: 'Behance', dribbble: 'Dribbble', telegram: 'Telegram', whatsapp: 'WhatsApp', website: 'Website', email: 'Email' };
  function footer() {
    const toggle = h('button', { class: 'link', type: 'button' });
    const label = () => { toggle.textContent = root.dataset.theme === 'dark' ? 'Use the light page' : 'Use the dark page'; };
    toggle.addEventListener('click', () => {
      morph(null, () => {
        root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
        try { localStorage.setItem('pf-theme', root.dataset.theme); } catch { /* storage blocked */ }
        label();
      }, () => null);
    });
    label();
    document.getElementById('footer').append(
      h('p', { dir: 'auto' }, `© ${new Date().getFullYear()} ${profile.name}`),
      h('div', { class: 'links' }, socials.map((s) => h('a', { class: 'link', href: s.url, ...external(s.url) }, SOCIAL[s.platform] || s.platform)), toggle));
  }

  // ------------------------------------------------------------- effects ----

  function effects() {
    // The project in the middle of the screen lends its colour to the page.
    const zones = [
      [document.querySelector('.opening'), () => showcase.current ?? null],
      ...[...document.querySelectorAll('.case')].map((el) => [el, () => works.find((w) => w.id === el.dataset.work)]),
      ...[...document.querySelectorAll('main > section:not(.work, .contact, .tools)')].map((el, i) => [el, () => lead[(i + 3) % lead.length] ?? null]), // each a different project's colour
      [document.querySelector('.tools'), () => toolsSection.current ?? null],
      [document.querySelector('.contact'), () => works.find((w) => w.id === about.value) ?? showcase.current ?? null],
    ].filter(([el]) => el);
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.target.id === 'tools') toolsSection.inView = entry.isIntersecting;
        if (entry.isIntersecting) wear(zones.find(([el]) => el === entry.target)[1]());
      }
    }, { rootMargin: '-50% 0px -50% 0px' });
    zones.forEach(([el]) => io.observe(el));

    // The menu marks the part you are reading.
    const marks = new Map([...document.querySelectorAll('.menu a[href^="#"]:not(.name)')].map((a) => [a.hash.slice(1), a]));
    const reading = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) marks.forEach((a, id) => a.toggleAttribute('data-here', id === entry.target.id));
    }, { rootMargin: '-45% 0px -50% 0px' });
    document.querySelectorAll('.opening, main > section').forEach((el) => reading.observe(el));

    if (reduceMotion) return;

    // Blocks arrive as they are reached; cards on one row follow each other.
    const seen = new IntersectionObserver((entries) => {
      entries.filter((entry) => entry.isIntersecting).forEach(({ target }, i) => {
        target.style.setProperty('--i', i);
        target.classList.add('in');
        target.querySelectorAll('[data-to]').forEach(countUp);
        seen.unobserve(target);
      });
    }, { rootMargin: '0px 0px -10% 0px' });
    document.querySelectorAll('main > section > h2, .case, .cards li, .choices, .shown, .services dl > div, .about > img, .about-text, .past li, .contact-side, .contact form').forEach((el) => { el.classList.add('enter'); seen.observe(el); });

    if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    // A light under the cursor on cards, and a slight tilt on the opening picture.
    document.addEventListener('pointermove', (e) => {
      const card = e.target.closest?.('.names button, .case, .cards button, .services dl > div, .past li');
      if (!card) return;
      const box = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - box.left}px`);
      card.style.setProperty('--my', `${e.clientY - box.top}px`);
    }, { passive: true });
    const stage = document.querySelector('.stage');
    stage?.addEventListener('pointermove', (e) => {
      const box = stage.getBoundingClientRect();
      stage.style.setProperty('--ry', `${((e.clientX - box.left) / box.width - 0.5) * 7}deg`);
      stage.style.setProperty('--rx', `${((e.clientY - box.top) / box.height - 0.5) * -7}deg`);
    }, { passive: true });
    stage?.addEventListener('pointerleave', () => { stage.style.removeProperty('--rx'); stage.style.removeProperty('--ry'); });
  }

  function countUp(el) {
    const to = Number(el.dataset.to);
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / 1100);
      el.textContent = Math.round(to * (1 - (1 - t) ** 3)).toLocaleString('en-US') + el.dataset.suffix;
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ---------------------------------------------------------------- boot ----

  const main = document.getElementById('top');
  main.append(opening());
  if (settings.showProjects && works.length) main.append(workSection(), indexSection());
  if (hasTools) main.append(toolsSection());
  if (settings.showServices && services.length) main.append(servicesSection());
  if (settings.showAbout && profile.about) main.append(aboutSection());
  if (settings.showExperience && experience.length) main.append(pastSection());
  if (settings.showCertificates && certificates.length) main.append(certificatesSection());
  if (settings.showContact) main.append(contactSection());
  document.body.append(dialog);
  footer();
  effects();

  // A shared link such as /#project-3abb9a opens that project.
  const linked = works.find((w) => location.hash === `#project-${w.id}`);
  if (linked) openProject(linked);
  else if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView();
})();
