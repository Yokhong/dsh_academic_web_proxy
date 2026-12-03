window.__ModuleLoader__.load({ id: 'dsh-academic-web-proxy', factory(require) {
  const module = { exports: {} };
  const React = require('react');
  const h = React.createElement;
  const NAME = 'dsh-academic-web-proxy';
  const NS = 'settings.' + NAME;
  const ROUTE = 'api/' + NAME;
  const TARGETS = ['dsh', 'sidebar', 'electron', 'edge-existing', 'chrome-existing'];
  const FIELDS = ['enabled', 'useDefaultHostnames', 'customHostnames', 'loginUrlScheme', 'proxiedUrlScheme', 'language', 'renameEnabled', 'namingFields', 'downloadDirectory', 'autoDownloadEnabled', 'autoDownloadFolder', 'allowSkipBlockedPage', 'browserTarget'];
  const LANGUAGES = ['zh-CN', 'zh-TW', 'en-US'];
  const NAMING_FIELDS = ['title', 'author', 'year', 'venue', 'platform'];
  const DEFAULT_NAMING_FIELDS = ['title', 'year', 'platform'];
  const FIELD_LABELS = { title: 'paperTitle', author: 'paperAuthor', year: 'paperYear', venue: 'paperVenue', platform: 'paperPlatform' };
  const LANGUAGE_LABELS = { 'zh-CN': 'simplifiedChinese', 'zh-TW': 'traditionalChinese', 'en-US': 'americanEnglish' };
  const STATUS_KEYS = { 'first-party': 'modeNative', starting: 'modeStarting', restricted: 'modeRestricted', unconfigured: 'modeUnconfigured',
    disabled: 'modeDisabled', unavailable: 'modeUnavailable', 'desktop-bridge': 'modeDesktop', 'tools-only': 'modeToolsOnly' };
  const PENDING_KEYS = { login: 'pendingLogin', challenge: 'pendingChallenge' };
  const SAVE_DELAY = 600;
  const STATUS_DELAY = 5000;

  const zh = {
    nav: '学术网页代理', title: '学术网页代理',
    lead: '为指定学术网站使用你的机构代理。修改后会自动保存，请先填写机构提供的代理模板。',
    loading: '正在读取设置…', loadFailed: '无法读取设置', retry: '重试读取',
    saved: '已保存', waiting: '有修改，等待自动保存…', saving: '正在保存…', saveFailed: '保存失败，修改仍保留在本页。',
    retrySave: '重试保存', reload: '重新读取服务器设置（保留草稿）',
    conflict: '设置已被其他页面修改。已暂停自动保存，并保留你的草稿；请重新读取服务器设置后合并。',
    review: '服务器设置已读取，草稿仍保留。请对照下方服务器值；合并时保留本页修改，其他字段采用服务器值。',
    merge: '合并本页修改并保存', serverValues: '查看最新服务器设置',
    invalidResponse: '服务器返回的设置格式不正确。', requestFailed: '请求失败', timeout: '请求超时，请重试。',
    enabled: '启用学术网页代理', enabledHint: '总开关。关闭后停止代理；配置仍会保留。',
    templates: '代理模板', login: 'Login URL Scheme（登录 URL 模板）', proxied: 'Proxied URL Scheme（代理 URL 模板）',
    templateHint: '两个字段均可留空。仅填写你的机构提供的模板；下面是通用示例，不会自动填入。',
    loginExample: '示例：https://login.example.edu/login?qurl=%u',
    proxiedExample: '示例：%h.proxy.example.edu/%p',
    placeholders: '模板占位符', wholeUrl: '%u：编码整个原始 URL。',
    hostname: '%h：原始主机名；HTTPS 主机名中的点号会替换为连字符。',
    path: '%p：原始路径、查询参数和片段。',
    defaults: '默认域名', useDefaults: '启用默认域名组', defaultsHint: '默认域名由服务端提供。关闭这组后，自定义域名仍然生效。',
    listDefaults: '查看默认域名（{count}）', custom: '自定义域名',
    customHint: '只匹配完整域名，不自动包含子域名。例如 example.org 不匹配 www.example.org。可添加与默认组相同的域名，以便独立启用。',
    domainLabel: '添加自定义域名', domainPlaceholder: '例如 journals.example.org',
    domainHint: '仅输入域名；会去除首尾空白并转为小写。不要输入 URL、路径、端口或通配符。',
    add: '添加域名', remove: '移除 {hostname}', emptyDomains: '还没有自定义域名。',
    invalidHostname: '请输入有效的完整域名，不含协议、路径、端口、通配符或空格。', duplicateHostname: '这个自定义域名已存在。',
    draftHostname: '尚有待添加的域名；点击“添加域名”后才会保存。',
    runtime: '运行状态', mode: '兼容适配器模式', unknown: '未知', refreshStatus: '刷新状态',
    statusUnavailable: '当前服务端未提供实时状态接口，显示最近一次设置响应中的状态。',
    statusFailed: '实时状态暂时无法刷新；下方保留上次读取结果。',
    blocked: '需要人工操作', guestId: '浏览器 guest ID', pendingId: '待处理记录 ID',
    pendingHint: '请展示对应页面，在共享浏览器中完成登录或验证后继续。',
    present: '展示对应浏览器页面', presenting: '正在展示…', presented: '页面已展示，请在共享浏览器中完成操作。',
    presentFailed: '无法展示页面', presentUnconfirmed: '浏览器未确认页面已展示。请重试，或手动打开对应 guest ID 的页面。',
    urlHidden: '地址不可显示', on: '开启', off: '关闭', blank: '留空', none: '无',
    language: '界面语言', languageHint: '仅控制此插件的设置界面。选择后立即生效并自动保存，与 DSH 的界面语言独立。',
    simplifiedChinese: '简体中文', traditionalChinese: '繁体中文', americanEnglish: '美式英语',
    downloads: '论文下载与工作区保存', autoDownloadEnabled: '自动完成支持的下载与工作区收集',
    autoDownloadHint: '默认开启并记住选择。通过 academic_proxy_open 显式打开符合条件的论文页时，会尝试该页主 PDF 下载与工作区收集。autoDownload:false 可单次关闭；此开关关闭时，autoDownload:true 不会覆盖它。不会后台抓取论文，也不保证所有网站均支持自动保存。',
    autoDownloadFolder: '工作区目标文件夹（相对路径）',
    autoDownloadFolderHint: '默认 download_reference，位于当前任务工作区内。可填写 papers/2026；仅在受支持的下载请求中创建目的目录，修改设置不会创建文件夹。',
    invalidAutoDownloadFolder: '请填写安全的相对目录：不允许绝对路径、..、隐藏目录、设备名或特殊符号。修正后才会自动保存设置。',
    downloadHumanHint: '原生 PDF 查看器或保存对话框可能需要你操作。点击下载不等于已保存；以实际文件校验结果为准。不会更改浏览器全局下载设置。',
    downloadResumeHint: '首次遇到登录或验证时会尝试正式人工交接。请在同一原标签页完成操作；仅仍提示等待时再调用 academic_proxy_check({resume:true})，已确认解除时无需重复恢复。取消或跳过接管不算完成；恢复会重新检查状态，不重放点击或重复下载。',
    allowSkipBlockedPage: '允许人工放弃受阻论文（不推荐）',
    allowSkipBlockedPageHint: '默认关闭。开启仅允许你明确选择放弃整项论文，不是跳过验证页。不会自动跳过、解决或重试 CAPTCHA，也不会绕过登录、付费墙或访问限制。',
    naming: 'PDF 文件命名', renameEnabled: '启用 PDF 文件重命名',
    renameHint: '默认关闭。开启后会记住此选择；工作区收集时，已校验且明确匹配论文元数据的新 PDF 按所选字段命名。不会批量重命名已有文件。',
    downloadDirectory: '浏览器保存／暂存来源文件夹（绝对路径）',
    downloadDirectoryHint: '可选的外部来源目录，与工作区目标不同。留空时，工作区收集仅观察目标文件夹，不猜测系统下载目录；浏览器保存到外部文件夹时，请显式填写其实际路径。此旧版字段同时是旧重命名监测的来源，不修改浏览器全局设置。仅处理观察到下载过程且匹配论文元数据的新 PDF。',
    renamingNeedsDirectory: '请设置本地下载文件夹以启用监测。', renamingDirectoryUnavailable: '下载文件夹不可用，请检查路径和访问权限。',
    namingFields: '文件名字段', namingHint: '勾选的字段按下列固定顺序排列，使用下划线“_”连接，扩展名为 .pdf。',
    paperTitle: '论文标题', paperAuthor: '作者（第一作者）', paperYear: '发表年份', paperVenue: '期刊或会议', paperPlatform: '平台',
    namingPreview: '文件名预览（示例元数据）',
    namingMissing: '缺失的字段会跳过；没有选中字段或所有选中字段都没有值时，保留原文件名。',
    namingSafety: '文件名中的非法字符会被替换；重名文件由服务端自动编号。预览仅为示例。',
    exampleTitle: '学术网页代理研究', exampleAuthor: '张明', exampleVenue: '示例学术期刊', originalFilename: '保留原文件名',
    modeStarting: '正在检测浏览器', modeStartingHint: '正在检测内置浏览器的桥接能力。',
    modeRestricted: '自动跳转已暂停', modeRestrictedHint: '浏览器操作受到限制，自动跳转已暂停。',
    modeUnconfigured: '尚未配置代理模板', modeUnconfiguredHint: '两个代理模板均为空；填写机构提供的模板后，通过学术代理工具打开网页。',
    modeDisabled: '代理已关闭', modeDisabledHint: '学术网页代理已关闭，配置仍会保留。',
    modeUnavailable: '浏览器桥接不可用', modeUnavailableHint: '自动监测暂不可用，请检查内置浏览器状态。',
    modeDesktop: '桌面浏览器监测已启用', modeDesktopHint: '正在监测桌面内置浏览器的代理与登录状态。',
    modeToolsOnly: '仅通过当前任务工具操作', modeToolsOnlyHint: '无法证明后台页面属于当前任务，已停止后台扫描、自动跳转和强制展示。请使用 academic_proxy_open / academic_proxy_check 操作当前任务浏览器。',
    toolStatus: '浏览器工具注册', toolRegistered: '所需工具已注册', toolPartial: '部分工具缺失或受限', toolUnavailable: '未检测到兼容工具',
    toolScopeProfile: '这是配置级注册情况；当前任务仍可能有独立限制。', toolScopeTask: '已按当前任务范围检查工具注册情况。',
    toolUnverified: '工具注册不代表浏览器载体已连接；状态查询不会创建浏览器窗口。',
    pendingLogin: '请在对应原页面完成机构登录。', pendingChallenge: '请在对应原页面完成人机验证；自动操作已暂停。',
    renamingStatus: '下载命名状态', renamingReady: '文件夹监测已就绪；仅处理临时文件消失、稳定且元数据匹配的新 PDF。',
    renamingPaused: '命名监测暂已暂停；不会执行重命名。',
    renamingUnsupported: '当前浏览器不支持自动重命名，下载保留原文件名。', renamingDisabled: '自动重命名已关闭。',
    renamingPending: '待处理下载：{count}',
  };
  const zhTW = {
    nav: '學術網頁代理', title: '學術網頁代理',
    lead: '為指定學術網站使用你的機構代理。修改後會自動儲存，請先填寫機構提供的代理範本。',
    loading: '正在讀取設定…', loadFailed: '無法讀取設定', retry: '重試讀取',
    saved: '已儲存', waiting: '有修改，等待自動儲存…', saving: '正在儲存…', saveFailed: '儲存失敗，修改仍保留在本頁。',
    retrySave: '重試儲存', reload: '重新讀取伺服器設定（保留草稿）',
    conflict: '設定已被其他頁面修改。已暫停自動儲存，並保留你的草稿；請重新讀取伺服器設定後合併。',
    review: '伺服器設定已讀取，草稿仍保留。請對照下方伺服器值；合併時保留本頁修改，其他欄位採用伺服器值。',
    merge: '合併本頁修改並儲存', serverValues: '查看最新伺服器設定',
    invalidResponse: '伺服器傳回的設定格式不正確。', requestFailed: '請求失敗', timeout: '請求逾時，請重試。',
    enabled: '啟用學術網頁代理', enabledHint: '總開關。關閉後停止代理；設定仍會保留。',
    templates: '代理範本', login: 'Login URL Scheme（登入 URL 範本）', proxied: 'Proxied URL Scheme（代理 URL 範本）',
    templateHint: '兩個欄位均可留空。僅填寫你的機構提供的範本；下面是通用範例，不會自動填入。',
    loginExample: '範例：https://login.example.edu/login?qurl=%u',
    proxiedExample: '範例：%h.proxy.example.edu/%p',
    placeholders: '範本預留位置', wholeUrl: '%u：編碼整個原始 URL。',
    hostname: '%h：原始主機名稱；HTTPS 主機名稱中的點號會替換為連字號。',
    path: '%p：原始路徑、查詢參數和片段。',
    defaults: '預設網域', useDefaults: '啟用預設網域群組', defaultsHint: '預設網域由伺服器提供。關閉此群組後，自訂網域仍然生效。',
    listDefaults: '查看預設網域（{count}）', custom: '自訂網域',
    customHint: '只比對完整網域，不自動包含子網域。例如 example.org 不符合 www.example.org。可新增與預設群組相同的網域，以便獨立啟用。',
    domainLabel: '新增自訂網域', domainPlaceholder: '例如 journals.example.org',
    domainHint: '僅輸入網域；會移除前後空白並轉為小寫。不要輸入 URL、路徑、連接埠或萬用字元。',
    add: '新增網域', remove: '移除 {hostname}', emptyDomains: '尚未新增自訂網域。',
    invalidHostname: '請輸入有效的完整網域，不含通訊協定、路徑、連接埠、萬用字元或空白。', duplicateHostname: '此自訂網域已存在。',
    draftHostname: '尚有待新增的網域；點選「新增網域」後才會儲存。',
    runtime: '執行狀態', mode: '相容介面模式', unknown: '未知', refreshStatus: '重新整理狀態',
    statusUnavailable: '目前伺服器未提供即時狀態介面，顯示最近一次設定回應中的狀態。',
    statusFailed: '即時狀態暫時無法更新；下方保留上次讀取結果。',
    blocked: '需要人工操作', guestId: '瀏覽器 guest ID', pendingId: '待處理紀錄 ID',
    pendingHint: '請顯示對應頁面，在共用瀏覽器中完成登入或驗證後繼續。',
    present: '顯示對應瀏覽器頁面', presenting: '正在顯示…', presented: '頁面已顯示，請在共用瀏覽器中完成操作。',
    presentFailed: '無法顯示頁面', presentUnconfirmed: '瀏覽器未確認頁面已顯示。請重試，或手動開啟對應 guest ID 的頁面。',
    urlHidden: '位址無法顯示', on: '開啟', off: '關閉', blank: '留空', none: '無',
    language: '介面語言', languageHint: '僅控制此外掛的設定介面。選擇後立即生效並自動儲存，與 DSH 的介面語言獨立。',
    simplifiedChinese: '簡體中文', traditionalChinese: '繁體中文', americanEnglish: '美式英語',
    downloads: '論文下載與工作區儲存', autoDownloadEnabled: '自動完成支援的下載與工作區收集',
    autoDownloadHint: '預設開啟並記住選擇。透過 academic_proxy_open 明確開啟符合條件的論文頁時，會嘗試該頁主要 PDF 下載與工作區收集。autoDownload:false 可單次關閉；此開關關閉時，autoDownload:true 不會覆蓋它。不會背景擷取論文，也不保證所有網站均支援自動儲存。',
    autoDownloadFolder: '工作區目標資料夾（相對路徑）',
    autoDownloadFolderHint: '預設 download_reference，位於目前任務工作區內。可填寫 papers/2026；僅在支援的下載請求中建立目的資料夾，修改設定不會建立資料夾。',
    invalidAutoDownloadFolder: '請填寫安全的相對目錄：不允許絕對路徑、..、隱藏目錄、裝置名稱或特殊符號。修正後才會自動儲存設定。',
    downloadHumanHint: '原生 PDF 檢視器或儲存對話框可能需要你操作。點選下載不等於已儲存；以實際檔案驗證結果為準。不會變更瀏覽器全域下載設定。',
    downloadResumeHint: '首次遇到登入或驗證時會嘗試正式人工交接。請在同一原分頁完成操作；僅仍提示等待時再呼叫 academic_proxy_check({resume:true})，已確認解除時無需重複恢復。取消或略過接管不算完成；恢復會重新檢查狀態，不重播點選或重複下載。',
    allowSkipBlockedPage: '允許人工放棄受阻論文（不建議）',
    allowSkipBlockedPageHint: '預設關閉。開啟僅允許你明確選擇放棄整項論文，不是略過驗證頁。不會自動略過、解決或重試 CAPTCHA，也不會繞過登入、付費牆或存取限制。',
    naming: 'PDF 檔案命名', renameEnabled: '啟用 PDF 檔案重新命名',
    renameHint: '預設關閉。開啟後會記住此選擇；工作區收集時，已驗證且明確符合論文中繼資料的新 PDF 依所選欄位命名。不會批次重新命名既有檔案。',
    downloadDirectory: '瀏覽器儲存／暫存來源資料夾（絕對路徑）',
    downloadDirectoryHint: '選用的外部來源目錄，與工作區目標不同。留空時，工作區收集僅觀察目標資料夾，不猜測系統下載目錄；瀏覽器儲存到外部資料夾時，請明確填寫其實際路徑。此舊版欄位同時是舊重新命名監測的來源，不變更瀏覽器全域設定。僅處理觀察到下載過程且符合論文中繼資料的新 PDF。',
    renamingNeedsDirectory: '請設定本機下載資料夾以啟用監測。', renamingDirectoryUnavailable: '下載資料夾無法使用，請檢查路徑與存取權限。',
    namingFields: '檔名欄位', namingHint: '勾選的欄位依下列固定順序排列，使用底線「_」連接，副檔名為 .pdf。',
    paperTitle: '論文標題', paperAuthor: '作者（第一作者）', paperYear: '發表年份', paperVenue: '期刊或會議', paperPlatform: '平台',
    namingPreview: '檔名預覽（範例中繼資料）',
    namingMissing: '缺少的欄位會略過；沒有勾選欄位或所有勾選欄位都沒有值時，保留原檔名。',
    namingSafety: '檔名中的非法字元會被替換；同名檔案由伺服器自動編號。預覽僅為範例。',
    exampleTitle: '學術網頁代理研究', exampleAuthor: '張明', exampleVenue: '範例學術期刊', originalFilename: '保留原檔名',
    modeStarting: '正在偵測瀏覽器', modeStartingHint: '正在偵測內建瀏覽器的橋接能力。',
    modeRestricted: '自動跳轉已暫停', modeRestrictedHint: '瀏覽器操作受到限制，自動跳轉已暫停。',
    modeUnconfigured: '尚未設定代理範本', modeUnconfiguredHint: '兩個代理範本均為空白；填寫機構提供的範本後，透過學術代理工具開啟網頁。',
    modeDisabled: '代理已關閉', modeDisabledHint: '學術網頁代理已關閉，設定仍會保留。',
    modeUnavailable: '瀏覽器橋接無法使用', modeUnavailableHint: '自動監測暫時無法使用，請檢查內建瀏覽器狀態。',
    modeDesktop: '桌面瀏覽器監測已啟用', modeDesktopHint: '正在監測桌面內建瀏覽器的代理與登入狀態。',
    modeToolsOnly: '僅透過目前任務工具操作', modeToolsOnlyHint: '無法證明背景頁面屬於目前任務，已停止背景掃描、自動跳轉及強制顯示。請使用 academic_proxy_open / academic_proxy_check 操作目前任務瀏覽器。',
    toolStatus: '瀏覽器工具註冊', toolRegistered: '所需工具已註冊', toolPartial: '部分工具缺少或受限', toolUnavailable: '未偵測到相容工具',
    toolScopeProfile: '這是設定層級的註冊情況；目前任務仍可能有獨立限制。', toolScopeTask: '已依目前任務範圍檢查工具註冊情況。',
    toolUnverified: '工具註冊不代表瀏覽器載體已連線；狀態查詢不會建立瀏覽器視窗。',
    pendingLogin: '請在對應原頁面完成機構登入。', pendingChallenge: '請在對應原頁面完成人機驗證；自動操作已暫停。',
    renamingStatus: '下載命名狀態', renamingReady: '資料夾監測已就緒；僅處理暫存檔消失、穩定且中繼資料相符的新 PDF。',
    renamingPaused: '命名監測暫已停止；不會執行重新命名。',
    renamingUnsupported: '目前瀏覽器不支援自動重新命名，下載保留原檔名。', renamingDisabled: '自動重新命名已關閉。',
    renamingPending: '待處理下載：{count}',
  };
  const en = {
    nav: 'Academic Web Proxy', title: 'Academic Web Proxy',
    lead: 'Use your institution’s proxy for selected academic websites. Edits save automatically; enter the proxy templates supplied by your institution.',
    loading: 'Loading settings…', loadFailed: 'Could not load settings', retry: 'Retry loading',
    saved: 'Saved', waiting: 'Changes waiting to save…', saving: 'Saving…', saveFailed: 'Save failed. Your edits are still here.',
    retrySave: 'Retry saving', reload: 'Reload server settings (keep draft)',
    conflict: 'Another page changed these settings. Autosave is paused and your draft is preserved. Reload the server settings to merge your edits.',
    review: 'Server settings loaded; your draft is preserved. Review the server values below. Merging keeps your edits and uses server values for other fields.',
    merge: 'Merge my edits and save', serverValues: 'View latest server settings',
    invalidResponse: 'The server returned invalid settings.', requestFailed: 'Request failed', timeout: 'The request timed out. Please retry.',
    enabled: 'Enable Academic Web Proxy', enabledHint: 'Global switch. Turning it off stops proxying and keeps your configuration.',
    templates: 'Proxy templates', login: 'Login URL Scheme', proxied: 'Proxied URL Scheme',
    templateHint: 'Both fields may be empty. Enter templates supplied by your institution. The generic examples below are never prefilled.',
    loginExample: 'Example: https://login.example.edu/login?qurl=%u',
    proxiedExample: 'Example: %h.proxy.example.edu/%p',
    placeholders: 'Template placeholders', wholeUrl: '%u: encode the entire original URL.',
    hostname: '%h: original hostname; dots become hyphens for HTTPS hostnames.',
    path: '%p: original path, query string and fragment.',
    defaults: 'Default hostnames', useDefaults: 'Enable the default hostname group', defaultsHint: 'Default hostnames come from the server. Custom hostnames still work when this group is off.',
    listDefaults: 'View default hostnames ({count})', custom: 'Custom hostnames',
    customHint: 'Only the exact hostname matches; subdomains are not included. For example, example.org does not match www.example.org. A default hostname may also be added here to enable it independently.',
    domainLabel: 'Add a custom hostname', domainPlaceholder: 'e.g. journals.example.org',
    domainHint: 'Enter only a hostname. Leading/trailing whitespace is removed and letters are lowercased. No URLs, paths, ports or wildcards.',
    add: 'Add hostname', remove: 'Remove {hostname}', emptyDomains: 'No custom hostnames yet.',
    invalidHostname: 'Enter a full hostname without a scheme, path, port, wildcard or spaces.', duplicateHostname: 'This custom hostname already exists.',
    draftHostname: 'A hostname has not been added yet. Choose “Add hostname” to save it.',
    runtime: 'Runtime status', mode: 'Compatibility adapter mode', unknown: 'Unknown', refreshStatus: 'Refresh status',
    statusUnavailable: 'This server does not provide a live status endpoint. Showing the latest settings response status.',
    statusFailed: 'Live status could not be refreshed. Showing the previous result.',
    blocked: 'Human action needed', guestId: 'Browser guest ID', pendingId: 'Pending record ID',
    pendingHint: 'Present the corresponding page and complete login or verification in the shared browser.',
    present: 'Present corresponding browser page', presenting: 'Presenting…', presented: 'Page presented. Complete the action in the shared browser.',
    presentFailed: 'Could not present the page', presentUnconfirmed: 'The browser did not confirm presentation. Retry or open the page with the corresponding guest ID manually.',
    urlHidden: 'Address unavailable', on: 'On', off: 'Off', blank: 'Empty', none: 'None',
    language: 'Interface language', languageHint: 'Controls this plugin’s settings only. Changes apply immediately and save automatically, independently of the DSH interface language.',
    simplifiedChinese: 'Simplified Chinese', traditionalChinese: 'Traditional Chinese', americanEnglish: 'American English',
    downloads: 'Paper downloads and workspace saves', autoDownloadEnabled: 'Automatically complete supported downloads and workspace collection',
    autoDownloadHint: 'On by default; your choice is saved. Explicitly opening an eligible paper page with academic_proxy_open attempts its main PDF download and workspace collection. autoDownload:false disables one attempt; autoDownload:true cannot override this switch when off. It does not fetch papers in the background or promise automatic saving on every site.',
    autoDownloadFolder: 'Workspace destination folder (relative path)',
    autoDownloadFolderHint: 'Defaults to download_reference inside the current task workspace. You may enter papers/2026. The destination is created only for a supported download request, not when settings change.',
    invalidAutoDownloadFolder: 'Enter a safe relative folder: absolute paths, .., hidden folders, device names and special characters are not allowed. Correct it before settings can save automatically.',
    downloadHumanHint: 'Native PDF viewers or save dialogs may need your action. A download click is not a saved file; rely on actual file verification. Global browser download settings are never changed.',
    downloadResumeHint: 'The first login or verification detection attempts a formal human handoff. Complete it in the same original tab. Call academic_proxy_check({resume:true}) only if the task still reports waiting; a confirmed cleared gate needs no further resume. Cancelling or skipping a takeover is not completion. Resuming rechecks state without replaying clicks or repeating downloads.',
    allowSkipBlockedPage: 'Allow human abandonment of a blocked paper (not recommended)',
    allowSkipBlockedPageHint: 'Off by default. Enabling this only lets you explicitly abandon the whole paper item, not skip a verification page. It never automatically skips, solves or retries a CAPTCHA or bypasses login, paywalls or access restrictions.',
    naming: 'PDF filenames', renameEnabled: 'Enable PDF file renaming',
    renameHint: 'Off by default; enabling it saves your choice. Workspace collection names verified new PDFs with an unambiguous paper-metadata match using the selected fields. Existing files are not renamed in bulk.',
    downloadDirectory: 'Browser save / staging source folder (absolute path)',
    downloadDirectoryHint: 'Optional external source, separate from the workspace destination. When empty, workspace collection watches only the destination and never guesses system download folders. If the browser saves elsewhere, enter that actual folder explicitly. This legacy field also supplies the legacy rename-monitor source; it does not change global browser settings. Only observed new downloads with matching paper metadata qualify.',
    renamingNeedsDirectory: 'Set a local download folder to enable monitoring.', renamingDirectoryUnavailable: 'The download folder is unavailable. Check its path and access permissions.',
    namingFields: 'Filename fields', namingHint: 'Selected fields use the fixed order below, joined with underscores “_” and followed by .pdf.',
    paperTitle: 'Paper title', paperAuthor: 'Author (first author)', paperYear: 'Publication year', paperVenue: 'Journal or conference', paperPlatform: 'Platform',
    namingPreview: 'Filename preview (example metadata)',
    namingMissing: 'Missing fields are skipped. If no fields are selected or none has a value, the original filename is kept.',
    namingSafety: 'Invalid filename characters are replaced. The backend numbers duplicate filenames automatically. This preview is only an example.',
    exampleTitle: 'Academic Web Proxy Research', exampleAuthor: 'Ming Zhang', exampleVenue: 'Example Research Journal', originalFilename: 'Original filename is kept',
    modeStarting: 'Detecting the browser', modeStartingHint: 'Checking the built-in browser bridge.',
    modeRestricted: 'Automatic navigation paused', modeRestrictedHint: 'Browser operations are restricted, so automatic navigation is paused.',
    modeUnconfigured: 'Proxy templates not configured', modeUnconfiguredHint: 'Both proxy templates are empty. Enter your institution’s templates, then open pages with the academic proxy tools.',
    modeDisabled: 'Proxy disabled', modeDisabledHint: 'Academic Web Proxy is off. Your configuration is retained.',
    modeUnavailable: 'Browser bridge unavailable', modeUnavailableHint: 'Automatic monitoring is unavailable. Check the built-in browser.',
    modeDesktop: 'Desktop browser monitoring active', modeDesktopHint: 'Monitoring proxy and login status in the built-in desktop browser.',
    modeToolsOnly: 'Current-task tools only', modeToolsOnlyHint: 'Background task ownership cannot be proven. Background scanning, automatic redirects and forced presentation are disabled. Use academic_proxy_open / academic_proxy_check in the current task browser.',
    toolStatus: 'Browser tool registration', toolRegistered: 'Required tools registered', toolPartial: 'Some tools missing or restricted', toolUnavailable: 'No compatible tools detected',
    toolScopeProfile: 'This is profile-level registration; the current task may have additional restrictions.', toolScopeTask: 'Tool registration was checked in the current task scope.',
    toolUnverified: 'Registration does not prove a connected browser provider. Status checks do not create browser windows.',
    pendingLogin: 'Complete institutional login on the corresponding original page.', pendingChallenge: 'Complete human verification on the corresponding original page. Automatic actions are paused.',
    renamingStatus: 'Download naming status', renamingReady: 'Folder monitoring ready; only new stable PDFs with a disappeared temporary file and matching metadata are eligible.',
    renamingPaused: 'Filename monitoring is paused; no renames will run.',
    renamingUnsupported: 'This browser does not support automatic renaming. Downloads keep their original filenames.', renamingDisabled: 'Automatic renaming is off.',
    renamingPending: 'Pending downloads: {count}',
  };
  Object.assign(zh, { browserTarget: '浏览方式', dsh: 'DSH 内嵌面板（人工）', sidebar: 'DSH 官方右侧栏（人工）', electron: '独立 Electron 窗口', 'edge-existing': 'Edge · 当前设定档', 'chrome-existing': 'Chrome · 当前设定档', modeNative: '插件自带浏览连接', modeNativeHint: '未授权时不会打开浏览器、读取页面或更换设定档。', surfaceId: '当前任务的请求 ID', surfaceHelp: '先让当前对话打开论文，再粘贴工具返回的请求 ID。切换方式后须重新授权。', panelHelp: '仅人工浏览；网站可能拒绝嵌入，侧栏可能不允许下载。不会改用其他浏览器。', electronHelp: '先手动启动随包提供的 Electron 入口，在其本地控制窗配对。此窗口不使用个人设定档。', existingHelp: '在要使用的实际浏览器设定档加载随包扩展，在目标论文标签页点击扩展图标。请只在扩展控制页输入配对码，不要发给聊天。', pair: '生成临时配对码', disconnect: '断开此连接', openSurface: '在所选位置打开', surfaceClose: '关闭面板并清除', surfaceFailure: '未打开或配对：请确认设置已保存、请求未过期，且处于原对话。', sidebarUnavailable: '当前视图没有此对话的官方 Browser。请返回原对话，在右侧栏向导选择“学术网页代理”。', surfaceSent: '已向所选位置提交请求。请在该位置确认页面，不代表已经下载。', disconnected: '已断开', secretHint: '临时码仅供本人在所选载体输入；请勿分享。' });
  Object.assign(zhTW, { browserTarget: '瀏覽方式', dsh: 'DSH 內嵌面板（人工）', sidebar: 'DSH 官方右側欄（人工）', electron: '獨立 Electron 視窗', 'edge-existing': 'Edge · 目前設定檔', 'chrome-existing': 'Chrome · 目前設定檔', modeNative: '插件內建瀏覽連線', modeNativeHint: '未授權時不會開啟瀏覽器、讀取網頁或更換設定檔。', surfaceId: '目前任務的請求 ID', surfaceHelp: '先讓目前對話開啟論文，再貼上工具傳回的請求 ID。切換方式後必須重新授權。', panelHelp: '僅人工瀏覽；網站可能拒絕嵌入，側欄可能不允許下載。不會改用其他瀏覽器。', electronHelp: '先手動啟動隨附的 Electron 入口，並在本機控制視窗配對。此視窗不會使用個人設定檔。', existingHelp: '在要使用的瀏覽器設定檔載入隨附擴充功能，於目標論文分頁點擊其圖示。只在擴充功能控制頁輸入配對碼，請勿傳至聊天。', pair: '產生臨時配對碼', disconnect: '中斷此連線', openSurface: '在所選位置開啟', surfaceClose: '關閉面板並清除', surfaceFailure: '未開啟或配對：請確認設定已儲存、請求尚未過期，並位於原對話。', sidebarUnavailable: '目前檢視沒有此對話的官方 Browser。請回到原對話，在右側欄選擇「學術網頁代理」。', surfaceSent: '已向所選位置提交請求。請在該位置確認頁面，不代表已下載。', disconnected: '已中斷', secretHint: '臨時碼僅供本人在所選載體輸入，請勿分享。' });
  Object.assign(en, { browserTarget: 'Browser surface', dsh: 'DSH embedded panel (manual)', sidebar: 'Official DSH right sidebar (manual)', electron: 'Independent Electron window', 'edge-existing': 'Edge · current profile', 'chrome-existing': 'Chrome · current profile', modeNative: 'First-party browser connection', modeNativeHint: 'No browser is opened, inspected or substituted without authorization.', surfaceId: 'Request ID from this task', surfaceHelp: 'Ask this conversation to open the article, then paste its request ID. Changing the surface requires new authorization.', panelHelp: 'Manual browsing only. Sites may refuse framing and the sidebar may prohibit downloads. There is no fallback.', electronHelp: 'Start the included Electron entry yourself and pair in its local controller. It does not use a personal profile.', existingHelp: 'Load the included extension into the actual browser profile and click its toolbar icon on the article tab. Enter the private code only in its controller, never in chat.', pair: 'Generate temporary pairing code', disconnect: 'Disconnect this connection', openSurface: 'Open on selected surface', surfaceClose: 'Close panel and clear', surfaceFailure: 'Not opened or paired. Check the saved selection, request expiry and original conversation.', sidebarUnavailable: 'The official Browser is not available for this conversation in this view. Return to the original conversation and select Academic Web Proxy in the right sidebar guide.', surfaceSent: 'Request sent to the selected surface. Confirm the page there; this does not mean a file was downloaded.', disconnected: 'Disconnected', secretHint: 'Private, temporary code. Enter it only in the selected connector.' });
  const DICTIONARIES = { 'zh-CN': zh, 'zh-TW': zhTW, 'en-US': en };
  const translate = language => (key, values) => (DICTIONARIES[language]?.[key] || zh[key] || key)
    .replace(/\{(\w+)\}/g, (_, name) => String(values?.[name] ?? ''));

  function normalizeHostname(input) {
    if (typeof input !== 'string') return null;
    const text = input.trim().replace(/\.$/, '');
    if (!text || text.length > 253 || /[\s/:?#@\\*%]/u.test(text)) return null;
    let value;
    try { value = new URL('https://' + text).hostname.toLowerCase(); } catch (_) { return null; }
    if (value.length > 253 || !value.includes('.') || /^\d+\.\d+\.\d+\.\d+$/.test(value)) return null;
    if (!value.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))) return null;
    return value;
  }
  function normalizeNamingFields(value) {
    if (!Array.isArray(value) || Array.from(value).some(field => !NAMING_FIELDS.includes(field)) || new Set(value).size !== value.length) return null;
    return NAMING_FIELDS.filter(field => value.includes(field));
  }
  function normalizeAutoDownloadFolder(value) {
    if (typeof value !== 'string' || !value || value.length > 512) return null;
    const folder = value.normalize('NFC').replace(/\\/g, '/');
    const components = folder.split('/');
    const bytes = text => new TextEncoder().encode(text).length;
    if (bytes(folder) > 512 || components.length > 8) return null;
    for (const component of components) {
      const stem = component.split('.')[0].trimEnd();
      if (!/^[\p{L}\p{N}_-][\p{L}\p{M}\p{N} _.-]*$/u.test(component)
        || /[ .]$/.test(component) || component.includes('..')
        || /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])$/i.test(stem)
        || bytes(component) > 240) return null;
    }
    return folder;
  }
  function filenamePreview(metadata, fields, original = 'original.pdf') {
    // An example only: actual metadata validation, length limits and collision handling live on the backend.
    const parts = (normalizeNamingFields(fields) || []).map(field => {
      const value = metadata[field];
      if (typeof value !== 'string' && typeof value !== 'number') return '';
      return String(value).normalize('NFC')
        .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu, '')
        .replace(/[<>:"/\\|?*\u2044\u2215\u29f8\uff0f\uff3c\uff1a\uff1c\uff1e\uff02\uff5c\uff1f\uff0a]/gu, '_')
        .replace(/\s+/gu, ' ').replace(/_+/g, '_').replace(/\.{2,}/g, '.').replace(/^[ ._]+|[ ._]+$/g, '');
    }).filter(Boolean);
    return parts.length ? parts.join('_') + '.pdf' : original;
  }
  const copySettings = settings => ({
    enabled: settings.enabled, useDefaultHostnames: settings.useDefaultHostnames,
    customHostnames: [...settings.customHostnames],
    loginUrlScheme: settings.loginUrlScheme, proxiedUrlScheme: settings.proxiedUrlScheme,
    language: settings.language === undefined ? 'zh-CN' : settings.language,
    renameEnabled: settings.renameEnabled === undefined ? false : settings.renameEnabled,
    namingFields: normalizeNamingFields(settings.namingFields === undefined ? DEFAULT_NAMING_FIELDS : settings.namingFields),
    downloadDirectory: settings.downloadDirectory === undefined ? '' : settings.downloadDirectory,
    autoDownloadEnabled: settings.autoDownloadEnabled === undefined ? true : settings.autoDownloadEnabled,
    autoDownloadFolder: settings.autoDownloadFolder === undefined ? 'download_reference' : settings.autoDownloadFolder,
    allowSkipBlockedPage: settings.allowSkipBlockedPage === undefined ? false : settings.allowSkipBlockedPage,
    browserTarget: settings.browserTarget === undefined ? 'dsh' : settings.browserTarget,
  });
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const validId = id => (typeof id === 'string' && id.length > 0) || Number.isSafeInteger(id);
  const idKey = id => typeof id + ':' + String(id);

  function readEnvelope(data) {
    const settings = data?.settings;
    if (!settings || typeof settings.enabled !== 'boolean' || typeof settings.useDefaultHostnames !== 'boolean'
      || !Array.isArray(settings.customHostnames) || !settings.customHostnames.every(host => typeof host === 'string' && normalizeHostname(host) === host)
      || typeof settings.loginUrlScheme !== 'string' || typeof settings.proxiedUrlScheme !== 'string'
      || settings.language !== undefined && !LANGUAGES.includes(settings.language)
      || settings.renameEnabled !== undefined && typeof settings.renameEnabled !== 'boolean'
      || settings.namingFields !== undefined && normalizeNamingFields(settings.namingFields) === null
      || settings.downloadDirectory !== undefined && typeof settings.downloadDirectory !== 'string'
      || settings.autoDownloadEnabled !== undefined && typeof settings.autoDownloadEnabled !== 'boolean'
      || settings.autoDownloadFolder !== undefined && normalizeAutoDownloadFolder(settings.autoDownloadFolder) === null
      || settings.allowSkipBlockedPage !== undefined && typeof settings.allowSkipBlockedPage !== 'boolean'
       || settings.browserTarget !== undefined && !TARGETS.includes(settings.browserTarget)
      || !Number.isSafeInteger(data.revision) || data.revision < 0
      || !Array.isArray(data.defaultHostnames) || !data.defaultHostnames.every(host => typeof host === 'string')
      || !data.status || typeof data.status.mode !== 'string') {
      throw Object.assign(new Error('invalidResponse'), { key: 'invalidResponse' });
    }
    const normalized = copySettings(settings);
    normalized.autoDownloadFolder = normalizeAutoDownloadFolder(normalized.autoDownloadFolder);
    return { settings: normalized, defaultHostnames: [...data.defaultHostnames], revision: data.revision, status: data.status };
  }

  // Retain remote edits to untouched fields and independently merge checkbox/list changes.
  function mergeSettings(base, local, remote) {
    const merged = copySettings(remote);
    for (const key of FIELDS) {
      if (!['customHostnames', 'namingFields'].includes(key) && !equal(base[key], local[key])) merged[key] = local[key];
    }
    for (const key of ['customHostnames', 'namingFields']) {
      const removed = new Set(base[key].filter(value => !local[key].includes(value)));
      merged[key] = [...new Set([
        ...remote[key].filter(value => !removed.has(value)),
        ...local[key].filter(value => !base[key].includes(value)),
      ])];
    }
    merged.namingFields = normalizeNamingFields(merged.namingFields);
    return merged;
  }

  // Status URLs are display-only. Never expose credentials, query values or fragments.
  function displayUrl(value) {
    if (typeof value !== 'string') return '';
    try {
      const url = new URL(value);
      if (!['http:', 'https:'].includes(url.protocol)) return '';
      return url.origin + url.pathname + (url.search ? '?…' : '') + (url.hash ? '#…' : '');
    } catch (_) { return ''; }
  }
  function safeMessage(value) {
    return typeof value === 'string' ? value.replace(/https?:\/\/[^\s<>"']+/gi, url => displayUrl(url) || '[URL]') : '';
  }

  // Owned by the plugin, not the mounted page: navigation cannot drop a debounced draft.
  function createSettingsController(options = {}) {
    const requestFetch = options.fetch || ((...args) => fetch(...args));
    const clock = options.now || Date.now;
    const later = options.setTimeout || setTimeout;
    const cancel = options.clearTimeout || clearTimeout;
    const listeners = new Set();
    const requests = new Set();
    let alive = true;
    let saved = null;
    let saveTimer = null;
    let pollTimer = null;
    let inFlight = false;
    let statusInFlight = false;
    let statusAgain = false;
    let editVersion = 0;
    let dueAt = 0;
    let statusRequest = 0;
    let statusApplied = 0;
    let surfaceEpoch = 0;
    let secretTimer = null;
    let state = {
      settings: null, defaultHostnames: [], revision: null, loading: false, loadError: null,
      saveState: 'saved', saveError: null, review: null,
      hostnameInput: '', hostnameError: '', status: null, statusError: null, statusUnavailable: false,
      statusLoading: false, presenting: [], presented: [], presentError: null,
      requestId: '', pairingCode: '', pairingPage: '', panelUrl: '', surfaceNote: '', surfaceBusy: false,
    };
    const publish = patch => {
      if (!alive) return;
      state = { ...state, ...patch };
      for (const listener of listeners) listener(state);
    };
    const dirty = () => state.settings && !equal(state.settings, saved);
    const clearSaveTimer = () => { if (saveTimer !== null) cancel(saveTimer); saveTimer = null; };
    const clearPollTimer = () => { if (pollTimer !== null) cancel(pollTimer); pollTimer = null; };
    const failure = error => ({ key: error?.key || '', message: safeMessage(error?.message) || '', status: error?.status || 0 });
    const latestStatus = (status, ticket) => {
      if (ticket < statusApplied) return {};
      statusApplied = ticket;
      return { status };
    };

    async function request(path, method = 'GET', body) {
      const abort = new AbortController();
      requests.add(abort);
      let timedOut = false;
      const timeout = later(() => { timedOut = true; abort.abort(); }, 15000);
      try {
        const response = await requestFetch(ROUTE + path, {
          method, credentials: 'same-origin', mode: 'same-origin', redirect: 'error', cache: 'no-store',
          headers: { accept: 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: abort.signal,
        });
        const data = await response.json().catch(() => null);
        if (!response.ok || data?.error) {
          throw Object.assign(new Error(typeof data?.error === 'string' ? data.error : `HTTP ${response.status}`), { status: response.status });
        }
        if (!data || typeof data !== 'object') throw Object.assign(new Error('invalidResponse'), { key: 'invalidResponse' });
        return data;
      } catch (error) {
        if (timedOut) throw Object.assign(new Error('timeout'), { key: 'timeout' });
        throw error;
      } finally {
        cancel(timeout);
        requests.delete(abort);
      }
    }

    function clearSurface(requestId = '') {
      surfaceEpoch++;
      if (secretTimer !== null) cancel(secretTimer);
      secretTimer = null;
      if (requestId !== state.requestId || state.pairingCode || state.pairingPage || state.panelUrl || state.surfaceNote || state.surfaceBusy) publish({ requestId, pairingCode: '', pairingPage: '', panelUrl: '', surfaceNote: '', surfaceBusy: false });
    }
    async function surfaceAction(action, position) {
      const { settings, revision, requestId, saveState } = state;
      if (!alive || state.surfaceBusy || !settings?.enabled || saveState !== 'saved' || state.loading || !/^[a-f0-9]{32}$/.test(requestId)) return false;
      const target = settings.browserTarget, panel = ['sidebar','dsh'].includes(target);
      if (!(panel ? action === 'sidebar-link' : ['pairing','disconnect'].includes(action))) return false;
      const sidebar = target === 'sidebar' ? (position ?? options.sidebar?.()) : null;
      clearSurface(requestId);
      if (target === 'sidebar' && !sidebar?.active?.()) { publish({ surfaceNote: 'sidebarUnavailable' }); return false; }
      const epoch = surfaceEpoch;
      const current = () => alive && epoch === surfaceEpoch && saved?.browserTarget === target && state.revision === revision && state.saveState === 'saved' && state.settings.enabled;
      publish({ surfaceBusy: true });
      try {
        const result = await request('/' + action, 'POST', { requestId, target, revision, ...(sidebar ? {sessionId:sidebar.sessionId} : {}) });
        if (!current()) return false;
        if (action === 'pairing') {
          if (!/^AP1:[1-9]\d{0,4}:[A-Za-z0-9_-]{43}$/.test(result.code)) throw new Error();
          const page = result.url === undefined ? null : new URL(result.url);
          if (page && (!['https:', 'http:'].includes(page.protocol) || page.username || page.password || page.port || !page.hostname.includes('.'))) throw new Error();
          publish({ pairingCode: result.code, pairingPage: page?.href || '' });
          secretTimer = later(() => { if (epoch === surfaceEpoch) clearSurface(requestId); }, 120000);
        } else if (action === 'disconnect') {
          if (result.disconnected !== true) throw new Error();
          clearSurface(); publish({ surfaceNote: 'disconnected' });
        } else {
          const url = new URL(result.url);
          if (result.target !== target || !['https:','http:'].includes(url.protocol) || url.username || url.password || url.port || !url.hostname.includes('.') || url.origin === window.location?.origin) throw new Error();
          if (sidebar) { if (!sidebar.active()) throw new Error(); sidebar.open(url.href); }
          publish({ panelUrl: sidebar ? '' : url.href, surfaceNote: 'surfaceSent' });
        }
        return true;
      } catch { if (current()) publish({ pairingCode: '', panelUrl: '', surfaceNote: 'surfaceFailure' }); return false; }
      finally { if (current()) publish({ surfaceBusy: false }); }
    }

    function scheduleSave() {
      clearSaveTimer();
      if (!alive || !dirty() || state.loading || inFlight || ['conflict', 'review', 'error'].includes(state.saveState)) return;
      publish({ saveState: 'waiting' });
      if (normalizeAutoDownloadFolder(state.settings.autoDownloadFolder) === null) return;
      saveTimer = later(() => { saveTimer = null; void save(); }, Math.max(0, dueAt - clock()));
    }
    async function save() {
      if (!alive || inFlight || state.loading || !dirty() || ['conflict', 'review', 'error'].includes(state.saveState)) return;
      if (normalizeAutoDownloadFolder(state.settings.autoDownloadFolder) === null) return;
      clearSaveTimer();
      inFlight = true;
      const sent = copySettings(state.settings);
      const version = editVersion;
      const statusTicket = ++statusRequest;
      publish({ saveState: 'saving', saveError: null });
      try {
        const data = readEnvelope(await request('/settings', 'POST', { settings: sent, revision: state.revision }));
        if (!alive) return;
        saved = data.settings;
        // Apply normalization only where the user has not typed since this request began.
        const next = copySettings(state.settings);
        for (const key of FIELDS) {
          if (version === editVersion || equal(next[key], sent[key])) next[key] = saved[key];
        }
        publish({ settings: copySettings(next), revision: data.revision, defaultHostnames: data.defaultHostnames, loadError: null,
          ...latestStatus(data.status, statusTicket), saveState: equal(next, saved) ? 'saved' : 'waiting' });
      } catch (error) {
        if (!alive) return;
        clearSaveTimer();
        publish({ saveState: error?.status === 409 ? 'conflict' : 'error', saveError: failure(error) });
      } finally {
        inFlight = false;
        if (alive) scheduleSave();
      }
    }

    async function load() {
      if (!alive || state.loading || inFlight) return;
      clearSurface();
      clearSaveTimer();
      const version = editVersion;
      const statusTicket = ++statusRequest;
      publish({ loading: true, loadError: null, review: null });
      try {
        const data = readEnvelope(await request('/settings'));
        if (!alive) return;
        const preserveDraft = saved && (dirty() || version !== editVersion);
        if (preserveDraft) {
          publish({ review: data, saveState: 'review', saveError: null });
        } else {
          saved = data.settings;
          publish({ settings: copySettings(data.settings), revision: data.revision, saveState: 'saved', saveError: null });
        }
        publish({ defaultHostnames: data.defaultHostnames, ...latestStatus(data.status, statusTicket) });
      } catch (error) {
        if (alive) publish({ loadError: failure(error),
          ...(dirty() && !['conflict', 'review'].includes(state.saveState) ? { saveState: 'error' } : {}) });
      } finally {
        if (alive) {
          publish({ loading: false });
          scheduleStatus(0);
        }
      }
    }

    function edit(key, value) {
      if (!alive || !state.settings || !FIELDS.includes(key)) return false;
      if (key === 'language' && !LANGUAGES.includes(value)
        || key === 'browserTarget' && !TARGETS.includes(value)
        || ['enabled', 'useDefaultHostnames', 'renameEnabled', 'autoDownloadEnabled', 'allowSkipBlockedPage'].includes(key) && typeof value !== 'boolean'
        || key === 'namingFields' && normalizeNamingFields(value) === null
        || ['downloadDirectory', 'autoDownloadFolder'].includes(key) && typeof value !== 'string') return false;
      const next = copySettings(state.settings);
      next[key] = key === 'namingFields' ? normalizeNamingFields(value) : key === 'customHostnames' ? [...value] : value;
      if (equal(next, state.settings)) return false;
      clearSurface();
      editVersion++;
      dueAt = clock() + SAVE_DELAY;
      const paused = ['conflict', 'review'].includes(state.saveState);
      publish({ settings: next, saveState: paused ? state.saveState : inFlight ? 'saving' : equal(next, saved) ? 'saved' : 'waiting',
        saveError: paused ? state.saveError : null });
      scheduleSave();
    }

    function scheduleStatus(delay = STATUS_DELAY) {
      clearPollTimer();
      if (!alive || !listeners.size || !state.settings || state.statusUnavailable || statusInFlight) return;
      pollTimer = later(() => { pollTimer = null; void refreshStatus(); }, delay);
    }
    async function refreshStatus() {
      if (!alive || !state.settings) return;
      if (statusInFlight) { statusAgain = true; return; }
      clearPollTimer();
      statusInFlight = true;
      const statusTicket = ++statusRequest;
      publish({ statusLoading: true });
      try {
        const data = await request('/status');
        const status = data.status || data;
        if (typeof status.mode !== 'string') throw Object.assign(new Error('invalidResponse'), { key: 'invalidResponse' });
        if (!alive) return;
        publish({ ...latestStatus(status, statusTicket), statusError: null, statusUnavailable: false });
      } catch (error) {
        if (alive) publish(error?.status === 404 || error?.status === 405
          ? { statusUnavailable: true, statusError: null }
          : { statusError: failure(error) });
      } finally {
        statusInFlight = false;
        if (alive) {
          publish({ statusLoading: false });
          const again = statusAgain;
          statusAgain = false;
          scheduleStatus(again ? 0 : STATUS_DELAY);
        }
      }
    }
    async function present(id) {
      if (!alive || !validId(id) || state.presenting.includes(idKey(id))) return;
      const key = idKey(id);
      publish({ presenting: [...state.presenting, key], presented: state.presented.filter(item => item !== key), presentError: null });
      try {
        const result = await request('/present', 'POST', { id });
        if (result.presented === false) throw Object.assign(new Error('presentUnconfirmed'), { key: 'presentUnconfirmed' });
        if (alive) {
          publish({ presented: [...state.presented, key] });
          void refreshStatus();
        }
      } catch (error) { if (alive) publish({ presentError: failure(error) }); }
      finally { if (alive) publish({ presenting: state.presenting.filter(item => item !== key) }); }
    }

    return {
      getState: () => state,
      hasUnsaved: () => Boolean(dirty() || inFlight || state.hostnameInput.trim()),
      subscribe(listener) {
        if (!alive) return () => {};
        listeners.add(listener);
        scheduleStatus(0);
        return () => { listeners.delete(listener); if (!listeners.size) { clearPollTimer(); clearSurface(); } };
      },
      start() { if (!state.settings && !state.loading) void load(); },
      load, edit, refreshStatus, present,
      clearSurface, surfaceAction,
      setRequestId(value) { clearSurface(typeof value === 'string' ? value.trim().slice(0, 64) : ''); },
      setHostnameInput(value) { publish({ hostnameInput: value, hostnameError: '' }); },
      addHostname() {
        if (!state.settings) return false;
        const hostname = normalizeHostname(state.hostnameInput);
        if (!hostname) { publish({ hostnameError: 'invalidHostname' }); return false; }
        if (state.settings.customHostnames.includes(hostname)) { publish({ hostnameError: 'duplicateHostname' }); return false; }
        edit('customHostnames', [...state.settings.customHostnames, hostname]);
        publish({ hostnameInput: '', hostnameError: '' });
        return true;
      },
      removeHostname(hostname) { if (state.settings) edit('customHostnames', state.settings.customHostnames.filter(item => item !== hostname)); },
      retrySave() {
        if (!alive || state.saveState !== 'error') return;
        dueAt = clock();
        publish({ saveState: 'waiting', saveError: null });
        scheduleSave();
      },
      mergeAndSave() {
        if (!alive || !state.review || state.loading || inFlight) return;
        const data = state.review;
        const settings = mergeSettings(saved, state.settings, data.settings);
        saved = copySettings(data.settings);
        editVersion++;
        dueAt = clock();
        publish({ settings, revision: data.revision, review: null, saveError: null, saveState: equal(settings, saved) ? 'saved' : 'waiting' });
        scheduleSave();
      },
      dispose() {
        clearSurface();
        alive = false;
        clearSaveTimer();
        clearPollTimer();
        for (const abort of requests) abort.abort();
        requests.clear();
        listeners.clear();
      },
    };
  }

  const CSS = `
.dsh-awp { color: inherit; font: inherit; font-size: 13px; line-height: 1.6; max-width: 900px; min-width: 0; padding: 4px 2px 20px; }
.dsh-awp *, .dsh-awp *::before, .dsh-awp *::after { box-sizing: border-box; }
.dsh-awp .dsh-awp-title { font-size: 20px; margin: 0 0 8px; }
.dsh-awp .dsh-awp-lead, .dsh-awp .dsh-awp-hint { opacity: .78; margin: 5px 0 10px; overflow-wrap: anywhere; }
.dsh-awp .dsh-awp-card { min-width: 0; border: 1px solid rgba(128,128,128,.35); border-radius: 10px; padding: 16px; margin: 16px 0; }
.dsh-awp .dsh-awp-heading { font-size: 15px; margin: 0 0 10px; font-weight: 650; }
.dsh-awp .dsh-awp-toggle { display: flex; align-items: flex-start; gap: 10px; cursor: pointer; }
.dsh-awp .dsh-awp-check { flex-shrink: 0; width: 17px; height: 17px; margin: 3px 0 0; accent-color: #4b85d1; }
.dsh-awp .dsh-awp-field { display: block; margin: 14px 0 0; font-weight: 600; }
.dsh-awp .dsh-awp-input { display: block; width: 100%; min-width: 0; padding: 9px 10px; margin-top: 6px; border-radius: 6px; border: 1px solid rgba(128,128,128,.55); background: transparent; color: inherit; font: inherit; }
.dsh-awp .dsh-awp-input[aria-invalid="true"] { border-color: #d55d64; }
.dsh-awp .dsh-awp-button { border: 1px solid rgba(128,128,128,.5); border-radius: 6px; padding: 7px 12px; min-height: 36px; color: inherit; background: transparent; font: inherit; cursor: pointer; }
.dsh-awp .dsh-awp-button:hover { background: rgba(128,128,128,.12); }
.dsh-awp .dsh-awp-button:disabled { opacity: .55; cursor: default; }
.dsh-awp .dsh-awp-button:focus-visible, .dsh-awp .dsh-awp-input:focus-visible, .dsh-awp .dsh-awp-check:focus-visible, .dsh-awp .dsh-awp-summary:focus-visible { outline: 2px solid #5594df; outline-offset: 3px; }
.dsh-awp .dsh-awp-actions, .dsh-awp .dsh-awp-add { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 10px; }
.dsh-awp .dsh-awp-add .dsh-awp-input { flex: 1 1 220px; margin: 0; }
.dsh-awp .dsh-awp-save { min-height: 28px; margin: 10px 0; }
.dsh-awp .dsh-awp-error { color: #db6268; overflow-wrap: anywhere; margin: 8px 0; }
.dsh-awp .dsh-awp-notice { padding: 12px; border: 1px solid rgba(198,145,61,.65); border-radius: 6px; margin: 10px 0; overflow-wrap: anywhere; }
.dsh-awp .dsh-awp-summary { cursor: pointer; padding: 6px 0; }
.dsh-awp .dsh-awp-domains { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 4px 18px; padding-left: 20px; margin: 10px 0; overflow-wrap: anywhere; }
.dsh-awp .dsh-awp-custom { list-style: none; margin: 10px 0 0; padding: 0; }
.dsh-awp .dsh-awp-domain { display: flex; gap: 10px; align-items: center; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid rgba(128,128,128,.2); }
.dsh-awp .dsh-awp-code { font-family: ui-monospace, Consolas, monospace; white-space: pre-wrap; overflow-wrap: anywhere; min-width: 0; }
.dsh-awp .dsh-awp-domain .dsh-awp-button { flex-shrink: 0; }
.dsh-awp .dsh-awp-defs { display: grid; grid-template-columns: minmax(100px, 1fr) minmax(0, 3fr); gap: 6px 12px; margin: 10px 0; }
.dsh-awp .dsh-awp-defs dt { font-weight: 600; }
.dsh-awp .dsh-awp-defs dd { margin: 0; overflow-wrap: anywhere; }
.dsh-awp .dsh-awp-list { padding-left: 20px; }
.dsh-awp .dsh-awp-naming-fields { min-width: 0; border: 0; margin: 12px 0; padding: 0; }
.dsh-awp .dsh-awp-naming-fields .dsh-awp-toggle { margin: 6px 0; }
.dsh-awp output { display: block; margin: 6px 0; }
@media (max-width: 520px) {
  .dsh-awp .dsh-awp-card { padding: 12px; }
  .dsh-awp .dsh-awp-domains, .dsh-awp .dsh-awp-defs { grid-template-columns: minmax(0, 1fr); }
  .dsh-awp .dsh-awp-add .dsh-awp-button { width: 100%; }
}`;

  function SettingsRoot({ controller }) {
    const [state, setState] = React.useState(controller.getState);
    const language = state.settings?.language || 'zh-CN';
    const t = translate(language);
    const uid = React.useId();
    const id = suffix => 'dsh-awp-' + uid + '-' + suffix;
    React.useEffect(() => {
      const unsubscribe = controller.subscribe(setState);
      setState(controller.getState());
      controller.start();
      return () => { unsubscribe(); controller.clearSurface(); };
    }, [controller]);
    const message = error => error ? (error.key ? t(error.key) : error.message || t('requestFailed')) : '';
    const button = (text, onClick, props = {}) => h('button', { type: 'button', className: 'dsh-awp-button', onClick, ...props }, text);
    const errorLine = (label, error) => error ? h('p', { className: 'dsh-awp-error', role: 'alert' }, label + ': ' + message(error)) : null;
    const hint = (text, props = {}) => h('p', { className: 'dsh-awp-hint', ...props }, text);
    const card = (key, title, ...children) => h('section', { className: 'dsh-awp-card', key, 'aria-labelledby': id(key) },
      h('h3', { className: 'dsh-awp-heading', id: id(key) }, title), ...children);
    const toggle = (key, title, help) => h('div', null,
      h('label', { className: 'dsh-awp-toggle', htmlFor: id(key) },
        h('input', { className: 'dsh-awp-check', type: 'checkbox', id: id(key), checked: state.settings[key],
          'aria-describedby': id(key + '-help'), onChange: event => controller.edit(key, event.target.checked) }),
        h('span', null, title)), hint(help, { id: id(key + '-help') }));
    const root = (...children) => h('div', { className: 'dsh-awp', lang: language }, h('style', null, CSS),
      h('h2', { className: 'dsh-awp-title' }, t('title')), ...children);

    if (!state.settings) return root(
      state.loading || !state.loadError ? h('p', { role: 'status' }, t('loading')) : null,
      errorLine(t('loadFailed'), state.loadError),
      state.loadError ? button(t('retry'), () => controller.load(), { disabled: state.loading }) : null);

    const serverValues = state.review?.settings;
    const fieldNames = { enabled: 'enabled', useDefaultHostnames: 'useDefaults', customHostnames: 'custom', loginUrlScheme: 'login',
      proxiedUrlScheme: 'proxied', language: 'language', renameEnabled: 'renameEnabled', namingFields: 'namingFields', downloadDirectory: 'downloadDirectory',
      autoDownloadEnabled: 'autoDownloadEnabled', autoDownloadFolder: 'autoDownloadFolder', allowSkipBlockedPage: 'allowSkipBlockedPage', browserTarget: 'browserTarget' };
    const serverValue = key => {
      const value = serverValues[key];
      if (typeof value === 'boolean') return t(value ? 'on' : 'off');
      if (key === 'language') return t(LANGUAGE_LABELS[value]);
      if (key === 'namingFields') return value.map(field => t(FIELD_LABELS[field])).join(', ') || t('none');
      return Array.isArray(value) ? value.join(', ') || t('none') : value || t('blank');
    };
    const status = state.status || { mode: 'unknown' };
    const modeKey = Object.hasOwn(STATUS_KEYS, status.mode) ? STATUS_KEYS[status.mode] : null;
    const pending = Array.isArray(status.pending) ? status.pending.filter(item => item && validId(item.id)) : [];
    const renaming = status.renaming;
    const renamingKeys = { ready: 'renamingReady', disabled: 'renamingDisabled', unsupported: 'renamingUnsupported',
      'needs-directory': 'renamingNeedsDirectory', 'directory-unavailable': 'renamingDirectoryUnavailable' };
    const renamingKey = renaming?.mode === 'ready' && renaming.ready === false ? 'renamingPaused'
      : renaming && Object.hasOwn(renamingKeys, renaming.mode) ? renamingKeys[renaming.mode] : null;
    const toolStatus = status.toolCompatibility;
    const toolKeys = { registered: 'toolRegistered', partial: 'toolPartial', unavailable: 'toolUnavailable' };
    const toolKey = toolStatus && Object.hasOwn(toolKeys, toolStatus.mode) ? toolKeys[toolStatus.mode] : null;
    const toolPrefix = ['browser_', 'dsh_browser_'].includes(toolStatus?.prefix) ? toolStatus.prefix : null;
    const preview = filenamePreview({ title: t('exampleTitle'), author: t('exampleAuthor'), year: '2025', venue: t('exampleVenue'), platform: 'Example.org' }, state.settings.namingFields, t('originalFilename'));
    const invalidFolder = normalizeAutoDownloadFolder(state.settings.autoDownloadFolder) === null;
    const saveNotice = state.saveState === 'conflict' ? t('conflict') : state.saveState === 'review' ? t('review') : state.saveState === 'error' ? t('saveFailed') : t(state.saveState);
    const template = (field, label, example) => h('div', { key: field },
      h('label', { className: 'dsh-awp-field', htmlFor: id(field) }, t(label)),
      h('input', { id: id(field), className: 'dsh-awp-input', type: 'text', value: state.settings[field],
        autoComplete: 'off', spellCheck: false, 'aria-describedby': id(field + '-example'),
        onChange: event => controller.edit(field, event.target.value) }),
      hint(t(example), { className: 'dsh-awp-hint dsh-awp-code', id: id(field + '-example') }));

    return root(
      h('p', { className: 'dsh-awp-lead' }, t('lead')),
      h('label', { className: 'dsh-awp-field', htmlFor: id('language') }, t('language')),
      h('select', { id: id('language'), className: 'dsh-awp-input', value: language, 'aria-describedby': id('language-help'),
        onChange: event => controller.edit('language', event.target.value) },
        LANGUAGES.map(value => h('option', { key: value, value, lang: value }, t(LANGUAGE_LABELS[value])))),
      hint(t('languageHint'), { id: id('language-help') }),
      h('div', { className: 'dsh-awp-save', role: 'status', 'aria-live': 'polite', 'aria-atomic': true }, saveNotice),
      state.hostnameInput.trim() ? hint(t('draftHostname')) : null,
      errorLine(t('saveFailed'), state.saveError),
      errorLine(t('loadFailed'), state.loadError),
      ['error', 'conflict', 'review'].includes(state.saveState) || state.loadError ? h('div', { className: 'dsh-awp-actions' },
        state.saveState === 'error' ? button(t('retrySave'), () => controller.retrySave(), { disabled: state.loading }) : null,
        button(state.loading ? t('loading') : t('reload'), () => controller.load(), { disabled: state.loading || state.saveState === 'saving' }),
        state.review ? button(t('merge'), () => controller.mergeAndSave(), { disabled: state.loading }) : null) : null,
      serverValues ? h('details', { className: 'dsh-awp-notice', open: true },
        h('summary', { className: 'dsh-awp-summary' }, t('serverValues')),
        h('dl', { className: 'dsh-awp-defs' }, FIELDS.flatMap(key => [
          h('dt', { key: key + '-label' }, t(fieldNames[key])),
          h('dd', { key }, serverValue(key)),
        ]))) : null,
      card('global', t('enabled'), toggle('enabled', t('enabled'), t('enabledHint'))),
      card('browser', t('browserTarget'), h('label', { htmlFor: id('browserTarget') }, t('browserTarget')),
        h('select', { id: id('browserTarget'), className: 'dsh-awp-input', value: state.settings.browserTarget, onChange: event => controller.edit('browserTarget', event.target.value) }, TARGETS.map(target => h('option', {value: target, key: target}, t(target)))),
        hint(t('surfaceHelp')), hint(t(['dsh','sidebar'].includes(state.settings.browserTarget) ? 'panelHelp' : state.settings.browserTarget === 'electron' ? 'electronHelp' : 'existingHelp')),
        h('label', {htmlFor:id('requestId')}, t('surfaceId')), h('input', {id:id('requestId'), className:'dsh-awp-input', value:state.requestId, autoComplete:'off', spellCheck:false, maxLength:64, onChange:event => controller.setRequestId(event.target.value)}),
        h('div', {className:'dsh-awp-actions'}, (['dsh','sidebar'].includes(state.settings.browserTarget) ? [['sidebar-link','openSurface']] : [['pairing','pair'],['disconnect','disconnect']]).map(([action,label]) => button(t(label), () => controller.surfaceAction(action), {key:action, disabled:!state.settings.enabled || state.saveState !== 'saved' || state.surfaceBusy || !/^[a-f0-9]{32}$/.test(state.requestId)}))),
        state.surfaceNote ? hint(t(state.surfaceNote), {role:'status'}) : null,
        state.pairingCode ? h('div', null, hint(t('secretHint')), h('output', {className:'dsh-awp-code'}, state.pairingCode)) : null,
        state.pairingCode && state.pairingPage ? h('div', null, h('label', {htmlFor:id('pairingPage')}, language === 'en-US' ? 'Page to open manually in the selected browser' : language === 'zh-TW' ? '請在所選瀏覽器手動開啟的網址' : '请在所选浏览器手动打开的网址'), h('input', {id:id('pairingPage'),type:'text',className:'dsh-awp-input',readOnly:true,value:state.pairingPage})) : null,
        state.panelUrl ? h('iframe', {src:state.panelUrl, title:t('dsh'), sandbox:'allow-scripts allow-forms', referrerPolicy:'no-referrer', style:{width:'100%',height:420,border:'1px solid currentColor'}}) : null,
        state.panelUrl || state.pairingCode ? button(t('surfaceClose'), () => controller.clearSurface()) : null),
      card('downloads', t('downloads'), toggle('autoDownloadEnabled', t('autoDownloadEnabled'), t('autoDownloadHint')),
        h('label', { className: 'dsh-awp-field', htmlFor: id('autoDownloadFolder') }, t('autoDownloadFolder')),
        h('input', { id: id('autoDownloadFolder'), className: 'dsh-awp-input', type: 'text', value: state.settings.autoDownloadFolder,
          autoComplete: 'off', autoCapitalize: 'none', spellCheck: false, 'aria-invalid': invalidFolder,
          'aria-describedby': id('autoDownloadFolder-help') + (invalidFolder ? ' ' + id('autoDownloadFolder-error') : ''),
          onChange: event => controller.edit('autoDownloadFolder', event.target.value) }),
        hint(t('autoDownloadFolderHint'), { id: id('autoDownloadFolder-help') }),
        invalidFolder ? h('p', { className: 'dsh-awp-error', id: id('autoDownloadFolder-error'), role: 'alert' }, t('invalidAutoDownloadFolder')) : null,
        h('label', { className: 'dsh-awp-field', htmlFor: id('downloadDirectory') }, t('downloadDirectory')),
        h('input', { id: id('downloadDirectory'), className: 'dsh-awp-input', type: 'text', value: state.settings.downloadDirectory,
          autoComplete: 'off', autoCapitalize: 'none', spellCheck: false, 'aria-describedby': id('downloadDirectory-help'),
          onChange: event => controller.edit('downloadDirectory', event.target.value) }),
        hint(t('downloadDirectoryHint'), { id: id('downloadDirectory-help') }),
        hint(t('downloadHumanHint')), hint(t('downloadResumeHint')),
        toggle('allowSkipBlockedPage', t('allowSkipBlockedPage'), t('allowSkipBlockedPageHint'))),
      card('naming', t('naming'), toggle('renameEnabled', t('renameEnabled'), t('renameHint')),
        h('fieldset', { className: 'dsh-awp-naming-fields', 'aria-describedby': id('naming-help') },
          h('legend', { className: 'dsh-awp-field' }, t('namingFields')),
          hint(t('namingHint'), { id: id('naming-help') }),
          NAMING_FIELDS.map(field => h('label', { key: field, className: 'dsh-awp-toggle', htmlFor: id('naming-' + field) },
            h('input', { id: id('naming-' + field), className: 'dsh-awp-check', type: 'checkbox',
              checked: state.settings.namingFields.includes(field), onChange: event => controller.edit('namingFields', event.target.checked
                ? [...state.settings.namingFields, field] : state.settings.namingFields.filter(value => value !== field)) }),
            h('span', null, t(FIELD_LABELS[field]))))),
        h('p', { className: 'dsh-awp-field', id: id('naming-preview-label') }, t('namingPreview')),
        h('output', { className: 'dsh-awp-code', 'aria-labelledby': id('naming-preview-label'), 'aria-live': 'polite', 'aria-atomic': true }, preview),
        hint(t('namingMissing')), hint(t('namingSafety'))),
      card('templates', t('templates'), hint(t('templateHint')),
        template('loginUrlScheme', 'login', 'loginExample'), template('proxiedUrlScheme', 'proxied', 'proxiedExample'),
        h('h4', { className: 'dsh-awp-heading' }, t('placeholders')),
        h('ul', { className: 'dsh-awp-list' }, ['wholeUrl', 'hostname', 'path'].map(key => h('li', { key }, t(key))))),
      card('defaults', t('defaults'), toggle('useDefaultHostnames', t('useDefaults'), t('defaultsHint')),
        h('details', null, h('summary', { className: 'dsh-awp-summary' }, t('listDefaults', { count: state.defaultHostnames.length })),
          h('ul', { className: 'dsh-awp-domains' }, state.defaultHostnames.map((host, index) => h('li', { key: host + index, className: 'dsh-awp-code' }, host))))),
      card('custom', t('custom'), hint(t('customHint')),
        h('form', { onSubmit: event => { event.preventDefault(); controller.addHostname(); } },
          h('label', { className: 'dsh-awp-field', htmlFor: id('hostname') }, t('domainLabel')),
          h('div', { className: 'dsh-awp-add' },
            h('input', { className: 'dsh-awp-input', id: id('hostname'), type: 'text', value: state.hostnameInput,
              placeholder: t('domainPlaceholder'), autoComplete: 'off', autoCapitalize: 'none', spellCheck: false,
              'aria-invalid': Boolean(state.hostnameError), 'aria-describedby': id('hostname-help') + (state.hostnameError ? ' ' + id('hostname-error') : ''),
              onChange: event => controller.setHostnameInput(event.target.value) }),
            h('button', { className: 'dsh-awp-button', type: 'submit' }, t('add'))),
          hint(t('domainHint'), { id: id('hostname-help') }),
          state.hostnameError ? h('p', { className: 'dsh-awp-error', id: id('hostname-error'), role: 'alert' }, t(state.hostnameError)) : null),
        state.settings.customHostnames.length ? h('ul', { className: 'dsh-awp-custom' }, state.settings.customHostnames.map(host =>
          h('li', { className: 'dsh-awp-domain', key: host }, h('span', { className: 'dsh-awp-code' }, host),
            button('×', () => controller.removeHostname(host), { 'aria-label': t('remove', { hostname: host }), title: t('remove', { hostname: host }) }))))
          : hint(t('emptyDomains'))),
      card('runtime', t('runtime'),
        h('dl', { className: 'dsh-awp-defs' }, h('dt', null, t('mode')), h('dd', { className: 'dsh-awp-code' }, modeKey ? t(modeKey) : status.mode === 'unknown' ? t('unknown') : safeMessage(status.mode))),
        modeKey ? hint(t(modeKey + 'Hint')) : status.message ? hint(safeMessage(status.message)) : null,
        toolKey ? h('div', null,
          h('h4', { className: 'dsh-awp-heading' }, t('toolStatus')), hint(t(toolKey) + (toolPrefix ? ' (' + toolPrefix + '*)' : '')),
          hint(t(toolStatus.scope === 'task' ? 'toolScopeTask' : 'toolScopeProfile')), hint(t('toolUnverified'))) : null,
        renamingKey ? h('div', null,
          h('h4', { className: 'dsh-awp-heading' }, t('renamingStatus')), hint(t(renamingKey)),
          Number.isSafeInteger(renaming.pending) && renaming.pending >= 0 ? hint(t('renamingPending', { count: renaming.pending })) : null) : null,
        state.statusUnavailable ? hint(t('statusUnavailable')) : null,
        state.statusError ? errorLine(t('statusFailed'), state.statusError) : null,
        button(t('refreshStatus'), () => controller.refreshStatus(), { disabled: state.statusLoading }),
        errorLine(t('presentFailed'), state.presentError),
        pending.length ? h('div', { className: 'dsh-awp-notice', role: 'status', 'aria-live': 'polite' },
          h('h4', { className: 'dsh-awp-heading' }, t('blocked')), hint(t('pendingHint')),
          pending.map((item, index) => {
            const key = idKey(item.id);
            const busy = state.presenting.includes(key);
            const guestId = validId(item.guestId) ? item.guestId : item.id;
            const url = displayUrl(item.displayUrl || item.url || item.targetUrl);
            return h('div', { key: key + index, className: 'dsh-awp-card' },
              h('dl', { className: 'dsh-awp-defs' }, h('dt', null, t('guestId')), h('dd', { className: 'dsh-awp-code' }, String(guestId)),
                guestId !== item.id ? h('dt', null, t('pendingId')) : null,
                guestId !== item.id ? h('dd', { className: 'dsh-awp-code' }, String(item.id)) : null),
              hint(url || t('urlHidden'), { className: 'dsh-awp-hint dsh-awp-code' }),
              Object.hasOwn(PENDING_KEYS, item.kind) ? hint(t(PENDING_KEYS[item.kind])) : item.message ? hint(safeMessage(item.message)) : null,
               Object.hasOwn(PENDING_KEYS, item.kind) && item.presented === false ? hint(t('presentUnconfirmed')) : null,
              button(busy ? t('presenting') : t('present'), () => controller.present(item.id), {
                disabled: busy, 'aria-label': t('present') + ': ' + String(guestId),
              }), state.presented.includes(key) ? hint(t('presented')) : null);
          })) : null));
  }

  function apply(ctx) {
    let sidebarScope;
    const sidebar = () => {
      const scope = sidebarScope, sessionId = scope?.sidebarRight?.mounted?.getSnapshot?.();
      const active = () => Boolean(scope && scope === sidebarScope && typeof sessionId === 'string' && sessionId && scope.sidebarRight.mounted.getSnapshot() === sessionId && scope.sidebarRightTabs.get('browser')?.id === '@deepseek-ai/dsh-client-ui-sidebar-browser');
      return {sessionId, active, open: url => { if (!active()) throw new Error(); scope.sidebarRight.openTab('browser', {params:{url}}); }};
    };
    const controller = createSettingsController({sidebar});
    ctx.inject?.(['sidebarRight','sidebarRightTabs'], scope => {
      sidebarScope = scope;
      scope.effect(() => () => { if (sidebarScope === scope) sidebarScope = null; });
      const label = () => ctx.locale.bind(NS)('nav');
      scope.effect(() => scope.sidebarRightTabs.register({id:NAME, kind:'academic-proxy', title:label, guide:[{id:'academic',order:65,title:label}]}));
      scope.effect(() => scope.slots.inject('sidebar.right.pane.tab', () => scope.slots.register({name:'sidebar.right.pane.tab',key:NAME,inject:sessionId => ({sessionId})}, function SidebarEntry({sessionId}) {
        const [value,setValue] = React.useState(''), [note,setNote] = React.useState('');
        const [state,setState] = React.useState(controller.getState);
        React.useEffect(() => { const off = controller.subscribe(setState); controller.start(); setState(controller.getState()); return off; }, []);
        const t = translate(state.settings?.language || 'zh-CN');
        return h('section', {className:'dsh-awp'}, h('label', null, t('surfaceId'), h('input',{value,autoComplete:'off',spellCheck:false,maxLength:64,onChange:event=>setValue(event.target.value.trim())})), h('button',{type:'button',disabled:!state.settings?.enabled || state.settings.browserTarget !== 'sidebar' || state.surfaceBusy || !/^[a-f0-9]{32}$/.test(value),onClick:async()=>{ const position=sidebar(); if (!position.active() || position.sessionId !== sessionId) {setNote('sidebarUnavailable');return;} controller.setRequestId(value); const ok=await controller.surfaceAction('sidebar-link',position);setNote(ok?'surfaceSent':'surfaceFailure');}},t('openSurface')), h('p', {role:'status'}, t(note || 'panelHelp')));
      })));
    });
    ctx.effect(() => ctx.locale.register(NS, { ...DICTIONARIES, zh, en }), NAME + ': locale');
    ctx.effect(() => {
      const beforeUnload = event => {
        if (controller.hasUnsaved()) { event.preventDefault(); event.returnValue = ''; }
      };
      window.addEventListener('beforeunload', beforeUnload);
      return () => { window.removeEventListener('beforeunload', beforeUnload); controller.dispose(); };
    }, NAME + ': state and requests');
    const t = ctx.locale.bind(NS);
    ctx.slots.inject('settings.section', () => {
      let dispose;
      const register = () => {
        dispose?.();
        dispose = ctx.slots.register({
          name: 'settings.section', id: NAME, order: 65, label: t('nav'), locale: NS,
          inject: () => ({ controller }),
        }, SettingsRoot);
      };
      register();
      const unsubscribe = ctx.on('locale/change', register);
      return () => { unsubscribe(); dispose(); };
    });
  }

  module.exports = { name: NAME, inject: ['slots', 'locale'], apply,
    // Dependency-free entry points for exercising the same controller used by the page.
    createSettingsController, normalizeHostname, normalizeNamingFields, normalizeAutoDownloadFolder, filenamePreview, displayUrl };
  return module.exports;
}});
