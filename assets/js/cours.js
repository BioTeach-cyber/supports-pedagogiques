(() => {
  const ROOT = new URL('../../', document.currentScript.src);
  const params = new URLSearchParams(location.search);
  const content = document.getElementById('page-content');
  const header = document.getElementById('page-header');
  const pageTitle = document.getElementById('page-title');
  const currentYear = new Date().getFullYear();
  const schoolYear = new Date().getMonth() >= 8
    ? `${currentYear}-${currentYear + 1}`
    : `${currentYear - 1}-${currentYear}`;

  const assetUrl = (path) => {
    if (!path) return '';
    const normalized = path
      .replace(/^\.\//, '')
      .replace(/^\/Images\/Lotties\//i, 'assets/lotties/')
      .replace(/^\/Images\/Numbers\//i, 'assets/lotties/Numbers/')
      .replace(/^lottie\//, 'assets/lotties/');
    return new URL(normalized, ROOT).href;
  };

  const courseDataUrl = (courseId, path) => {
    const courseRoot = new URL(`cours/${encodeURIComponent(courseId)}/`, ROOT);
    const normalizedPath = path.startsWith('cours/') ? path.slice('cours/'.length) : path;
    const normalizedCoursePath = normalizedPath.startsWith(`${courseId}/`)
      ? normalizedPath.slice(`${courseId}/`.length)
      : normalizedPath;
    return new URL(normalizedCoursePath, courseRoot).href;
  };

  let timelineAssetsPromise;
  const loadTimelineAssets = () => {
    if (timelineAssetsPromise) return timelineAssetsPromise;
    const loadScript = (source) => new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = source;
      script.onload = resolve;
      script.onerror = () => reject(new Error(`La bibliothèque ${source} n’a pas pu être chargée.`));
      document.head.append(script);
    });
    timelineAssetsPromise = loadScript('https://cdn.amcharts.com/lib/5/index.js')
      .then(() => loadScript('https://cdn.amcharts.com/lib/5/xy.js'))
      .then(() => loadScript('https://cdn.amcharts.com/lib/5/timeline.js'))
      .then(() => loadScript('https://cdn.amcharts.com/lib/5/locales/fr_FR.js'))
      .then(() => loadScript('https://cdn.amcharts.com/lib/5/themes/Animated.js'));
    return timelineAssetsPromise;
  };

  const chapterPageUrl = (courseId, chapter) => chapter.page
    ? courseDataUrl(courseId, chapter.page)
    : courseUrl(courseId, chapter.id);

  const courseUrl = (courseId, chapterId, activityId) => {
    const url = new URL('cours/', ROOT);
    url.searchParams.set('cours', courseId);
    if (chapterId) url.searchParams.set('chapitre', chapterId);
    if (activityId) url.searchParams.set('activite', activityId);
    return url.href;
  };

  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const objectiveLabel = (objective) => typeof objective === 'string'
    ? objective
    : objective?.libelle || '';

  const setTheme = (course) => {
    const color = course?.couleur || '#b7b7b7';
    document.documentElement.style.setProperty('--course-color', color);
    header.style.setProperty('--course-color', color);
    document.querySelector('meta[name="theme-color"]').content = color;
    return color;
  };

  const recolorLottie = (animationData, color) => {
    const hex = color.replace('#', '');
    const themeRgb = hex.match(/[\da-f]{2}/gi).slice(0, 3).map((part) => parseInt(part, 16) / 255);
    const blackRgb = [0, 0, 0];
    const isColor = (value) => Array.isArray(value)
      && (value.length === 3 || value.length === 4)
      && value.every((part) => typeof part === 'number' && part >= 0 && part <= 1);
    const recolorChannels = (channels) => {
      const isBlack = Math.max(channels[0], channels[1], channels[2]) < 0.02;
      return [...(isBlack ? blackRgb : themeRgb), channels.length === 4 ? channels[3] : 1];
    };
    const recolorGradient = (gradient) => {
      const result = [...gradient];
      const stops = Math.floor(result[0]);
      for (let stop = 0; stop < stops; stop += 1) {
        const offset = 1 + stop * 4;
        if (offset + 3 >= result.length) break;
        const channels = result.slice(offset + 1, offset + 4);
        const isBlack = Math.max(...channels) < 0.02;
        result.splice(offset + 1, 3, ...(isBlack ? blackRgb : themeRgb));
      }
      return result;
    };
    const recolorColor = (value) => {
      if (isColor(value)) return recolorChannels(value);
      if (Array.isArray(value)) {
        if (typeof value[0] === 'number' && value[0] > 1 && value.length >= 5) return recolorGradient(value);
        return value.map((item) => recolorColor(item));
      }
      if (!value || typeof value !== 'object') return value;
      if (Array.isArray(value.k)) {
        const result = { ...value };
        if (value.a === 1) {
          result.k = value.k.map((frame) => {
            if (!frame || typeof frame !== 'object') return frame;
            const next = { ...frame };
            if (Array.isArray(frame.s)) next.s = recolorColor(frame.s);
            if (Array.isArray(frame.e)) next.e = recolorColor(frame.e);
            return next;
          });
        } else {
          result.k = recolorColor(value.k);
        }
        return result;
      }
      return value;
    };

    const visit = (value, colorControl = false) => {
      if (Array.isArray(value)) return value.map((item) => visit(item, colorControl));
      if (!value || typeof value !== 'object') return value;
      const isColorControl = colorControl || value.mn === 'ADBE Color Control' || value.mn === 'ADBE Color Control-0001';
      for (const [key, item] of Object.entries(value)) {
        if (key === 'c' && item && typeof item === 'object' && 'k' in item) {
          value[key] = { ...item, k: recolorColor(item.k) };
        } else if (key === 'sc' && typeof item === 'string' && /^#[\da-f]{6}$/i.test(item)) {
          value[key] = item.toLowerCase() === '#000000' ? '#000000' : color;
        } else if (key === 'v' && isColorControl && item && typeof item === 'object' && 'k' in item) {
          value[key] = { ...item, k: recolorColor(item.k) };
        } else {
          value[key] = visit(item, isColorControl);
        }
      }
      return value;
    };

    return visit(JSON.parse(JSON.stringify(animationData)));
  };

  const mountLottie = async (container, path, color, loop = true) => {
    const lottiePlayer = window.lottie || globalThis.lottie || globalThis.bodymovin;
    if (!container || !path) return;
    if (!lottiePlayer) {
      container.textContent = 'Lecteur Lottie indisponible';
      return;
    }

    const showError = (error) => {
      container.replaceChildren();
      container.classList.add('lottie-error');
      container.textContent = 'Animation indisponible';
      container.title = `${path} : ${error.message || error}`;
    };

    const play = (animationData, fallbackData = null) => {
      let animation;
      try {
        animation = lottiePlayer.loadAnimation({
          container,
          renderer: 'svg',
          loop,
          autoplay: true,
          animationData
        });
      } catch (error) {
        if (fallbackData) return play(fallbackData);
        showError(error);
        return null;
      }
      animation.addEventListener('data_failed', () => {
        if (fallbackData) {
          animation.destroy();
          container.replaceChildren();
          play(fallbackData);
        } else {
          showError(new Error('Le lecteur n’a pas pu interpréter le fichier.'));
        }
      });
      animation.addEventListener('DOMLoaded', () => container.classList.remove('lottie-error'));
      return animation;
    };

    try {
      const url = assetUrl(path);
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) throw new Error(`Chargement HTTP ${response.status} pour ${url}`);
      const body = await response.text();
      if (!body.trim()) throw new Error(`Réponse vide depuis ${url}`);
      let original;
      try {
        original = JSON.parse(body);
      } catch (error) {
        throw new Error(`JSON invalide depuis ${url} : ${error.message}`);
      }
      const recolored = recolorLottie(original, color);
      return play(recolored, original);
    } catch (error) {
      showError(error);
      console.error(`Échec de chargement Lottie : ${path}`, error);
    }
  };

  const createQrCode = () => {
    const target = document.getElementById('page-qr');
    const enlargedTarget = document.getElementById('page-qr-large');
    const openButton = document.getElementById('qr-open');
    const dialog = document.getElementById('qr-dialog');
    const closeButton = document.getElementById('qr-close');
    const QrConstructor = window.QRCode || globalThis.QRCode;
    if (target && QrConstructor) {
      try {
        new QrConstructor(target, {
          text: location.href,
          width: 64,
          height: 64,
          colorDark: '#202a35',
          colorLight: '#ffffff',
          correctLevel: QrConstructor.CorrectLevel.M
        });
        new QrConstructor(enlargedTarget, {
          text: location.href,
          width: 280,
          height: 280,
          colorDark: '#202a35',
          colorLight: '#ffffff',
          correctLevel: QrConstructor.CorrectLevel.M
        });
      } catch {
        target.textContent = 'QR indisponible';
        return;
      }
    } else if (target) {
      target.textContent = 'QR indisponible';
      return;
    }

    openButton?.addEventListener('click', () => dialog?.showModal());
    closeButton?.addEventListener('click', () => dialog?.close());
    dialog?.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
  };

  const isActive = (item) => item?.statut !== 'inactif';

  const renderCourseList = async () => {
    pageTitle.textContent = 'Cours';
    document.title = 'Cours - Mes ressources pédagogiques';
    setTheme();
    const response = await fetch(new URL('cours/catalogue.json', ROOT));
    if (!response.ok) throw new Error('Le catalogue des cours est introuvable.');
    const catalogue = await response.json();
    const year = schoolYear;
    content.append(element('p', 'eyebrow', `Année scolaire ${year}`), element('h2', 'section-title', 'Cours de l’année en cours'));
    const grid = element('div', 'course-grid');
    let logoMounted = false;

    for (const courseId of catalogue.cours || []) {
      try {
        const courseResponse = await fetch(new URL(`cours/${encodeURIComponent(courseId)}/cours.json`, ROOT));
        if (!courseResponse.ok) continue;
        const course = await courseResponse.json();
        if (!isActive(course)) continue;
        if (Array.isArray(course.annees) && !course.annees.includes(year)) continue;
        const card = element('a', 'course-card');
        card.href = courseUrl(courseId);
        card.setAttribute('aria-label', `${(course.classes || []).join(' ')} - ${course.titre}`);
        card.style.setProperty('--course-color', course.couleur || '#7fbc48');
        const visual = element('span', 'course-card-lottie');
        visual.setAttribute('aria-hidden', 'true');
        const cardText = element('span', 'course-card-text');
        cardText.append(element('span', 'course-class', (course.classes || []).join(' · ')), element('strong', '', course.titre));
        card.append(visual, cardText);
        grid.append(card);
        mountLottie(visual, course.lottie, course.couleur || '#7fbc48');
        if (!logoMounted) {
          mountLottie(document.getElementById('brand-animation'), course.lottie, course.couleur || '#7fbc48');
          logoMounted = true;
        }
      } catch {
        continue;
      }
    }
    if (!grid.childElementCount) content.append(element('p', 'empty-state', 'Aucun cours n’est publié pour cette année scolaire.'));
    else content.append(grid);
  };

  const renderTimeline = async (course, host, message) => {
    const status = element('p', 'empty-state', 'Chargement de la frise…');
    message.append(status);

    let commonEvents = [];
    try {
      const response = await fetch(new URL('cours/dates-communes.json', ROOT));
      if (!response.ok) throw new Error('Les dates communes sont indisponibles.');
      const data = await response.json();
      commonEvents = data.evenements || [];
    } catch {
      status.textContent = 'Les dates communes n’ont pas pu être chargées.';
    }

    const [firstYear, secondYear] = schoolYear.split('-').map(Number);
    const schoolYearStart = new Date(firstYear, 8, 1);
    const schoolYearEnd = new Date(secondYear, 7, 31, 23, 59, 59, 999);
    const yearDuration = schoolYearEnd.getTime() - schoolYearStart.getTime();

    const eventCalendarDate = (value) => {
      const parts = String(value).slice(0, 10).split('-').map(Number);
      return new Date(parts[0], parts[1] - 1, parts[2]);
    };
    const parseEventDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value))
      ? eventCalendarDate(value).getTime()
      : Date.parse(value);
    const chapterEvents = (course.chapitres || []).filter((chapter) => isActive(chapter) && chapter.type !== 'tutoriel').flatMap((chapter, chapterIndex) => [
      {
        ...chapter,
        id: `chapter-${chapter.id || chapterIndex}`,
        type: 'chapitre',
        source: 'cours'
      },
      ...(chapter.evaluationsSecondaires || []).filter(isActive).map((evaluation, index) => ({
        ...evaluation,
        id: `evaluation-secondary-${chapter.id || chapterIndex}-${index}`,
        titre: `${chapter.id || `Chapitre ${chapterIndex + 1}`} - ${evaluation.titre || evaluation.type || 'Évaluation'}`,
        type: 'evaluation',
        source: 'cours'
      })),
      ...(chapter.evaluationFinale && isActive(chapter.evaluationFinale) ? [{
        ...chapter.evaluationFinale,
        id: `evaluation-final-${chapter.id || chapterIndex}`,
        titre: `${chapter.id || `Chapitre ${chapterIndex + 1}`} - ${chapter.evaluationFinale.titre || chapter.evaluationFinale.type || 'Évaluation finale'}`,
        type: 'evaluation',
        source: 'cours'
      }] : [])
    ]);
    const classes = course.classes || [];
      const events = [
        ...chapterEvents,
        ...commonEvents
        .filter((event) => event.annee === schoolYear && (event.classes || []).some((className) => classes.includes(className)))
        .map((event) => ({ ...event, source: 'commun' }))
    ];
    const categoryForEvent = (event) => {
      if (event.type === 'evaluation') return 'evaluations';
      if (event.type === 'chapitre' || event.type === 'cours') return 'cours';
      if (event.type === 'stage' || event.type === 'stages') return 'stages';
      if (event.type === 'examen' || event.type === 'examens') return 'examens';
      return 'vacances';
    };
    const datedEvents = events.filter((event) => {
      const start = parseEventDate(event.start);
      const end = event.end == null || event.type === 'evaluation' ? null : parseEventDate(event.end);
      return Number.isFinite(start)
        && start >= schoolYearStart.getTime()
        && start <= schoolYearEnd.getTime()
        && (end === null || (Number.isFinite(end) && end >= start && end <= schoolYearEnd.getTime()));
    }).sort((first, second) => parseEventDate(first.start) - parseEventDate(second.start));

    host.replaceChildren();
    if (!datedEvents.length) {
      status.textContent = 'Aucune date renseignée pour l’année scolaire en cours.';
      return;
    }

    status.remove();
    try {
      await loadTimelineAssets();
    } catch {
      message.append(status);
      status.textContent = 'La bibliothèque de la frise n’a pas pu être chargée.';
      return;
    }

    const am5 = window.am5;
    const am5xy = window.am5xy;
    const am5timeline = window.am5timeline;
    const am5locales_fr_FR = window.am5locales_fr_FR;
    const am5themes_Animated = window.am5themes_Animated;
    if (!am5 || !am5xy || !am5timeline || !am5locales_fr_FR || !am5themes_Animated) {
      message.append(status);
      status.textContent = 'La bibliothèque de la frise n’a pas pu être chargée.';
      return;
    }
    const categoryDefinitions = [
      { id: 'vacances', label: 'Vacances', color: '#4b91d1' },
      { id: 'stages', label: 'Stages', color: '#6f8e31' },
      { id: 'cours', label: 'Cours', color: course.couleur || '#7fbc48' },
      { id: 'evaluations', label: 'Évaluations', color: '#d14e4e' },
      { id: 'examens', label: 'Examens', color: '#8053ad' }
    ];
    const visibleCategories = new Set(datedEvents.map(categoryForEvent));
    const categories = categoryDefinitions.filter((category) => visibleCategories.has(category.id));
    const viewControls = element('div', 'timeline-view-controls');
    viewControls.setAttribute('role', 'group');
    viewControls.setAttribute('aria-label', 'Mode de représentation du calendrier');
    const viewOptions = [
      ['serpentine', 'Serpentine'],
      ['list', 'Liste chronologique'],
      ['calendar', 'Calendrier']
    ];
    const viewButtons = new Map();
    let setTimelineView;
    viewOptions.forEach(([view, label]) => {
      const button = element('button', 'secondary-button', label);
      button.type = 'button';
      button.setAttribute('aria-pressed', String(view === 'serpentine'));
      button.addEventListener('click', () => setTimelineView(view));
      viewButtons.set(view, button);
      viewControls.append(button);
    });
    host.before(viewControls);
    const controls = element('div', 'timeline-controls');
    controls.setAttribute('aria-label', 'Commandes du calendrier');
    const zoomIn = element('button', 'secondary-button', 'Zoom +');
    zoomIn.type = 'button';
    zoomIn.setAttribute('aria-label', 'Zoomer sur la frise');
    const zoomOut = element('button', 'secondary-button', 'Zoom −');
    zoomOut.type = 'button';
    zoomOut.setAttribute('aria-label', 'Dézoomer sur la frise');
    const today = element('button', 'primary-button', 'Aujourd’hui');
    today.type = 'button';
    today.setAttribute('aria-label', 'Afficher les dates autour d’aujourd’hui');
    controls.append(zoomIn, zoomOut, today);
    host.before(controls);
    const legend = element('div', 'timeline-legend');
    categories.forEach((category) => {
      const item = element('span', 'timeline-legend-item');
      const marker = element('span', 'timeline-legend-marker');
      marker.style.setProperty('--timeline-legend-color', category.color);
      marker.setAttribute('aria-hidden', 'true');
      item.append(marker, element('span', '', category.label));
      legend.append(item);
    });
    host.before(legend);
    host.setAttribute('role', 'region');
    host.setAttribute('aria-label', `Frise chronologique serpentine du cours ${course.titre}`);
    const details = element('article', 'timeline-details');
    details.setAttribute('aria-live', 'polite');
    details.append(element('p', 'empty-state', 'Sélectionnez un événement de la frise pour afficher ses détails.'));
    host.after(details);

    const listView = element('div', 'timeline-list-view');
    listView.hidden = true;
    const calendarView = element('section', 'timeline-calendar-view');
    calendarView.hidden = true;
    host.after(listView, calendarView);
    setTimelineView = (view) => {
      viewButtons.forEach((button, key) => button.setAttribute('aria-pressed', String(key === view)));
      host.hidden = view !== 'serpentine';
      controls.hidden = view !== 'serpentine';
      legend.hidden = view === 'list';
      listView.hidden = view !== 'list';
      calendarView.hidden = view !== 'calendar';
      if (view === 'calendar') renderCalendar();
      if (view === 'list') renderEventList();
    };
    let detailAnimation;
    const showDetails = async (event) => {
      detailAnimation?.destroy();
      detailAnimation = null;
      details.replaceChildren();
      const heading = element('h3', '', event.titre || event.type || 'Événement');
      details.append(heading);
      const eventCategory = categoryForEvent(event);
      const eventType = categories.find((category) => category.id === eventCategory)?.label || 'Événement';
      details.append(element('p', 'timeline-detail-type', eventType));
      details.style.setProperty('--timeline-category-color', `var(--timeline-${eventCategory})`);
      const dateLabel = event.end && event.type !== 'evaluation'
        ? `Du ${eventCalendarDate(event.start).toLocaleDateString('fr-FR')} au ${eventCalendarDate(event.end).toLocaleDateString('fr-FR')}`
        : `Le ${eventCalendarDate(event.start).toLocaleDateString('fr-FR')}`;
      details.append(element('p', 'timeline-detail-date', dateLabel));
      if (event.description) details.append(element('p', 'timeline-detail-description', event.description));
      if (event.classes?.length) details.append(element('p', 'timeline-detail-description', `Classe(s) : ${event.classes.join(', ')}`));
      if (event.lottie) {
        const visual = element('span', 'timeline-detail-lottie');
        visual.setAttribute('aria-hidden', 'true');
        details.append(visual);
        detailAnimation = await mountLottie(visual, event.lottie, course.couleur || '#7fbc48');
      }
      const targetPage = event.page || event.component || event.url;
      if (targetPage) {
        let targetUrl;
        try {
          targetUrl = event.source === 'cours' && !event.url
            ? new URL(courseDataUrl(params.get('cours'), targetPage))
            : new URL(targetPage, ROOT);
        } catch {
          targetUrl = null;
        }
        if (targetUrl && ['http:', 'https:'].includes(targetUrl.protocol)) {
          const linkLabel = eventCategory === 'evaluations' ? 'Ouvrir l’évaluation' : 'Ouvrir le contenu associé';
          const link = element('a', `${eventCategory === 'evaluations' ? 'primary-button' : 'secondary-button'} timeline-detail-link`, linkLabel);
          link.href = targetUrl.href;
          if (targetUrl.origin !== location.origin) {
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
          }
          details.append(link);
        }
      }
    };

    const dateOnly = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const eventEndDate = (event) => event.end && event.type !== 'evaluation'
      ? eventCalendarDate(event.end)
      : eventCalendarDate(event.start);
    const eventDateLabel = (event) => event.end && event.type !== 'evaluation'
      ? `Du ${eventCalendarDate(event.start).toLocaleDateString('fr-FR')} au ${eventEndDate(event).toLocaleDateString('fr-FR')}`
      : `Le ${eventCalendarDate(event.start).toLocaleDateString('fr-FR')}`;
    const createEventButton = (event, className) => {
      const button = element('button', className, event.titre || event.type || 'Événement');
      button.type = 'button';
      button.style.setProperty('--timeline-event-color', categories.find((category) => category.id === categoryForEvent(event))?.color || course.couleur || '#7fbc48');
      button.setAttribute('aria-label', `${event.titre || event.type || 'Événement'}, ${eventDateLabel(event)}`);
      button.addEventListener('click', () => showDetails(event));
      return button;
    };
    const renderEventList = () => {
      listView.replaceChildren();
      datedEvents.forEach((event) => {
        const item = element('article', 'timeline-list-item');
        const date = element('time', 'timeline-list-date', eventDateLabel(event));
        date.dateTime = String(event.start).slice(0, 10);
        const content = element('div', 'timeline-list-content');
        content.append(element('span', 'timeline-list-category', categories.find((category) => category.id === categoryForEvent(event))?.label || 'Événement'));
        content.append(createEventButton(event, 'timeline-event-button timeline-list-event'));
        if (event.description) content.append(element('p', 'timeline-list-description', event.description));
        item.append(date, content);
        listView.append(item);
      });
    };
    let calendarMode = 'month';
    let calendarDate = dateOnly(new Date());
    if (calendarDate < schoolYearStart || calendarDate > schoolYearEnd) calendarDate = new Date(firstYear, 8, 1);
    const renderCalendar = () => {
      calendarView.replaceChildren();
      const toolbar = element('div', 'timeline-calendar-toolbar');
      const navigation = element('div', 'timeline-calendar-navigation');
      const previous = element('button', 'secondary-button', '←');
      previous.type = 'button';
      previous.setAttribute('aria-label', calendarMode === 'month' ? 'Mois précédent' : 'Semaine précédente');
      const currentLabel = element('h3', 'timeline-calendar-title');
      const next = element('button', 'secondary-button', '→');
      next.type = 'button';
      next.setAttribute('aria-label', calendarMode === 'month' ? 'Mois suivant' : 'Semaine suivante');
      navigation.append(previous, currentLabel, next);
      const modeControls = element('div', 'timeline-calendar-modes');
      [['month', 'Mois'], ['week', 'Semaine']].forEach(([mode, label]) => {
        const button = element('button', 'secondary-button', label);
        button.type = 'button';
        button.setAttribute('aria-pressed', String(calendarMode === mode));
        button.addEventListener('click', () => {
          calendarMode = mode;
          renderCalendar();
        });
        modeControls.append(button);
      });
      const todayButton = element('button', 'primary-button', 'Aujourd’hui');
      todayButton.type = 'button';
      todayButton.addEventListener('click', () => {
        const todayDate = dateOnly(new Date());
        calendarDate = todayDate < schoolYearStart || todayDate > schoolYearEnd ? new Date(firstYear, 8, 1) : todayDate;
        renderCalendar();
      });
      toolbar.append(navigation, modeControls, todayButton);
      calendarView.append(toolbar);
      previous.addEventListener('click', () => {
        calendarDate = calendarMode === 'month'
          ? new Date(calendarDate.getFullYear(), calendarDate.getMonth() - 1, 1)
          : new Date(calendarDate.getFullYear(), calendarDate.getMonth(), calendarDate.getDate() - 7);
        renderCalendar();
      });
      next.addEventListener('click', () => {
        calendarDate = calendarMode === 'month'
          ? new Date(calendarDate.getFullYear(), calendarDate.getMonth() + 1, 1)
          : new Date(calendarDate.getFullYear(), calendarDate.getMonth(), calendarDate.getDate() + 7);
        renderCalendar();
      });
      const grid = element('div', `timeline-calendar-grid${calendarMode === 'week' ? ' is-week-view' : ''}`);
      grid.setAttribute('role', 'grid');
      const weekdays = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
      weekdays.forEach((weekday) => {
        const heading = element('div', 'timeline-calendar-weekday', weekday);
        heading.setAttribute('role', 'columnheader');
        grid.append(heading);
      });
      let firstDay;
      let dayCount;
      if (calendarMode === 'month') {
        const monthStart = new Date(calendarDate.getFullYear(), calendarDate.getMonth(), 1);
        const mondayOffset = (monthStart.getDay() + 6) % 7;
        firstDay = new Date(monthStart.getFullYear(), monthStart.getMonth(), 1 - mondayOffset);
        dayCount = 42;
        currentLabel.textContent = calendarDate.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
      } else {
        const mondayOffset = (calendarDate.getDay() + 6) % 7;
        firstDay = new Date(calendarDate.getFullYear(), calendarDate.getMonth(), calendarDate.getDate() - mondayOffset);
        dayCount = 7;
        const sunday = new Date(firstDay.getFullYear(), firstDay.getMonth(), firstDay.getDate() + 6);
        currentLabel.textContent = `${firstDay.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} – ${sunday.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`;
      }
      const todayDate = dateOnly(new Date());
      const dayCells = [];
      for (let index = 0; index < dayCount; index += 1) {
        const day = new Date(firstDay.getFullYear(), firstDay.getMonth(), firstDay.getDate() + index);
        const cell = element('div', 'timeline-calendar-day');
        cell.setAttribute('role', 'gridcell');
        cell.setAttribute('aria-label', day.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
        if (calendarMode === 'month' && day.getMonth() !== calendarDate.getMonth()) cell.classList.add('is-outside-month');
        if (day.getTime() === todayDate.getTime()) cell.classList.add('is-today');
        if (day < schoolYearStart || day > schoolYearEnd) cell.classList.add('is-outside-year');
        const dayHeader = element('div', 'timeline-calendar-day-header');
        const weekdayLabel = weekdays[(day.getDay() + 6) % 7];
        dayHeader.append(element('span', 'timeline-calendar-day-name', weekdayLabel), element('span', 'timeline-calendar-day-number', String(day.getDate())));
        cell.append(dayHeader);
        dayCells.push({ day, cell });
        grid.append(cell);
      }
      dayCells.forEach(({ day, cell }, index) => {
        const activeEvents = datedEvents.filter((event) => {
          const start = eventCalendarDate(event.start);
          const end = eventEndDate(event);
          return day >= start && day <= end;
        });
        activeEvents.forEach((event) => {
          const category = categoryForEvent(event);
          const start = eventCalendarDate(event.start);
          const end = eventEndDate(event);
          const color = categories.find((item) => item.id === category)?.color || course.couleur || '#7fbc48';
          const startsThisSegment = day.getTime() === start.getTime()
            || (calendarMode === 'month' && index % 7 === 0 && day > start);
          const continuesAfter = day < end;
          if (!startsThisSegment) {
            const continuation = element('button', `timeline-calendar-continuation${continuesAfter ? ' is-middle' : ' is-end'}`);
            continuation.type = 'button';
            continuation.style.setProperty('--timeline-event-color', color);
            continuation.setAttribute('aria-label', `${continuesAfter ? 'Suite' : 'Fin'} : ${event.titre || event.type || 'Événement'}`);
            continuation.title = `${continuesAfter ? 'Suite' : 'Fin'} : ${event.titre || event.type || 'Événement'}`;
            continuation.addEventListener('click', () => showDetails(event));
            cell.append(continuation);
            return;
          }
          const eventButton = createEventButton(event, `timeline-event-button timeline-calendar-event${continuesAfter ? ' is-start' : ''}`);
          eventButton.style.setProperty('--timeline-event-color', color);
          cell.append(eventButton);
        });
      });
      calendarView.append(grid);
    };

    try {
      const root = am5.Root.new(host);
      root.locale = am5locales_fr_FR;
      root.setThemes([am5themes_Animated.new(root)]);
      const chart = root.container.children.push(am5timeline.SerpentineChart.new(root, {
        levelCount: 3,
        orientation: 'horizontal',
        startLocation: 0.08,
        endLocation: 0.98,
        yAxisRadius: am5.percent(22),
        wheelY: 'none',
        paddingLeft: 115,
        paddingRight: 24,
        paddingTop: 24,
        paddingBottom: 20
      }));
      const categoryNames = {
        vacances: 'Vacances',
        stages: 'Stages',
        cours: 'Cours',
        evaluations: 'Évaluations',
        examens: 'Examens'
      };
      const lanes = categories.map((category) => ({
        category: categoryNames[category.id],
        categoryId: category.id
      }));
      lanes.splice(Math.ceil(lanes.length / 2), 0, { category: '' });
      host.style.height = `${Math.max(700, lanes.length * 86 + 180)}px`;
      const rendererY = am5timeline.AxisRendererCurveY.new(root, {
        minGridDistance: 22,
        axisLength: 34,
        axisLocation: 0.5
      });
      rendererY.labels.template.setAll({
        centerY: am5.p50,
        centerX: am5.p100,
        fontSize: 12,
        fontWeight: '600',
        fill: am5.color(0x283443),
        paddingRight: 12
      });
      rendererY.grid.template.set('forceHidden', true);
      const rendererX = am5timeline.AxisRendererCurveX.new(root, {
        yRenderer: rendererY,
        strokeDasharray: [2, 3],
        strokeOpacity: 0.45,
        stroke: am5.color(0x617181)
      });
      rendererX.labels.template.setAll({ centerY: am5.p50, fontSize: 11, minPosition: 0.02 });
      rendererX.labels.template.setup = (target) => {
        target.set('layer', 30);
        target.set('background', am5.Rectangle.new(root, {
          fill: am5.color(0xffffff),
          fillOpacity: 0.96
        }));
      };
      const yAxis = chart.yAxes.push(am5xy.CategoryAxis.new(root, {
        maxDeviation: 0,
        categoryField: 'category',
        renderer: rendererY
      }));
      yAxis.data.setAll(lanes);
      const xAxis = chart.xAxes.push(am5xy.DateAxis.new(root, {
        min: schoolYearStart.getTime(),
        max: schoolYearEnd.getTime(),
        strictMinMax: true,
        maxDeviation: 0,
        baseInterval: { timeUnit: 'day', count: 1 },
        dateFormats: { day: 'd MMM', month: 'MMM yyyy', year: 'yyyy' },
        periodChangeDateFormats: { day: 'd MMM', month: 'MMM yyyy', year: 'yyyy' },
        renderer: rendererX,
        tooltip: am5.Tooltip.new(root, {})
      }));
      chart.set('scrollbarX', am5.Scrollbar.new(root, { orientation: 'horizontal' }));
      const data = datedEvents.map((event) => {
        const category = categories.find((item) => item.id === categoryForEvent(event));
        const start = parseEventDate(event.start);
        const eventEnd = event.type !== 'evaluation' && event.end ? parseEventDate(event.end) : start;
        const end = eventEnd === start ? start + 1000 * 60 * 60 * 24 : eventEnd;
        return {
          ...event,
          category: categoryNames[category?.id] || 'Cours',
          start,
          end,
          eventColor: category?.color || course.couleur || '#7fbc48',
          displayTitle: event.titre || event.type || 'Événement',
          displayDates: eventEnd === start
            ? new Date(start).toLocaleDateString('fr-FR')
            : `${new Date(start).toLocaleDateString('fr-FR')} – ${new Date(eventEnd).toLocaleDateString('fr-FR')}`
        };
      });
      const series = chart.series.push(am5timeline.CurveColumnSeries.new(root, {
        xAxis,
        yAxis,
        baseAxis: yAxis,
        valueXField: 'end',
        openValueXField: 'start',
        categoryYField: 'category',
        layer: 30
      }));
      series.columns.template.setAll({
        height: am5.percent(68),
        minWidth: 20,
        strokeOpacity: 0,
        templateField: 'settings',
        tooltipText: '{displayTitle}\n{displayDates}',
        interactive: true,
        focusable: true,
        ariaLabel: '{displayTitle}, {displayDates}'
      });
      series.data.setAll(data.map((event) => ({
        ...event,
        settings: { fill: am5.color(parseInt(event.eventColor.replace('#', ''), 16)) }
      })));
      series.columns.template.events.on('click', (event) => {
        const selectedEvent = event.target.dataItem?.dataContext;
        if (!selectedEvent) return;
        const sourceEvent = datedEvents.find((item) => `${item.source}-${item.id}` === `${selectedEvent.source}-${selectedEvent.id}`);
        if (sourceEvent) showDetails(sourceEvent);
      });
      const addEndpoint = (locationX) => series.bullets.push((bulletRoot, bulletSeries, dataItem) => am5.Bullet.new(bulletRoot, {
        locationX,
        sprite: am5.Circle.new(bulletRoot, {
          radius: 5,
          templateField: 'settings',
          tooltipText: '{displayTitle}\n{displayDates}',
          layer: 30
        })
      }));
      addEndpoint(0);
      addEndpoint(1);
      series.appear(600);
      chart.appear(600, 100);

      const zoomToWindow = (factor, centerPosition = null) => {
        const start = xAxis.get('start') ?? 0;
        const end = xAxis.get('end') ?? 1;
        const center = centerPosition === null ? (start + end) / 2 : centerPosition;
        const range = Math.max(0.02, Math.min(1, (end - start) * factor));
        const nextStart = Math.max(0, Math.min(1 - range, center - range / 2));
        xAxis.zoom(nextStart, nextStart + range);
      };
      zoomIn.addEventListener('click', () => zoomToWindow(0.7));
      zoomOut.addEventListener('click', () => zoomToWindow(1.4));
      today.addEventListener('click', () => {
        const now = new Date();
        if (now < schoolYearStart || now > schoolYearEnd) {
          xAxis.zoom(0, 1);
          return;
        }
        const todayPosition = (now.getTime() - schoolYearStart.getTime()) / yearDuration;
        zoomToWindow(0.28, todayPosition);
      });
    } catch {
      host.replaceChildren();
      message.append(status);
      status.textContent = 'La frise chronologique n’a pas pu être affichée.';
    }
  };

  const renderNetwork = async (course, courseId) => {
    const color = setTheme(course);
    pageTitle.textContent = course.titre;
    document.title = `${course.titre} - Mes ressources pédagogiques`;
    await mountLottie(document.getElementById('brand-animation'), course.lottie, color);
    const viewControls = element('div', 'course-view-controls');
    viewControls.setAttribute('role', 'group');
    viewControls.setAttribute('aria-label', 'Mode de représentation du cours');
    const networkButton = element('button', 'secondary-button', 'Réseau');
    networkButton.type = 'button';
    networkButton.setAttribute('aria-pressed', 'true');
    const cardsButton = element('button', 'secondary-button', 'Cartes par chapitre');
    cardsButton.type = 'button';
    cardsButton.setAttribute('aria-pressed', 'false');
    viewControls.append(networkButton, cardsButton);
    const networkView = element('div', 'course-view');
    const networkSection = element('section', 'network-shell course-network-shell');
    networkSection.setAttribute('aria-label', `Réseau du cours ${course.titre}`);
    const networkHost = element('div', 'course-network');
    networkHost.setAttribute('role', 'img');
    networkHost.setAttribute('aria-label', `Nœud central représentant le cours ${course.titre}.`);
    const overlay = element('div', 'network-lotties');
    overlay.setAttribute('aria-hidden', 'true');
    networkSection.append(networkHost, overlay);
    const legend = element('div', 'network-legend');
    const supportLegend = element('div', 'network-legend-item');
    const supportMarker = element('span', 'network-legend-marker');
    supportMarker.style.setProperty('--node-color', color);
    supportLegend.append(supportMarker, element('span', '', 'Support de cours'));
    const evaluationLegend = element('div', 'network-legend-item');
    const evaluationMarker = element('span', 'network-legend-marker evaluation-legend-marker');
    evaluationMarker.style.setProperty('--node-color', color);
    evaluationLegend.append(evaluationMarker, element('span', '', 'Evaluations'));
    legend.append(supportLegend, evaluationLegend);
    networkView.append(networkSection);
    const cardsView = element('div', 'course-cards-view');
    cardsView.hidden = true;
    const activeChapters = (course.chapitres || []).filter(isActive);
    if (!activeChapters.length) cardsView.append(element('p', 'empty-state', 'Aucun chapitre actif pour ce cours.'));
    activeChapters.forEach((chapter) => {
      const chapterSection = element('section', 'course-chapter-section');
      chapterSection.append(element('h2', 'section-title', [chapter.id, chapter.titre].filter(Boolean).join(' - ')));
      if (chapter.type === 'tutoriel' && chapter.page) {
        const tutorialCard = element('a', 'course-activity-card', chapter.titre || chapter.id);
        tutorialCard.href = courseDataUrl(courseId, chapter.page);
        tutorialCard.style.setProperty('--chapter-color', chapter.couleur || color);
        chapterSection.append(tutorialCard);
      } else {
        const activityGrid = element('div', 'course-activity-grid');
        const activities = (chapter.activité || chapter.activites || []).filter(isActive);
        activities.forEach((activity, index) => {
          const activityCard = element('a', 'course-activity-card', activity.titre || `Activité ${index + 1}`);
          activityCard.href = activity.page
            ? courseDataUrl(courseId, activity.page)
            : courseUrl(courseId, chapter.id, activity.id || `activite-${index + 1}`);
          activityCard.style.setProperty('--chapter-color', chapter.couleur || color);
          if (activity.lottie) {
            const icon = element('span', 'course-activity-icon');
            activityCard.prepend(icon);
            mountLottie(icon, activity.lottie, chapter.couleur || color);
          }
          activityGrid.append(activityCard);
        });
        const evaluations = [
          ...(chapter.evaluationsSecondaires || []).filter(isActive),
          ...(chapter.evaluationFinale && isActive(chapter.evaluationFinale) ? [chapter.evaluationFinale] : [])
        ];
        evaluations.forEach((evaluation) => {
          const evaluationCard = element('a', 'course-activity-card evaluation-card', evaluation.type || 'Évaluation');
          const evaluationPage = evaluation.page || evaluation.component;
          if (evaluationPage) evaluationCard.href = courseDataUrl(courseId, evaluationPage);
          else {
            evaluationCard.removeAttribute('href');
            evaluationCard.setAttribute('aria-disabled', 'true');
          }
          evaluationCard.style.setProperty('--chapter-color', chapter.couleur || color);
          if (evaluation.lottie) {
            const icon = element('span', 'course-activity-icon');
            evaluationCard.prepend(icon);
            mountLottie(icon, evaluation.lottie, chapter.couleur || color);
          }
          activityGrid.append(evaluationCard);
        });
        if (!activities.length && !evaluations.length) activityGrid.append(element('p', 'empty-state', 'Aucune activité disponible.'));
        chapterSection.append(activityGrid);
      }
      cardsView.append(chapterSection);
    });
    const setView = (view) => {
      const showNetwork = view === 'network';
      networkView.hidden = !showNetwork;
      cardsView.hidden = showNetwork;
      networkButton.setAttribute('aria-pressed', String(showNetwork));
      cardsButton.setAttribute('aria-pressed', String(!showNetwork));
    };
    networkButton.addEventListener('click', () => setView('network'));
    cardsButton.addEventListener('click', () => setView('cards'));
    const timelineSection = element('section', 'timeline-section');
    timelineSection.setAttribute('aria-label', 'Calendrier du cours');
    timelineSection.setAttribute('role', 'separator');
    const timelineMessage = element('div', 'timeline-message');
    const timelineHost = element('div', 'course-timeline');
    timelineHost.setAttribute('aria-label', `Calendrier du cours ${course.titre}`);
    timelineSection.append(timelineMessage, timelineHost);
    content.append(viewControls, legend, networkView, cardsView, timelineSection);

    const visNetwork = window.vis?.Network || window.Network || globalThis.Network;
    const visDataSet = window.vis?.DataSet || window.DataSet || globalThis.DataSet;
    renderTimeline(course, timelineHost, timelineMessage);
    if (!visNetwork || !visDataSet) {
      networkHost.hidden = true;
      content.append(element('p', 'empty-state', 'Le réseau interactif n’a pas pu être chargé.'));
      return;
    }

    const rootId = 'course-root';
    const allChapters = (course.chapitres || []).filter(isActive);
    const chapters = allChapters.filter((chapter) => chapter.type !== 'tutoriel');
    const tutorialNodes = allChapters.filter((chapter) => chapter.type === 'tutoriel' && chapter.page);
    const chapterColor = (chapter) => chapter.couleur || color;
    const chapterNodeId = (chapter) => `chapter-${chapter.id}`;
    const tutorialNodeId = (chapter) => `tutorial-${chapter.id}`;
    const activityNodeId = (chapter, index) => `activity-${chapter.id}-${index}`;
    const evaluationNodeId = (chapter, kind, index) => `evaluation-${chapter.id}-${kind}-${index}`;
    const evaluationItems = chapters.flatMap((chapter) => [
      ...(chapter.evaluationsSecondaires || []).filter(isActive).map((evaluation, index) => ({ chapter, evaluation, kind: 'secondary', index })),
      ...(chapter.evaluationFinale && isActive(chapter.evaluationFinale) ? [{ chapter, evaluation: chapter.evaluationFinale, kind: 'final', index: 0 }] : [])
    ]);
    const transparentNode = (id, title, level) => ({
      id,
      label: '',
      title,
      shape: 'circle',
      size: level === 0 ? 145 : level === 1 ? 95 : 62,
      color: { background: 'rgba(255,255,255,0)', border: 'rgba(255,255,255,0)' },
      borderWidth: 0,
      fixed: false,
      physics: true
    });
    const activityNodes = chapters.flatMap((chapter) =>
      (chapter.activité || chapter.activites || []).filter(isActive).map((activity, index) => ({ chapter, activity, index }))
    );
    const nodes = new visDataSet([
      transparentNode(rootId, course.titre, 0),
      ...chapters.map((chapter) => transparentNode(chapterNodeId(chapter), chapter.id, 1)),
      ...activityNodes.map(({ chapter, activity, index }) => transparentNode(
        activityNodeId(chapter, index),
        activity.titre || `Activité ${index + 1}`,
        2
      )),
      ...tutorialNodes.map((chapter) => ({
        ...transparentNode(tutorialNodeId(chapter), chapter.titre || chapter.id, 2),
        size: 74,
        borderWidth: 2,
        color: { background: '#ffffff', border: chapterColor(chapter) }
      })),
      ...evaluationItems.map(({ chapter, evaluation, kind, index }) => ({
        ...transparentNode(
          evaluationNodeId(chapter, kind, index),
          evaluation.type || (kind === 'final' ? 'Évaluation finale' : 'Évaluation secondaire'),
          2
        ),
        size: 68,
        borderWidth: 2,
        color: { background: '#ffffff', border: chapterColor(chapter) },
        shapeProperties: { borderDashes: [6, 5] },
          url: evaluation.page || evaluation.component
            ? courseDataUrl(courseId, evaluation.page || evaluation.component)
            : undefined
      }))
    ]);
    const edges = new visDataSet([
      ...chapters.map((chapter) => ({
        from: rootId,
        to: chapterNodeId(chapter),
        color: { color: `${chapterColor(chapter)}99`, highlight: chapterColor(chapter) },
        width: 10
      })),
      ...activityNodes.map(({ chapter, index }) => ({
        from: chapterNodeId(chapter),
        to: activityNodeId(chapter, index),
        color: { color: `${chapterColor(chapter)}77`, highlight: chapterColor(chapter) },
        width: 7,
        length: 300
      })),
      ...tutorialNodes.map((chapter) => ({
        from: rootId,
        to: tutorialNodeId(chapter),
        color: { color: `${chapterColor(chapter)}99`, highlight: chapterColor(chapter) },
        width: 7,
        length: 360,
        dashes: [4, 4]
      })),
      ...evaluationItems.map(({ chapter, kind, index }) => ({
        from: chapterNodeId(chapter),
        to: evaluationNodeId(chapter, kind, index),
        color: { color: `${chapterColor(chapter)}99`, highlight: chapterColor(chapter) },
        width: 7,
        length: 300,
        dashes: [8, 10]
      }))
    ]);
    const initialZoomScale = 0.4;
    const instance = new visNetwork(networkHost, { nodes, edges }, {
      autoResize: true,
      interaction: { dragNodes: true, dragView: true, zoomView: true, selectable: true },
      nodes: { chosen: false, font: { size: 16, face: 'Arial', color: '#263445' } },
      edges: {
        smooth: { type: 'continuous' },
        length: 620,
        physics: true
      },
      physics: {
        enabled: true,
        barnesHut: { gravitationalConstant: -18000, centralGravity: 0.05, springLength: 620, springConstant: 0.008, damping: 0.45, avoidOverlap: 1 },
        stabilization: { enabled: true, iterations: 1000, updateInterval: 25, fit: false }
      }
    });

    const rootIcon = element('span', 'network-node-lottie course-root-lottie');
    rootIcon.style.setProperty('--node-color', color);
    overlay.append(rootIcon);
    const chapterIcons = chapters.map((chapter) => {
      const nodeColor = chapterColor(chapter);
      const wrapper = element('span', 'chapter-node-overlay');
      wrapper.setAttribute('data-node-id', chapterNodeId(chapter));
      const icon = element('span', 'network-node-lottie chapter-node-lottie');
      icon.style.setProperty('--node-color', nodeColor);
      const label = element('span', 'chapter-node-label', chapter.id);
      wrapper.append(icon, label);
      overlay.append(wrapper);
      mountLottie(icon, chapter.lottie, nodeColor);
      return { chapter, wrapper };
    });
    const tutorialIcons = tutorialNodes.map((chapter) => {
      const nodeColor = chapterColor(chapter);
      const wrapper = element('span', 'chapter-node-overlay');
      wrapper.setAttribute('data-node-id', tutorialNodeId(chapter));
      const icon = element('span', 'network-node-lottie chapter-node-lottie');
      icon.style.setProperty('--node-color', nodeColor);
      const label = element('span', 'chapter-node-label', chapter.titre || chapter.id);
      wrapper.append(icon, label);
      overlay.append(wrapper);
      mountLottie(icon, chapter.lottie, nodeColor);
      return { chapter, wrapper };
    });
    const activityIcons = activityNodes.map(({ chapter, activity, index }) => {
      const nodeColor = chapterColor(chapter);
      const icon = element('span', 'network-node-lottie activity-node-lottie');
      icon.style.setProperty('--node-color', nodeColor);
      icon.setAttribute('data-node-id', activityNodeId(chapter, index));
      icon.setAttribute('aria-label', activity.titre || `Activité ${index + 1}`);
      overlay.append(icon);
      mountLottie(icon, activity.lottie, nodeColor);
      return { chapter, activity, index, icon };
    });
    const evaluationIcons = evaluationItems.map(({ chapter, evaluation, kind, index }) => {
      const nodeColor = chapterColor(chapter);
      const wrapper = element('span', 'evaluation-node-overlay');
      wrapper.style.setProperty('--node-color', nodeColor);
      wrapper.setAttribute('data-node-id', evaluationNodeId(chapter, kind, index));
      wrapper.setAttribute('role', 'img');
      const evaluationType = evaluation.type || (kind === 'final' ? 'Évaluation finale' : 'Évaluation secondaire');
      wrapper.setAttribute('aria-label', evaluationType);
      wrapper.title = evaluationType;
      const icon = element('span', 'network-node-lottie evaluation-node-lottie');
      icon.style.setProperty('--node-color', nodeColor);
      const label = element('span', 'evaluation-node-label', evaluationType);
      wrapper.append(icon, label);
      overlay.append(wrapper);
      mountLottie(icon, evaluation.lottie, nodeColor);
      return { chapter, evaluation, kind, index, wrapper };
    });
    await mountLottie(rootIcon, course.lottie, color);
    const updateOverlay = () => {
      const positions = instance.getPositions([
        rootId,
        ...chapters.map(chapterNodeId),
        ...tutorialNodes.map(tutorialNodeId),
        ...activityNodes.map(({ chapter, index }) => activityNodeId(chapter, index)),
        ...evaluationItems.map(({ chapter, kind, index }) => evaluationNodeId(chapter, kind, index))
      ]);
      const rootPosition = positions[rootId];
      if (rootPosition) {
        const point = instance.canvasToDOM(rootPosition);
        rootIcon.style.left = `${point.x}px`;
        rootIcon.style.top = `${point.y}px`;
      }
      chapterIcons.forEach(({ chapter, wrapper }) => {
        const position = positions[chapterNodeId(chapter)];
        if (!position) return;
        const point = instance.canvasToDOM(position);
        wrapper.style.left = `${point.x}px`;
        wrapper.style.top = `${point.y}px`;
      });
      tutorialIcons.forEach(({ chapter, wrapper }) => {
        const position = positions[tutorialNodeId(chapter)];
        if (!position) return;
        const point = instance.canvasToDOM(position);
        wrapper.style.left = `${point.x}px`;
        wrapper.style.top = `${point.y}px`;
      });
      activityIcons.forEach(({ chapter, index, icon }) => {
        const position = positions[activityNodeId(chapter, index)];
        if (!position) return;
        const point = instance.canvasToDOM(position);
        icon.style.left = `${point.x}px`;
        icon.style.top = `${point.y}px`;
      });
      evaluationIcons.forEach(({ chapter, kind, index, wrapper }) => {
        const position = positions[evaluationNodeId(chapter, kind, index)];
        if (!position) return;
        const point = instance.canvasToDOM(position);
        wrapper.style.left = `${point.x}px`;
        wrapper.style.top = `${point.y}px`;
      });
    };
    instance.on('afterDrawing', updateOverlay);
    instance.once('stabilized', () => {
      instance.moveTo({ scale: initialZoomScale, animation: false });
      updateOverlay();
    });
    const navigateToNode = (id) => {
      const chapter = chapters.find((item) => chapterNodeId(item) === id);
      if (chapter) {
        location.href = chapterPageUrl(courseId, chapter);
        return;
      }
      const tutorial = tutorialNodes.find((item) => tutorialNodeId(item) === id);
      if (tutorial) {
        location.href = courseDataUrl(courseId, tutorial.page);
        return;
      }
      const activity = activityNodes.find((item) => activityNodeId(item.chapter, item.index) === id);
      if (activity) {
        location.href = activity.activity.page
          ? courseDataUrl(courseId, activity.activity.page)
          : courseUrl(courseId, activity.chapter.id, activity.activity.id || `activite-${activity.index + 1}`);
        return;
      }
      const evaluation = evaluationItems.find((item) => evaluationNodeId(item.chapter, item.kind, item.index) === id);
      const evaluationPage = evaluation?.evaluation.page || evaluation?.evaluation.component;
      if (evaluationPage) location.href = courseDataUrl(courseId, evaluationPage);
    };
    instance.on('click', (event) => navigateToNode(event.nodes[0]));
    let pointerInteraction = null;
    overlay.addEventListener('pointerdown', (event) => {
      const node = event.target.closest('[data-node-id]');
      if (!node || event.button !== 0) return;
      pointerInteraction = {
        id: node.dataset.nodeId,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        moved: false
      };
      event.preventDefault();
    });
    window.addEventListener('pointermove', (event) => {
      if (!pointerInteraction || event.pointerId !== pointerInteraction.pointerId) return;
      const deltaX = event.clientX - pointerInteraction.startX;
      const deltaY = event.clientY - pointerInteraction.startY;
      if (!pointerInteraction.moved && Math.hypot(deltaX, deltaY) < 4) return;
      pointerInteraction.moved = true;
      const bounds = networkHost.getBoundingClientRect();
      const position = instance.DOMtoCanvas({ x: event.clientX - bounds.left, y: event.clientY - bounds.top });
      instance.moveNode(pointerInteraction.id, position.x, position.y);
    });
    window.addEventListener('pointerup', (event) => {
      if (!pointerInteraction || event.pointerId !== pointerInteraction.pointerId) return;
      const interaction = pointerInteraction;
      pointerInteraction = null;
      if (!interaction.moved) navigateToNode(interaction.id);
    });
    window.addEventListener('pointercancel', (event) => {
      if (pointerInteraction?.pointerId === event.pointerId) pointerInteraction = null;
    });
    requestAnimationFrame(updateOverlay);
  };

  const renderActivity = async (course, courseId, chapter, activity, index) => {
    const color = setTheme(course);
    pageTitle.textContent = activity.titre;
    document.title = `${activity.titre} - ${course.titre}`;
    await mountLottie(document.getElementById('brand-animation'), activity.lottie, color);
    const back = element('a', 'back-link', `← ${chapter.titre}`);
    back.href = courseUrl(courseId, chapter.id);
    content.append(back, element('p', 'eyebrow', `${course.titre} · ${chapter.titre}`));
    const navigation = element('nav', 'activity-navigation');
    navigation.setAttribute('aria-label', 'Navigation entre les activités');
    const siblings = (chapter.activité || chapter.activites || []).filter(isActive);
    const siblingIndex = siblings.indexOf(activity);
    if (siblingIndex > 0) {
      const previous = element('a', 'secondary-button', '← Activité précédente');
      previous.href = courseUrl(courseId, chapter.id, siblings[siblingIndex - 1].id || `activite-${siblingIndex}`);
      navigation.append(previous);
    } else navigation.append(element('span', 'secondary-button disabled', 'Première activité'));
    if (siblingIndex >= 0 && siblings[siblingIndex + 1]) {
      const next = element('a', 'primary-button', 'Activité suivante →');
      next.href = courseUrl(courseId, chapter.id, siblings[siblingIndex + 1].id || `activite-${siblingIndex + 2}`);
      navigation.append(next);
    } else navigation.append(element('span', 'secondary-button disabled', 'Dernière activité'));
    content.append(navigation);

    const objectives = (activity['objectifs pédagogiques'] || activity.objectifs || []).map(objectiveLabel).filter(Boolean);
    const objectiveSection = element('section', 'detail-section');
    objectiveSection.append(element('h2', 'section-title', 'Objectifs pédagogiques'));
    if (objectives.length) {
      const list = element('ul', 'objective-list');
      objectives.forEach((objective) => list.append(element('li', '', objectiveLabel(objective))));
      objectiveSection.append(list);
    } else objectiveSection.append(element('p', 'empty-state', 'Les objectifs pédagogiques sont à compléter.'));
    content.append(objectiveSection);

    const sections = [
      ['Problématique', activity.problematique || activity.problématique],
      ['Questionnements intermédiaires', activity.questionnements || activity['questionnements intermédiaires']],
      ['Contenu', activity.contenu]
    ];
    sections.forEach(([title, value]) => {
      if (!value) return;
      const section = element('section', 'detail-section');
      section.append(element('h2', 'section-title', title));
      section.append(element('p', 'chapter-description', Array.isArray(value) ? value.join('\n') : value));
      content.append(section);
    });
    if (!activity.contenu && !activity.problematique && !activity.problématique) {
      content.append(element('p', 'empty-state', 'La page titre est prête ; les ressources de cette activité restent à ajouter.'));
    }
  };

  const start = async () => {
    createQrCode();
    const courseId = params.get('cours');
    if (!courseId) {
      await renderCourseList();
      return;
    }
    const response = await fetch(new URL(`cours/${encodeURIComponent(courseId)}/cours.json`, ROOT));
    if (!response.ok) throw new Error('Ce cours est introuvable dans le catalogue.');
    const course = await response.json();
    const chapterId = params.get('chapitre');
    if (!chapterId) {
      await renderNetwork(course, courseId);
      return;
    }
    const chapter = (course.chapitres || []).find((item) => item.id === chapterId);
    if (!chapter) throw new Error('Ce chapitre est introuvable.');
    const activityId = params.get('activite');
    if (!activityId) {
      location.replace(chapterPageUrl(courseId, chapter));
      return;
    }
    const activities = chapter.activité || chapter.activites || [];
    const index = activities.findIndex((item, position) => (item.id || `activite-${position + 1}`) === activityId);
    if (index < 0) throw new Error('Cette activité est introuvable.');
    await renderActivity(course, courseId, chapter, activities[index], index);
  };

  start().catch((error) => {
    content.replaceChildren(element('p', 'error-message', error.message));
  });
})();
