// "Cinema" design: the page opens in a 3D hall (hall.js) and scrolling walks past the featured
// projects. Same data as the other designs (inline JSON from render.js), built with DOM APIs only.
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
  const sentence = (text) => (/[.!?…]$/.test(text) ? text : `${text}.`);
  const list = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

  // "ATHR — Bilingual Fashion Store" -> name "ATHR", kind "Bilingual Fashion Store".
  const works = projects.map((p) => {
    const [name, ...rest] = p.title.split(/\s+[—–-]\s+/);
    return { ...p, name: name.replace(/\s*\([^)]*\)$/, '') || name, kind: rest.join(' — ') };
  });
  // A summary cut off by the length limit in the admin ends at its last whole sentence.
  const brief = (work) => {
    const text = work.summary || work.kind;
    const cut = !/[.!?…]$/.test(text) && work.description.startsWith(text) && text.search(/[.!?]\s[^.!?]*$/);
    return cut > 0 ? text.slice(0, cut + 1) : text;
  };
  const showWork = settings.showProjects && works.length > 0;
  const starred = works.filter((p) => p.featured);
  const lead = (starred.length ? starred : works).slice(0, 6);
  const hung = [...lead, ...works.filter((w) => !lead.includes(w))]; // order of the screens in the hall

  // ------------------------------------------------------------- colour ----

  // The picture's most present hue, as a bright colour: it lights the floor and the air around the picture.
  const tones = new Map();
  function toneOf(img) {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [48, 30];
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, 48, 30);
    const { data: px } = ctx.getImageData(0, 0, 48, 30);
    const bins = Array.from({ length: 24 }, () => ({ weight: 0, rgb: [0, 0, 0] }));
    for (let i = 0; i < px.length; i += 4) {
      const c = [px[i] / 255, px[i + 1] / 255, px[i + 2] / 255];
      const max = Math.max(...c), span = max - Math.min(...c);
      if (span < 0.06) continue;
      const [r, g, b] = c;
      const hue = max === r ? ((g - b) / span + 6) % 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4;
      const bin = bins[Math.floor(hue * 4) % 24];
      bin.weight += span;
      c.forEach((v, k) => { bin.rgb[k] += v * span; });
    }
    const top = bins.reduce((best, bin) => (bin.weight > best.weight ? bin : best));
    if (top.weight < 4) return [0.55, 0.62, 0.8];
    const max = Math.max(...top.rgb), min = Math.min(...top.rgb);
    return top.rgb.map((v) => 0.2 + 0.72 * ((v - min) / (max - min || 1)));
  }
  function learnTone(work, img) {
    if (!tones.has(work.id)) {
      try { tones.set(work.id, toneOf(img)); } catch { return null; /* host without CORS */ }
      const css = `rgb(${tones.get(work.id).map((v) => Math.round(v * 255)).join(' ')})`;
      document.querySelectorAll(`[data-tone="${work.id}"]`).forEach((el) => el.style.setProperty('--tone', css));
    }
    return tones.get(work.id);
  }
  const toneStyle = (work) => (tones.has(work.id) ? `--tone:rgb(${tones.get(work.id).map((v) => Math.round(v * 255)).join(' ')})` : null);

  function picture(work, { eager = false } = {}) {
    if (!work.image) return h('div', { class: 'picture blank' }, h('span', { dir: 'auto' }, work.name));
    const img = h('img', { alt: `${work.name}: ${work.summary || work.kind}`, decoding: 'async' });
    img.crossOrigin = 'anonymous'; // lets the canvas read its colours
    if (!eager) img.loading = 'lazy';
    img.addEventListener('load', () => learnTone(work, img));
    img.addEventListener('error', () => {
      if (img.crossOrigin) { img.removeAttribute('crossorigin'); img.src = work.image; }
    }, { once: true });
    img.src = work.image;
    return h('div', { class: 'picture' }, img);
  }

  // ------------------------------------------------------ project, opened ----

  const linksFor = (work) => [
    work.liveUrl && h('a', { class: 'link', href: work.liveUrl, ...external(work.liveUrl) }, /play\.google|\.apk/.test(work.liveUrl) ? 'Get the app' : 'Visit the site'),
    work.repoUrl && h('a', { class: 'link', href: work.repoUrl, ...external(work.repoUrl) }, 'See the code'),
  ];

  // A tile's picture grows into the project page. From the hall, the camera moves into the screen instead.
  const canMorph = Boolean(document.startViewTransition) && !reduceMotion;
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

  let hall = null;
  let source = null; // the picture the open project came from
  const dialog = h('dialog', { class: 'project', 'aria-labelledby': 'project-name' });

  function closeProject() {
    if (!dialog.open) return;
    morph(source ? onScreen(dialog.querySelector('.picture')) : null, () => dialog.close(), () => onScreen(source));
  }
  function openProject(work, from) {
    if (!dialog.open) source = from?.querySelector?.('.picture') ?? null;
    if (from === 'hall' && hall && !reduceMotion) {
      hall.dive(true);
      stage.classList.add('diving');
      setTimeout(() => showProject(work), 420);
      return;
    }
    morph(dialog.open ? null : onScreen(source), () => showProject(work), () => (source ? dialog.querySelector('.picture') : null));
  }
  function showProject(work) {
    const next = works[(works.indexOf(work) + 1) % works.length];
    dialog.dataset.tone = work.id;
    dialog.style.setProperty('--tone', '');
    if (tones.has(work.id)) dialog.setAttribute('style', toneStyle(work));
    dialog.replaceChildren(
      h('div', { class: 'project-bar' }, h('button', { class: 'button glass', type: 'button', onclick: closeProject }, 'Close')),
      h('div', { class: 'project-page' },
        h('h2', { id: 'project-name', dir: 'auto' }, work.name),
        work.kind && h('p', { class: 'kind', dir: 'auto' }, work.kind),
        picture(work, { eager: true }),
        h('div', { class: 'project-text' },
          h('div', { class: 'prose' }, paragraphs(work.description || work.summary).map((p) => h('p', { dir: 'auto' }, p))),
          h('div', { class: 'project-facts' },
            work.tags.length > 0 && [h('h3', null, 'Built with'), h('ul', { class: 'tags' }, work.tags.map((t) => h('li', null, t)))],
            h('div', { class: 'links' }, linksFor(work)),
            settings.showContact && h('button', { class: 'button', type: 'button', onclick: () => { dialog.close(); ask(work); } }, 'Ask for something similar'),
            next !== work && h('button', { class: 'link', type: 'button', onclick: () => { source = null; openProject(next); } }, `Next: ${next.name}`)))));
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    root.classList.add('locked');
    history.replaceState(null, '', `#project-${work.id}`);
  }
  dialog.addEventListener('cancel', (e) => { if (canMorph) { e.preventDefault(); closeProject(); } });
  dialog.addEventListener('close', () => {
    root.classList.remove('locked');
    hall?.dive(false);
    stage?.classList.remove('diving');
    if (location.hash.startsWith('#project-')) history.replaceState(null, '', location.pathname + location.search);
  });

  // ---------------------------------------------------------- the hall ----

  function menu() {
    const links = [
      showWork && ['#projects', 'Projects'],
      settings.showAbout && profile.about && ['#about', 'About'],
      settings.showContact && ['#contact', 'Contact'],
    ].filter(Boolean).map(([href, label]) => h('a', { href }, label));
    return h('nav', { class: 'menu', 'aria-label': 'Main' }, h('a', { class: 'name', href: '#top', dir: 'auto' }, profile.name), h('div', null, links));
  }

  // The last two words carry the accent gradient.
  function highlight(title) {
    const words = title.trim().split(/\s+/);
    const word = (text, i, extra = '') => [h('span', { class: `word${extra}`, style: `--i:${i}` }, text), ' '];
    if (words.length < 4) return word(title, 0, ' grad');
    return [words.slice(0, -2).map((w, i) => word(w, i)), word(words.slice(-2).join(' '), words.length - 2, ' grad')];
  }

  function opening() {
    const [first, ...rest] = (profile.headline || profile.role).split(/\s+[—–]\s+/);
    const fits = first.length <= 90;
    const context = fits ? rest.join(' — ') : profile.headline;
    return h('header', { class: 'opening' },
      profile.available && h('p', { class: 'pill' }, h('i'), profile.availabilityText || 'Available for work'),
      h('h1', { dir: 'auto' }, highlight(fits ? first : profile.role)),
      context && h('p', { class: 'context', dir: 'auto' }, sentence(capital(context))),
      h('div', { class: 'action' },
        showWork
          ? h('a', { class: 'button', href: '#projects', onclick: (e) => { if (hall) { e.preventDefault(); walkTo(1); } } }, 'Walk through my work')
          : settings.showContact && h('a', { class: 'button', href: '#contact' }, `Contact ${firstName}`),
        profile.resume && h('a', { class: 'button glass', href: profile.resume, target: '_blank', rel: 'noopener' }, 'Read my CV')));
  }

  const captionOf = (work, i) => h('article', { class: 'caption', dataset: { tone: work.id, side: i % 2 ? 'right' : 'left' } },
    h('h2', { dir: 'auto' }, work.name),
    h('p', { dir: 'auto' }, brief(work)),
    work.tags.length > 0 && h('ul', { class: 'tags' }, work.tags.slice(0, 4).map((t) => h('li', null, t))),
    h('div', { class: 'links' },
      h('button', { class: 'button', type: 'button', 'aria-label': `How ${work.name} was built`, onclick: (e) => openProject(work, hall ? 'hall' : e.currentTarget.closest('.caption')) }, 'How it was built'),
      linksFor(work)));

  let runway = null, stage = null;
  const step = () => (runway.offsetHeight - stage.offsetHeight) / (lead.length + 1);
  const walkTo = (n) => scrollTo({ top: runway.offsetTop + n * step(), behavior: reduceMotion ? 'auto' : 'smooth' });

  function hallSection() {
    const head = opening();
    if (!showWork) return h('section', { class: 'runway flat' }, head);

    const captions = lead.map(captionOf);
    const canvas = h('canvas', { 'aria-hidden': 'true' });
    const shade = h('div', { class: 'shade' }), veil = h('div', { class: 'veil' }); // keep text readable over the hall
    const chapters = lead.map((work, i) => h('button', { type: 'button', onclick: () => walkTo(i + 1) }, h('span', { dir: 'auto' }, work.name)));
    const rail = h('div', { class: 'chapters', role: 'group', 'aria-label': 'Go to a project' }, chapters);
    stage = h('div', { class: 'stage' }, canvas, shade, veil, head, captions, rail);
    runway = h('section', { class: 'runway', style: `--stops:${lead.length}`, 'aria-label': 'Featured projects' }, stage);

    // Without WebGL2, or for people who asked for less motion, the same content is a plain list.
    const flatten = () => {
      hall = null;
      runway.classList.add('flat');
      canvas.remove();
      rail.remove();
      head.removeAttribute('style');
      [head, ...captions].forEach((el) => { el.inert = false; el.removeAttribute('style'); });
      captions.forEach((el, i) => { if (!el.querySelector('.picture')) el.prepend(picture(lead[i])); });
    };

    queueMicrotask(() => {
      if (!reduceMotion) {
        hall = window.createHall(canvas, {
          screens: hung.map((w) => ({ name: w.name, image: w.image })),
          stops: lead.length,
          accents: [settings.accentFrom, settings.accentTo],
          onTone: (i, img) => learnTone(hung[i], img),
          onLost: flatten,
        });
      }
      if (!hall) return flatten();

      const put = (el, on, y = 0) => {
        el.style.opacity = on.toFixed(3);
        el.style.transform = y ? `translate3d(0,${y.toFixed(1)}px,0)` : '';
        el.style.visibility = on > 0.01 ? 'visible' : 'hidden';
        el.inert = on < 0.5;
      };
      let drawn = -1, active = -2;
      const follow = () => {
        if (!hall) return;
        const p = hall.shown;
        if (p !== drawn) {
          drawn = p;
          const out = smooth(0.04, 0.34, p);
          put(head, 1 - out, out * -60);
          captions.forEach((el, i) => { const away = p - i - 1; put(el, 1 - smooth(0.16, 0.36, Math.abs(away)), away * -70); });
          shade.style.setProperty('--on', smooth(0.2, 0.8, p).toFixed(3));
          const front = clamp(Math.round(p), 1, lead.length);
          veil.dataset.side = captions[front - 1].dataset.side;
          veil.style.opacity = (1 - smooth(0.2, 0.46, Math.abs(p - front))).toFixed(3);
          const here = p < 0.55 || p > lead.length + 0.5 ? -1 : Math.round(p) - 1;
          rail.classList.toggle('on', here >= 0);
          rail.inert = here < 0;
          if (here !== active) {
            active = here;
            chapters.forEach((b, i) => b.setAttribute('aria-current', String(i === here)));
          }
        }
        requestAnimationFrame(follow);
      };
      const read = () => hall?.go(clamp((scrollY - runway.offsetTop) / step(), 0, lead.length + 1));
      addEventListener('scroll', read, { passive: true });
      addEventListener('resize', read);
      read();
      follow();

      // A click on a screen walks to it, or opens it when it is the one in front.
      const under = (e) => { const box = canvas.getBoundingClientRect(); return hall?.pick((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height) ?? -1; };
      canvas.addEventListener('click', (e) => {
        const i = under(e);
        if (i < 0) return;
        if (i === active || i >= lead.length) openProject(hung[i], i === active ? 'hall' : null);
        else walkTo(i + 1);
      });
      if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
        stage.addEventListener('pointermove', (e) => {
          hall?.aim((e.clientX / innerWidth - 0.5) * 2, (e.clientY / innerHeight - 0.5) * 2);
          if (e.target === canvas) canvas.style.cursor = under(e) >= 0 ? 'pointer' : '';
        }, { passive: true });
      }
    });
    return runway;
  }

  // ---------------------------------------------------------- projects ----

  // Tools come from the projects themselves, so each one has evidence behind it.
  const key = (tag) => (/^javascript$/i.test(tag) ? 'javascript' : tag.toLowerCase().replace(/\.?js$/, '').replace(/\d+$/, '').trim() || tag.toLowerCase());
  const tools = new Map();
  for (const work of works) {
    for (const tag of work.tags) {
      const k = key(tag);
      if (!tools.has(k)) tools.set(k, { label: tag, works: [] });
      const tool = tools.get(k);
      if (!tool.works.includes(work)) tool.works.push(work);
      if (/[a-z][A-Z]/.test(tag)) tool.label = tag; // prefer "TypeScript" over "Typescript"
    }
  }
  const shared = [...tools.values()].filter((t) => t.works.length > 1).sort((a, b) => b.works.length - a.works.length || a.label.localeCompare(b.label)).slice(0, 11);
  const plain = skills.map((s) => s.name).filter((n) => !tools.has(key(n))); // skills no project mentions

  function projectsSection() {
    const tiles = new Map(works.map((work) => [work, h('li', { dataset: { tone: work.id } },
      h('button', { type: 'button', onclick: (e) => openProject(work, e.currentTarget) },
        picture(work),
        h('span', { class: 'tile-text' },
          h('b', { dir: 'auto' }, work.name),
          (work.liveUrl || work.repoUrl) && h('i', { class: work.liveUrl ? 'live' : '' }, work.liveUrl ? 'Live' : 'Code'),
          h('span', { dir: 'auto' }, work.kind || brief(work)))))]));
    const grid = h('ul', { class: 'tiles' }, [...tiles.values()]);
    const buttons = new Map();
    const status = h('p', { class: 'visually-hidden', role: 'status' });

    function pick(tool) {
      buttons.forEach((b, t) => b.setAttribute('aria-pressed', String(t === tool)));
      const shown = tool ? tool.works : works;
      const change = () => {
        grid.classList.add('settled'); // tiles that never scrolled into view must not stay hidden
        grid.replaceChildren(...shown.map((w) => tiles.get(w)));
      };
      status.textContent = `${shown.length} ${shown.length === 1 ? 'project' : 'projects'}`;
      if (!canMorph) return change();
      const name = (on) => tiles.forEach((el, w) => { el.style.viewTransitionName = on ? `tile-${w.id}` : ''; });
      name(true);
      document.startViewTransition(change).finished.finally(() => name(false));
    }
    const choice = (tool, label, count) => {
      const button = h('button', { type: 'button', 'aria-pressed': String(!tool), onclick: () => pick(tool) }, label, h('span', { 'aria-hidden': 'true' }, String(count)));
      buttons.set(tool, button);
      return button;
    };
    return h('section', { id: 'projects', class: 'projects' },
      h('h2', null, 'Every project, by the tools behind it'),
      settings.showSkills && shared.length > 1 && h('div', { class: 'choices', role: 'group', 'aria-label': 'Filter by tool' }, choice(null, 'All', works.length), shared.map((t) => choice(t, t.label, t.works.length))),
      status, grid,
      settings.showSkills && plain.length > 0 && h('p', { class: 'also' }, `I also work with ${sentence(list(plain))}`));
  }

  const skillsSection = () => h('section', { id: 'projects', class: 'projects' },
    h('h2', null, 'Tools I work with'), h('p', { class: 'also' }, sentence(list(skills.map((s) => s.name)))));

  // ------------------------------------------- about, services, past ----

  function aboutSection() {
    const [first, ...rest] = paragraphs(profile.about);
    // One or two opening sentences are set large and light up word by word; the rest reads as text.
    const parts = first.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [first];
    let big = parts.shift().trim();
    if (big.length > 260) { rest.unshift(first); big = ''; } else if (parts.length) rest.unshift(parts.join('').trim());
    return h('section', { id: 'about', class: 'about' },
      big ? h('h2', { class: 'statement', dir: 'auto' }, big.split(/\s+/).map((w) => [h('span', null, w), ' '])) : h('h2', { dir: 'auto' }, `About ${firstName}`),
      h('div', { class: 'about-body' },
        profile.avatar && h('div', { class: 'portrait' }, h('img', { src: profile.avatar, alt: `Portrait of ${profile.name}`, loading: 'lazy', decoding: 'async' })),
        h('div', { class: 'about-text' },
          h('div', { class: 'prose' }, rest.map((p) => h('p', { dir: 'auto' }, p))),
          stats.length > 0 && h('ul', { class: 'figures' }, stats.map((s) => h('li', null, h('b', { dataset: { to: s.value, suffix: s.suffix } }, `${s.value.toLocaleString('en-US')}${s.suffix}`), s.label))))));
  }

  const servicesSection = () => h('section', { id: 'services', class: 'services' },
    h('h2', null, 'What I can build for you'),
    h('dl', null, services.map((s) => h('div', null, h('dt', { dir: 'auto' }, icon(s.icon, 30), s.title), h('dd', { dir: 'auto' }, s.description)))));

  const pastSection = () => h('section', { id: 'experience', class: 'past' },
    h('h2', null, experience.some((e) => e.kind === 'work') ? 'Where I’ve worked and studied' : 'Where I studied'),
    h('ol', null, experience.map((item) => h('li', null,
      h('p', { class: 'when' }, item.period.replace(/\s+-\s+/g, ' — ')),
      h('h3', { dir: 'auto' }, item.company),
      h('p', { class: 'what', dir: 'auto' }, item.role.replace(/\s+/g, ' ')),
      paragraphs(item.description).map((p) => h('p', { dir: 'auto' }, sentence(p)))))));

  const certificatesSection = () => h('section', { id: 'certificates', class: 'certificates' },
    h('h2', null, 'Certificates'),
    h('ul', { class: 'prints', tabIndex: 0, 'aria-label': 'Certificates' }, certificates.map((c) => h('li', null,
      c.image && h('a', { href: c.image, target: '_blank', rel: 'noopener' }, h('img', { src: c.image, alt: `${c.title}, ${c.issuer}`, loading: 'lazy' })),
      h('h3', { dir: 'auto' }, c.title),
      h('p', { dir: 'auto' }, [c.issuer, c.date].filter(Boolean).join(', ')),
      c.credentialUrl && h('a', { class: 'link', href: c.credentialUrl, ...external(c.credentialUrl) }, 'Check the certificate')))));

  // ----------------------------------------------------------- contact ----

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
    });

    const form = h('form', null,
      works.length > 0 && field('c-about', 'What do you need?', about),
      h('div', { class: 'pair' },
        field('c-name', 'Your name', h('input', { id: 'c-name', name: 'name', required: true, minlength: 2, maxlength: 80, autocomplete: 'name', dir: 'auto' })),
        field('c-email', 'Your email', h('input', { type: 'email', id: 'c-email', name: 'email', required: true, maxlength: 120, autocomplete: 'email' }))),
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
      h('h2', null, 'Tell me what you need built'),
      h('div', { class: 'contact-side' },
        profile.available && h('p', null, sentence(profile.availabilityText || 'Available for work'), profile.location ? ` Based in ${profile.location}.` : ''),
        h('ul', { class: 'ways' },
          profile.email && h('li', null, h('a', { class: 'link', href: `mailto:${profile.email}` }, profile.email)),
          profile.phone && h('li', null, h('a', { class: 'link', href: `tel:${profile.phone.startsWith('+') ? '+' : ''}${digits}` }, profile.phone)),
          digits.length >= 11 && profile.phone.startsWith('+') && h('li', null, h('a', { class: 'link', href: `https://wa.me/${digits}`, ...external('https:') }, 'Message me on WhatsApp'))),
        reminder),
      form);
  }

  const SOCIAL = { github: 'GitHub', linkedin: 'LinkedIn', twitter: 'X', facebook: 'Facebook', instagram: 'Instagram', youtube: 'YouTube', behance: 'Behance', dribbble: 'Dribbble', telegram: 'Telegram', whatsapp: 'WhatsApp', website: 'Website', email: 'Email' };
  const footer = () => document.getElementById('footer').append(
    h('p', { dir: 'auto' }, `© ${new Date().getFullYear()} ${profile.name}`),
    h('div', { class: 'links' }, socials.map((s) => h('a', { class: 'link', href: s.url, ...external(s.url) }, SOCIAL[s.platform] || s.platform))));

  // ----------------------------------------------------------- effects ----

  function effects() {
    // The bar gets a surface once it leaves the hall.
    const bar = document.querySelector('.menu');
    const solid = () => bar.classList.toggle('solid', scrollY > (runway?.classList.contains('flat') === false ? runway.offsetHeight - 90 : 40));
    addEventListener('scroll', solid, { passive: true });
    solid();

    const marks = new Map([...document.querySelectorAll('.menu div a')].map((a) => [a.hash.slice(1), a]));
    const reading = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) marks.forEach((a, id) => a.toggleAttribute('data-here', id === entry.target.id));
    }, { rootMargin: '-45% 0px -50% 0px' });
    document.querySelectorAll('main > section').forEach((el) => reading.observe(el));

    if (reduceMotion) return;

    // The statement lights up as it is read.
    const words = [...document.querySelectorAll('.statement span')];
    if (words.length) {
      const box = words[0].parentElement;
      box.classList.add('dim');
      const light = () => {
        const { top, height } = box.getBoundingClientRect();
        const t = clamp((innerHeight * 0.86 - top) / (innerHeight * 0.42 + height * 0.6)) * (words.length + 4);
        words.forEach((w, i) => w.style.setProperty('--lit', clamp((t - i) / 4).toFixed(2)));
      };
      addEventListener('scroll', light, { passive: true });
      light();
    }

    const seen = new IntersectionObserver((entries) => {
      entries.filter((entry) => entry.isIntersecting).forEach(({ target }, i) => {
        target.style.setProperty('--i', i);
        target.classList.add('in');
        target.querySelectorAll('[data-to]').forEach(countUp);
        seen.unobserve(target);
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    document.querySelectorAll('main > section:not(.runway) > h2:not(.statement), .choices, .tiles li, .portrait, .about-text, .services dl > div, .past li, .prints, .contact-side, .contact form, .runway.flat .caption').forEach((el) => { el.classList.add('enter'); seen.observe(el); });
  }

  function countUp(el) {
    const to = Number(el.dataset.to);
    const start = performance.now();
    const tick = (now) => {
      const t = clamp((now - start) / 1400);
      el.textContent = Math.round(to * (1 - (1 - t) ** 3)).toLocaleString('en-US') + el.dataset.suffix;
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  // -------------------------------------------------------------- boot ----

  const main = document.getElementById('top');
  main.before(menu());
  main.append(hallSection());
  if (settings.showAbout && profile.about) main.append(aboutSection());
  if (showWork) main.append(projectsSection());
  else if (settings.showSkills && skills.length) main.append(skillsSection());
  if (settings.showServices && services.length) main.append(servicesSection());
  if (settings.showExperience && experience.length) main.append(pastSection());
  if (settings.showCertificates && certificates.length) main.append(certificatesSection());
  if (settings.showContact) main.append(contactSection());
  document.body.append(dialog);
  footer();
  queueMicrotask(effects); // after the hall has decided whether it can run

  // A shared link such as /#project-3abb9a opens that project.
  const linked = works.find((w) => location.hash === `#project-${w.id}`);
  if (linked) openProject(linked);
  else if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView();
})();
