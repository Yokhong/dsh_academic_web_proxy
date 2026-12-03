export function academicPageAction(op, args = {}) {
  const fail = () => { throw new Error('page-action-refused'); };
  const schemas = { open: ['url'], inspect: [], identity: [], href: [], metadata: ['hostname'], controls: [], click: ['selector', 'url'] };
  if (!Object.hasOwn(schemas, op) || !args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).some(key => !schemas[op].includes(key))) fail();
  if (schemas[op].some(key => typeof args[key] !== 'string' || args[key].length > (key === 'selector' ? 2048 : 4096))) fail();
  const publicUrl = (value, base) => {
    if (typeof value !== 'string' || !value || value.length > 4096 || /[\p{Cc}\p{Cf}\p{Cs}]/u.test(value)) return null;
    try {
      const parsed = new URL(value, base);
      const host = parsed.hostname.toLowerCase().replace(/\.$/u, '');
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.port || !host.includes('.') || /[:\[\]]/u.test(host) || /^[\d.]+$/u.test(host)) return null;
      if (/(?:^|\.)(?:localhost|local|internal|intranet|home|lan|corp|onion|invalid)$/u.test(host) || /(?:^|\.)(?:localtest\.me|lvh\.me|nip\.io|sslip\.io|localhost\.direct)$/u.test(host)) return null;
      return parsed;
    } catch { return null; }
  };
  const page = publicUrl(location.href);
  if (!page) fail();
  if (document.visibilityState !== 'visible') fail();
  if (op === 'identity') return { url: page.href };
  if (op === 'href') return page.href;
  const clean = (value, limit = 1000) => typeof value === 'string' ? value.normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, limit) : '';
  const visible = node => {
    if (!node) return false;
    for (let current = node; current; current = current.parentElement) {
      const style = getComputedStyle(current);
      if (current.hidden || current.getAttribute('aria-hidden') === 'true' || style.display === 'none' || ['hidden', 'collapse'].includes(style.visibility) || style.opacity === '0') return false;
    }
    const rect = node.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };
  const article = document.querySelector('article,#article,[class*="abstract"],[id="abstract"]');
  const headings = [...document.querySelectorAll('h1,h2,[role="heading"]')].slice(0, 100).filter(visible);
  const title = clean(document.title);
  const wall = /^(?:are you a robot|security verification|human verification|verify (?:that )?you are (?:a )?human|verify (?:that )?you are not a robot|checking (?:your )?browser|checking if (?:the )?site connection is secure|performing security verification|just a moment|please wait|please complete the security check|unusual traffic|access denied|access forbidden|forbidden|too many requests|403 forbidden|429 too many requests|人机验证|人機驗證|验证您是真人|驗證您是真人|确认您不是机器人|確認您不是機器人|您是机器人吗|您是機器人嗎|正在验证|正在驗證|机器人检测|機器人檢測|安全验证|安全驗證|请稍候|請稍候|请稍等|請稍等|访问被拒绝|訪問被拒絕|拒绝访问|拒絕存取|vérification de sécurité|vérifiez que vous êtes humain|sicherheitsüberprüfung|sind sie ein roboter|verificación de seguridad|eres un robot|verificação de segurança|você é um robô|セキュリティ確認|人間であることを確認|보안 확인|로봇이 아닙니다)[\s.!?。！？…]*(?:[-–—|]\s*(?:sciencedirect|elsevier|cloudflare))?$/iu;
  const instruction = /^(?:please (?:verify|confirm) (?:that )?you are (?:a )?human|please complete (?:the |this )?(?:security check|verification)|verify (?:that )?you are human (?:to|by)|complete (?:the |this )?security check (?:to|below)|请完成(?:以下)?(?:人机|安全)验证|請完成(?:以下)?(?:人機|安全)驗證|请验证您是真人|請驗證您是真人|请确认您不是机器人|請確認您不是機器人)/iu;
  const widgets = [...document.querySelectorAll('#challenge-running,#challenge-stage,.cf-challenge,#captcha,.g-recaptcha,.h-captcha,.cf-turnstile,iframe[src*="challenges.cloudflare.com"],iframe[src*="hcaptcha.com"][title*="challenge"],iframe[src*="recaptcha"][title*="challenge"]')].some(visible);
  const prominentWall = headings.some(node => (node.tagName === 'H1' || node.getAttribute('aria-level') === '1' || !article) && wall.test(clean(node.textContent)));
  const shortText = !article ? (document.body?.innerText ?? '').slice(0, 8001) : '';
  const textWall = shortText.length <= 8000 && shortText.split(/\n/u).slice(0, 12).some(line => wall.test(line.trim()) || instruction.test(line.trim()));
  const password = [...document.querySelectorAll('input[type="password"],input[autocomplete="one-time-code"]')].some(visible);
  const loginTitle = /(?:^|\b)(?:sign in|log in|login|authentication required|institutional access|single sign.on)(?:\b|$)|统一身份认证|統一身份認證|用户登录|用戶登入|身份验证|身份驗證/iu.test(`${title} ${headings.map(node => clean(node.textContent)).join(' ')}`);
  const loginControls = !article && [...document.querySelectorAll('form input:not([type="hidden"]),button,a,[role="button"]')].some(node => visible(node) && (node.tagName === 'INPUT' || /sign in|log in|login|continue|institution|登录|登入|继续|繼續/iu.test(node.textContent ?? '')));
  const kind = widgets || wall.test(title) || prominentWall || textWall ? 'challenge' : password || loginTitle && loginControls ? 'login' : 'ready';
  const inspection = { kind, url: page.href, readyState: document.readyState, title };
  if (op === 'inspect') return inspection;
  if (kind !== 'ready') return { ...(op === 'click' ? { clicked: false } : {}), challenge: { blocked: true, kind }, url: page.href };
  if (document.readyState !== 'complete') fail();
  if (op === 'open') {
    const destination = publicUrl(args.url);
    if (!destination) fail();
    if (destination.href === page.href) return { opened: true, url: page.href };
    if (destination.origin !== page.origin) return { url: page.href, manual: true, reason: 'reauthorization-required' };
    location.assign(destination.href);
    return { opened: true, url: destination.href };
  }
  if (op === 'metadata') {
    if (args.hostname && (args.hostname.length > 253 || !/^[a-z\d.-]+$/iu.test(args.hostname) || !publicUrl(`https://${args.hostname}/`))) fail();
    const keys = new Set(['citation_title', 'citation_author', 'citation_authors', 'citation_publication_date', 'citation_date', 'citation_journal_title', 'citation_conference_title', 'citation_doi', 'dc.title', 'dc.creator', 'dc.date', 'dc.identifier.doi', 'prism.doi']);
    const tags = new Map();
    for (const node of [...document.querySelectorAll('meta')].slice(0, 512)) {
      const key = clean(node.getAttribute('name') || node.getAttribute('property'), 100).toLowerCase().replace(/:/gu, '.');
      if (!keys.has(key)) continue;
      const content = clean(node.getAttribute('content'), 2000);
      if (!content) continue;
      if (!tags.has(key)) tags.set(key, []);
      if (tags.get(key).length < 32) tags.get(key).push(content);
    }
    const doiOf = value => {
      let text = clean(value, 512).replace(/^doi\s*:\s*/iu, '');
      if (/^https?:/iu.test(text)) {
        const parsed = publicUrl(text);
        if (!parsed || !['doi.org', 'dx.doi.org', 'www.doi.org'].includes(parsed.hostname)) return '';
        try { text = decodeURIComponent(parsed.pathname.slice(1)); } catch { return ''; }
      }
      return /^10\.\d{4,9}\/[^\s<>"\p{Cc}\p{Cf}\p{Cs}]+$/u.test(text) ? text : '';
    };
    const scholarly = [];
    let totalJson = 0;
    for (const script of [...document.querySelectorAll('script[type="application/ld+json"]')].slice(0, 32)) {
      const source = script.textContent;
      if (typeof source !== 'string' || source.length > 131072 || totalJson + source.length > 262144) continue;
      totalJson += source.length;
      let root;
      try { root = JSON.parse(source); } catch { continue; }
      const queue = [{ value: root, depth: 0 }];
      for (let index = 0; index < queue.length && index < 256; index++) {
        const { value, depth } = queue[index];
        if (!value || typeof value !== 'object' || depth > 6) continue;
        if (Array.isArray(value)) { for (const item of value.slice(0, 64)) if (queue.length < 256) queue.push({ value: item, depth: depth + 1 }); continue; }
        const types = Array.isArray(value['@type']) ? value['@type'] : [value['@type']];
        if (types.some(type => typeof type === 'string' && /^(?:https?:\/\/schema\.org\/)?ScholarlyArticle$/iu.test(type))) scholarly.push(value);
        for (const key of ['@graph', '@included', 'mainEntity']) if (value[key] && queue.length < 256) queue.push({ value: value[key], depth: depth + 1 });
      }
    }
    const matching = scholarly.filter(node => {
      const value = node.url || node.mainEntityOfPage?.['@id'] || node.mainEntityOfPage || node['@id'];
      const url = publicUrl(value);
      return url && url.href.split('#')[0] === page.href.split('#')[0];
    });
    const record = matching.length === 1 ? matching[0] : scholarly.length === 1 && !matching.length && ['url', 'mainEntityOfPage', '@id'].every(key => !Object.hasOwn(scholarly[0], key)) ? scholarly[0] : null;
    const first = names => names.flatMap(name => tags.get(name) || [])[0] || '';
    const titles = new Set(tags.get('citation_title') || []);
    const dois = new Set((tags.get('citation_doi') || []).map(doiOf).filter(Boolean));
    const recordTitle = clean(record?.headline || record?.name);
    const recordDoi = doiOf(record?.doi) || doiOf(typeof record?.identifier === 'string' ? record.identifier : record?.identifier?.value) || doiOf(record?.['@id']);
    const paperTitle = clean(first(['citation_title', 'dc.title']) || recordTitle);
    const doi = doiOf(first(['citation_doi', 'dc.identifier.doi', 'prism.doi'])) || recordDoi;
    const jsonAuthor = Array.isArray(record?.author) ? record.author[0] : record?.author;
    const author = clean(first(['citation_author', 'citation_authors', 'dc.creator']) || (typeof jsonAuthor === 'string' ? jsonAuthor : jsonAuthor?.name), 300).split(';')[0];
    const year = clean(first(['citation_publication_date', 'citation_date', 'dc.date']) || record?.datePublished, 100).match(/(?:^|\D)([12]\d{3})(?:\D|$)/u)?.[1] || '';
    const venue = clean(first(['citation_journal_title', 'citation_conference_title']) || record?.isPartOf?.name, 500);
    const hosts = [args.hostname.toLowerCase(), page.hostname];
    const platforms = [['Elsevier', 'sciencedirect.com'], ['Springer', 'springer.com'], ['Nature', 'nature.com'], ['Wiley', 'wiley.com'], ['ACM', 'acm.org'], ['IEEE', 'ieee.org'], ['ASCE', 'ascelibrary.org'], ['arXiv', 'arxiv.org']];
    const platform = platforms.find(([, domain]) => hosts.some(host => host === domain || host.endsWith(`.${domain}`)))?.[0] || '';
    const contradictory = titles.size > 1 || dois.size > 1 || matching.length > 1 || Boolean(titles.size && recordTitle && !titles.has(recordTitle)) || Boolean(doi && recordDoi && doi.toLowerCase() !== recordDoi.toLowerCase());
    const articleEvidence = !contradictory && (titles.size === 1 || Boolean(record)) && (Boolean(doi) || paperTitle.length >= 12);
    return { articleEvidence, title: paperTitle, author, year, venue, platform, doi, pageUrl: page.href };
  }
  const candidates = [];
  const nodes = new Map();
  const excludedLabel = /supplement|supporting|citation|reference|recommend|related article|export|whole\s+issue|entire\s+issue|full\s+issue|download\s+(?:the\s+)?issue|images?|figures?|cover|附件|补充|補充|引用|参考|參考|推荐|推薦|整期|整本|图像|圖像|图片|圖片|插图|插圖/iu;
  const excludedContext = /(?:^|[\s_-])(?:refs?|references?|bibliography|citations?|recommendations?|recommended|related|supplements?|supplementary|supporting|images?|figures?|fig|issue|cover)(?:[\s_-]|$)/iu;
  const links = [...document.querySelectorAll('a')];
  for (const node of links.slice(0, 2000)) {
    if (!visible(node) || node.getAttribute('aria-disabled') === 'true') continue;
    const rect = node.getBoundingClientRect();
    if (rect.right <= 0 || rect.bottom <= 0 || rect.left >= innerWidth || rect.top >= innerHeight) continue;
    let excluded = false;
    let articleContext = false;
    let actionContext = false;
    for (let cursor = node; cursor; cursor = cursor.parentElement) {
      const semantics = [cursor.id, cursor.getAttribute('class'), cursor.getAttribute('aria-label'), cursor.getAttribute('data-testid'), cursor.getAttribute('data-aa-name')].filter(Boolean).join(' ').replace(/([a-z])([A-Z])/gu, '$1-$2');
      if (cursor.tagName === 'FORM' || cursor.isContentEditable || excludedContext.test(semantics) || /article[-_ ](?:list|card)/iu.test(semantics)) excluded = true;
      if (cursor.tagName === 'ARTICLE' || /(?:^|[\s_-])article(?:[\s_-]|$)/iu.test(semantics)) articleContext = true;
      if (cursor.tagName === 'HEADER' || cursor.getAttribute('role') === 'toolbar' || /article[-_ ](?:tools|actions|header)|pdf[-_ ](?:download|link)|download[-_ ]pdf|downloadpdf|pdflink/iu.test(semantics)) actionContext = true;
    }
    if (excluded) continue;
    const label = clean([node.innerText, node.getAttribute('aria-label'), node.getAttribute('title')].filter(Boolean).join(' '), 240);
    const pdf = /\bpdf\b/iu.test(label);
    const fullText = /full[\s-]?text|全文|正文/iu.test(label);
    if ((!pdf && !fullText) || excludedLabel.test(label) || !articleContext || !(actionContext || /article|paper|full[\s-]?text|论文|論文|全文|正文/iu.test(label))) continue;
    const baseHref = document.querySelector('base[href]')?.getAttribute('href');
    const baseUrl = baseHref ? publicUrl(baseHref, page.href) : page;
    if (!baseUrl) continue;
    const destination = publicUrl(node.getAttribute('href'), baseUrl.href);
    const target = node.getAttribute('target') || document.querySelector('base[target]')?.getAttribute('target');
    if (!destination || target && target.toLowerCase() !== '_self' || destination.origin !== page.origin) continue;
    if (destination.href === page.href || /^(?:javascript|data|blob):/iu.test(node.getAttribute('href') || '')) continue;
    const documentPath = /(?:\.pdf(?:$|\/)|\/(?:pdf|epdf|pdfft|pdfdirect)(?:[/.]|$))/iu.test(destination.pathname) || /^application\/pdf(?:\s*;|$)/iu.test(node.getAttribute('type') || '');
    const articlePath = /\/(?:articles?|fulltext|full|content|doi)(?:\/|$)/iu.test(destination.pathname);
    if (pdf ? !documentPath : !articlePath) continue;
    const pointX = Math.max(0, Math.min(innerWidth - 1, rect.left + rect.width / 2));
    const pointY = Math.max(0, Math.min(innerHeight - 1, rect.top + rect.height / 2));
    const hit = document.elementFromPoint(pointX, pointY);
    if (hit !== node && !node.contains(hit)) continue;
    const path = [];
    for (let cursor = node; cursor && cursor.nodeType === 1; cursor = cursor.parentElement) {
      if (cursor.id) { path.unshift(`#${CSS.escape(cursor.id)}`); break; }
      let segment = cursor.tagName.toLowerCase();
      const siblings = cursor.parentElement ? [...cursor.parentElement.children].filter(sibling => sibling.tagName === cursor.tagName) : [cursor];
      if (siblings.length > 1) segment += `:nth-of-type(${siblings.indexOf(cursor) + 1})`;
      path.unshift(segment);
    }
    const selector = path.join(' > ');
    if (selector.length > 2048 || document.querySelectorAll(selector).length !== 1) continue;
    candidates.push({ label, selector, frame: null, score: pdf ? 9 : 6, primaryArticlePdf: pdf, primaryArticleDocument: true, automatic: false });
    nodes.set(selector, node);
  }
  const truncated = links.length > 2000 || candidates.length > 30;
  const preferred = candidates.filter(candidate => candidate.primaryArticlePdf);
  const eligible = preferred.length ? preferred : candidates;
  const automaticSelector = eligible.length === 1 && !truncated ? eligible[0].selector : null;
  if (automaticSelector) eligible[0].automatic = true;
  if (op === 'controls') return { url: page.href, candidates: candidates.slice(0, 30), framesPresent: document.querySelectorAll('iframe,frame').length > 0, truncated, ambiguous: eligible.length > 1, automaticSelector };
  if (args.url !== page.href || args.selector !== automaticSelector || !automaticSelector) return { clicked: false, url: page.href };
  const selected = nodes.get(automaticSelector);
  if (!selected || !visible(selected) || typeof selected.click !== 'function') return { clicked: false, url: page.href };
  selected.click();
  return { clicked: true, url: page.href };
}
