window.__ModuleLoader__.load({ id: 'dsh-academic-web-proxy', factory(require) {
  const module = { exports: {} };
  const React = require('react');
  const h = React.createElement;
  const NAME = 'dsh-academic-web-proxy';
  const NS = 'settings.' + NAME;
  const ROUTE = 'api/' + NAME;
  const FIELDS = ['enabled', 'useDefaultHostnames', 'customHostnames', 'loginUrlScheme', 'proxiedUrlScheme', 'language', 'renameEnabled', 'namingFields', 'downloadDirectory', 'autoDownloadEnabled', 'autoDownloadFolder', 'allowSkipBlockedPage'];
  const LANGUAGES = ['zh-CN', 'zh-TW', 'en-US'];
  const NAMING_FIELDS = ['title', 'author', 'year', 'venue', 'platform'];
  const DEFAULT_NAMING_FIELDS = ['title', 'year', 'platform'];
  const FIELD_LABELS = { title: 'paperTitle', author: 'paperAuthor', year: 'paperYear', venue: 'paperVenue', platform: 'paperPlatform' };
  const LANGUAGE_LABELS = { 'zh-CN': 'simplifiedChinese', 'zh-TW': 'traditionalChinese', 'en-US': 'americanEnglish' };
  const STATUS_KEYS = { 'electron-only': 'modeElectron', disabled: 'modeDisabled' };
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
    runtime: '配置状态', mode: '浏览器工作模式', unknown: '未知', refreshStatus: '刷新状态',
    statusUnavailable: '当前服务端未提供实时状态接口，显示最近一次设置响应中的状态。',
    statusFailed: '实时状态暂时无法刷新；下方保留上次读取结果。',
    on: '开启', off: '关闭', blank: '留空', none: '无',
    browser: '插件内置 Electron 浏览器',
    browserHint: '仅支持 Windows x64，使用随包提供的 Electron 45.6.1，其他平台不会启动。在当前任务明确打开论文时启动并绑定该任务窗口，无需选择浏览器。不会全局监视网页或切换浏览器；窗口关闭或启动失败后，需要由你新建任务，不会自动重启。',
    browserHumanHint: '登录和验证码需由你在同一个任务窗口中完成。遇到验证即暂停，不会代填凭据、自动解题、重试或绕过；不要关闭原窗口后改用其他窗口继续。',
    language: '界面语言', languageHint: '仅控制此插件的设置界面。选择后立即生效并自动保存，与 DSH 的界面语言独立。',
    simplifiedChinese: '简体中文', traditionalChinese: '繁体中文', americanEnglish: '美式英语',
    downloads: '论文下载与工作区保存', autoDownloadEnabled: '自动完成支持的下载与工作区收集',
    autoDownloadHint: '默认开启并记住选择。academic_proxy_open 显式打开符合条件的论文，或 academic_proxy_download 未指定 selector 且 inspectOnly 不为 true 时，会尝试主 PDF 的受管下载与工作区收集。autoDownload:false 可单次关闭；此开关关闭时，autoDownload:true 不会覆盖它。inspectOnly:true 仅检查；显式 selector 仅单击控件，不是保存回执。不会后台抓取，也不保证每个按钮均能产生下载。',
    autoDownloadFolder: '工作区目标文件夹（相对路径）',
    autoDownloadFolderHint: '默认 download_reference，位于当前任务工作区内。可填写 papers/2026；仅在受支持的下载请求中创建目的目录，修改设置不会创建文件夹。',
    invalidAutoDownloadFolder: '请填写安全的相对目录：不允许绝对路径、..、隐藏目录、设备名或特殊符号。修正后才会自动保存设置。',
    downloadHumanHint: '原生 PDF 查看器或保存对话框可能需要你操作；未受管下载或阅读器另存为可能被拒绝，不保证另存成功。点击不等于已保存；自动保存必须获得原生下载完成事件、通过工作区文件校验并返回保存回执。不会更改其他浏览器的全局下载设置。',
    downloadResumeHint: '遇到登录或验证码会暂停。请在同一个任务窗口中人工完成；若仍提示等待，academic_proxy_check({resume:true}) 可请求人工确认，不会自行认定已完成。取消或跳过不算完成；恢复只重新检查状态，不重放点击或重复下载。',
    allowSkipBlockedPage: '允许人工放弃受阻论文（不推荐）',
    allowSkipBlockedPageHint: '默认关闭。开启仅允许你明确选择放弃整项论文，不是跳过验证页。不会自动跳过、解决或重试 CAPTCHA，也不会绕过登录、付费墙或访问限制。',
    naming: 'PDF 文件命名', renameEnabled: '启用 PDF 文件重命名',
    renameHint: '默认关闭。开启后会记住此选择；工作区收集时，已校验且明确匹配论文元数据的新 PDF 按所选字段命名。不会批量重命名已有文件。',
    downloadDirectory: '旧版独立重命名来源文件夹（绝对路径）',
    downloadDirectoryHint: '仅供可选的旧版独立 PDF 重命名监测使用，与当前任务的目标文件夹不同。Electron 受管下载与工作区收集不会扫描这个目录，也不会把它设为浏览器全局下载目录。旧值会保留；不使用独立监测时可留空。',
    renamingNeedsDirectory: '请设置本地下载文件夹以启用监测。', renamingDirectoryUnavailable: '下载文件夹不可用，请检查路径和访问权限。',
    namingFields: '文件名字段', namingHint: '勾选的字段按下列固定顺序排列，使用下划线“_”连接，扩展名为 .pdf。',
    paperTitle: '论文标题', paperAuthor: '作者（第一作者）', paperYear: '发表年份', paperVenue: '期刊或会议', paperPlatform: '平台',
    namingPreview: '文件名预览（示例元数据）',
    namingMissing: '缺失的字段会跳过。未启用命名、没有选中字段或字段均缺失时，受管下载使用 document.pdf（重名时编号）；旧版独立重命名监测保留来源文件原名。',
    namingSafety: '文件名中的非法字符会被替换；重名文件由服务端自动编号。预览仅为示例。',
    exampleTitle: '学术网页代理研究', exampleAuthor: '张明', exampleVenue: '示例学术期刊', originalFilename: 'document.pdf（受管下载默认）',
    modeDisabled: '代理已关闭', modeDisabledHint: '学术网页代理已关闭，配置仍会保留。',
    modeElectron: '仅使用插件内置 Electron', modeElectronHint: '这是配置级工作模式，不表示任何任务窗口已经启动或连接成功。设置页与状态查询不会创建窗口，也不会扫描其他任务的页面。',
    renamingStatus: '旧版独立命名监测状态', renamingReady: '独立来源文件夹监测已就绪；仅处理临时文件消失、稳定且元数据匹配的新 PDF，不代表任务下载已完成。',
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
    runtime: '設定狀態', mode: '瀏覽器運作模式', unknown: '未知', refreshStatus: '重新整理狀態',
    statusUnavailable: '目前伺服器未提供即時狀態介面，顯示最近一次設定回應中的狀態。',
    statusFailed: '即時狀態暫時無法更新；下方保留上次讀取結果。',
    on: '開啟', off: '關閉', blank: '留空', none: '無',
    browser: '外掛內建 Electron 瀏覽器',
    browserHint: '僅支援 Windows x64，使用隨附的 Electron 45.6.1，其他平台不會啟動。在目前任務明確開啟論文時啟動並綁定該任務視窗，不需選擇瀏覽器。不會全域監視網頁或切換瀏覽器；視窗關閉或啟動失敗後，需要由你建立新任務，不會自動重啟。',
    browserHumanHint: '登入和驗證碼需由你在同一個任務視窗中完成。遇到驗證即暫停，不會代填憑證、自動解題、重試或繞過；請勿關閉原視窗後改用其他視窗繼續。',
    language: '介面語言', languageHint: '僅控制此外掛的設定介面。選擇後立即生效並自動儲存，與 DSH 的介面語言獨立。',
    simplifiedChinese: '簡體中文', traditionalChinese: '繁體中文', americanEnglish: '美式英語',
    downloads: '論文下載與工作區儲存', autoDownloadEnabled: '自動完成支援的下載與工作區收集',
    autoDownloadHint: '預設開啟並記住選擇。academic_proxy_open 明確開啟符合條件的論文，或 academic_proxy_download 未指定 selector 且 inspectOnly 不為 true 時，會嘗試主要 PDF 的受管下載與工作區收集。autoDownload:false 可單次關閉；此開關關閉時，autoDownload:true 不會覆蓋它。inspectOnly:true 僅檢查；明確指定 selector 僅點選控制項，不是儲存回執。不會背景擷取，也不保證每個按鈕均能產生下載。',
    autoDownloadFolder: '工作區目標資料夾（相對路徑）',
    autoDownloadFolderHint: '預設 download_reference，位於目前任務工作區內。可填寫 papers/2026；僅在支援的下載請求中建立目的資料夾，修改設定不會建立資料夾。',
    invalidAutoDownloadFolder: '請填寫安全的相對目錄：不允許絕對路徑、..、隱藏目錄、裝置名稱或特殊符號。修正後才會自動儲存設定。',
    downloadHumanHint: '原生 PDF 檢視器或儲存對話框可能需要你操作；未受管下載或閱讀器另存新檔可能被拒絕，不保證另存成功。點選不等於已儲存；自動儲存必須取得原生下載完成事件、通過工作區檔案驗證並傳回儲存回執。不會變更其他瀏覽器的全域下載設定。',
    downloadResumeHint: '遇到登入或驗證碼會暫停。請在同一個任務視窗中人工完成；若仍提示等待，academic_proxy_check({resume:true}) 可請求人工確認，不會自行認定已完成。取消或略過不算完成；恢復只重新檢查狀態，不重播點選或重複下載。',
    allowSkipBlockedPage: '允許人工放棄受阻論文（不建議）',
    allowSkipBlockedPageHint: '預設關閉。開啟僅允許你明確選擇放棄整項論文，不是略過驗證頁。不會自動略過、解決或重試 CAPTCHA，也不會繞過登入、付費牆或存取限制。',
    naming: 'PDF 檔案命名', renameEnabled: '啟用 PDF 檔案重新命名',
    renameHint: '預設關閉。開啟後會記住此選擇；工作區收集時，已驗證且明確符合論文中繼資料的新 PDF 依所選欄位命名。不會批次重新命名既有檔案。',
    downloadDirectory: '舊版獨立重新命名來源資料夾（絕對路徑）',
    downloadDirectoryHint: '僅供選用的舊版獨立 PDF 重新命名監測使用，與目前任務的目標資料夾不同。Electron 受管下載與工作區收集不會掃描此目錄，也不會將它設為瀏覽器全域下載目錄。舊值會保留；不使用獨立監測時可留空。',
    renamingNeedsDirectory: '請設定本機下載資料夾以啟用監測。', renamingDirectoryUnavailable: '下載資料夾無法使用，請檢查路徑與存取權限。',
    namingFields: '檔名欄位', namingHint: '勾選的欄位依下列固定順序排列，使用底線「_」連接，副檔名為 .pdf。',
    paperTitle: '論文標題', paperAuthor: '作者（第一作者）', paperYear: '發表年份', paperVenue: '期刊或會議', paperPlatform: '平台',
    namingPreview: '檔名預覽（範例中繼資料）',
    namingMissing: '缺少的欄位會略過。未啟用命名、沒有勾選欄位或欄位均缺失時，受管下載使用 document.pdf（同名時編號）；舊版獨立重新命名監測保留來源檔案原名。',
    namingSafety: '檔名中的非法字元會被替換；同名檔案由伺服器自動編號。預覽僅為範例。',
    exampleTitle: '學術網頁代理研究', exampleAuthor: '張明', exampleVenue: '範例學術期刊', originalFilename: 'document.pdf（受管下載預設）',
    modeDisabled: '代理已關閉', modeDisabledHint: '學術網頁代理已關閉，設定仍會保留。',
    modeElectron: '僅使用外掛內建 Electron', modeElectronHint: '這是設定層級的運作模式，不表示任何任務視窗已啟動或連線成功。設定頁與狀態查詢不會建立視窗，也不會掃描其他任務的網頁。',
    renamingStatus: '舊版獨立命名監測狀態', renamingReady: '獨立來源資料夾監測已就緒；僅處理暫存檔消失、穩定且中繼資料相符的新 PDF，不代表任務下載已完成。',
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
    runtime: 'Configuration status', mode: 'Browser operating mode', unknown: 'Unknown', refreshStatus: 'Refresh status',
    statusUnavailable: 'This server does not provide a live status endpoint. Showing the latest settings response status.',
    statusFailed: 'Live status could not be refreshed. Showing the previous result.',
    on: 'On', off: 'Off', blank: 'Empty', none: 'None',
    browser: 'Plugin built-in Electron browser',
    browserHint: 'Windows x64 only, using the bundled Electron 45.6.1; other platforms do not launch. Explicitly opening a paper starts and binds the current task’s window without choosing a browser. It never monitors pages globally or switches browsers. A closed window or failed launch requires you to create a new task; it does not restart automatically.',
    browserHumanHint: 'Complete login and CAPTCHA yourself in the same task window. Verification pauses automation; it never fills credentials, solves, retries or bypasses a challenge. Do not close the original window and continue in another one.',
    language: 'Interface language', languageHint: 'Controls this plugin’s settings only. Changes apply immediately and save automatically, independently of the DSH interface language.',
    simplifiedChinese: 'Simplified Chinese', traditionalChinese: 'Traditional Chinese', americanEnglish: 'American English',
    downloads: 'Paper downloads and workspace saves', autoDownloadEnabled: 'Automatically complete supported downloads and workspace collection',
    autoDownloadHint: 'On by default; your choice is saved. academic_proxy_open on an eligible paper, or academic_proxy_download without a selector and with inspectOnly not true, attempts managed main-PDF download and workspace collection. autoDownload:false disables one attempt; autoDownload:true cannot override this switch when off. inspectOnly:true only inspects; an explicit selector only clicks a control, not a saved receipt. It never fetches in the background or promises that every button produces a download.',
    autoDownloadFolder: 'Workspace destination folder (relative path)',
    autoDownloadFolderHint: 'Defaults to download_reference inside the current task workspace. You may enter papers/2026. The destination is created only for a supported download request, not when settings change.',
    invalidAutoDownloadFolder: 'Enter a safe relative folder: absolute paths, .., hidden folders, device names and special characters are not allowed. Correct it before settings can save automatically.',
    downloadHumanHint: 'Native PDF viewers or save dialogs may need your action. Unmanaged downloads or a viewer’s Save As may be refused; saving manually is not guaranteed. A click is not a saved file: automatic saving requires a native download-completed event, workspace file verification and a saved receipt. Other browsers’ global download settings are never changed.',
    downloadResumeHint: 'Login or CAPTCHA pauses automation. Complete it yourself in the same task window. If it still reports waiting, academic_proxy_check({resume:true}) requests human confirmation, not automatic consent. Cancelling or skipping is not completion. Resuming only rechecks state without replaying clicks or repeating downloads.',
    allowSkipBlockedPage: 'Allow human abandonment of a blocked paper (not recommended)',
    allowSkipBlockedPageHint: 'Off by default. Enabling this only lets you explicitly abandon the whole paper item, not skip a verification page. It never automatically skips, solves or retries a CAPTCHA or bypasses login, paywalls or access restrictions.',
    naming: 'PDF filenames', renameEnabled: 'Enable PDF file renaming',
    renameHint: 'Off by default; enabling it saves your choice. Workspace collection names verified new PDFs with an unambiguous paper-metadata match using the selected fields. Existing files are not renamed in bulk.',
    downloadDirectory: 'Legacy standalone rename source folder (absolute path)',
    downloadDirectoryHint: 'Used only by optional legacy standalone PDF rename monitoring, separate from the current task destination. Managed Electron downloads and workspace collection do not scan this folder or make it a global browser download directory. Existing values are retained; leave it empty when standalone monitoring is not needed.',
    renamingNeedsDirectory: 'Set a local download folder to enable monitoring.', renamingDirectoryUnavailable: 'The download folder is unavailable. Check its path and access permissions.',
    namingFields: 'Filename fields', namingHint: 'Selected fields use the fixed order below, joined with underscores “_” and followed by .pdf.',
    paperTitle: 'Paper title', paperAuthor: 'Author (first author)', paperYear: 'Publication year', paperVenue: 'Journal or conference', paperPlatform: 'Platform',
    namingPreview: 'Filename preview (example metadata)',
    namingMissing: 'Missing fields are skipped. With naming off, no selected fields or no field values, managed downloads use document.pdf (numbered on collision); legacy standalone rename monitoring keeps the source filename.',
    namingSafety: 'Invalid filename characters are replaced. The backend numbers duplicate filenames automatically. This preview is only an example.',
    exampleTitle: 'Academic Web Proxy Research', exampleAuthor: 'Ming Zhang', exampleVenue: 'Example Research Journal', originalFilename: 'document.pdf (managed default)',
    modeDisabled: 'Proxy disabled', modeDisabledHint: 'Academic Web Proxy is off. Your configuration is retained.',
    modeElectron: 'Plugin built-in Electron only', modeElectronHint: 'This is a configuration-level mode, not proof that any task window is running or connected. Settings and status queries do not create windows or scan other tasks’ pages.',
    renamingStatus: 'Legacy standalone naming monitor status', renamingReady: 'Standalone source-folder monitoring is ready; only new stable PDFs with a disappeared temporary file and matching metadata qualify. This does not confirm a task download.',
    renamingPaused: 'Filename monitoring is paused; no renames will run.',
    renamingUnsupported: 'This browser does not support automatic renaming. Downloads keep their original filenames.', renamingDisabled: 'Automatic renaming is off.',
    renamingPending: 'Pending downloads: {count}',
  };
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
  function filenamePreview(metadata, fields, original = 'document.pdf') {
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
    browserTarget: 'electron',
  });
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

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
    let state = {
      settings: null, defaultHostnames: [], revision: null, loading: false, loadError: null,
      saveState: 'saved', saveError: null, review: null,
      hostnameInput: '', hostnameError: '', status: null, statusError: null, statusUnavailable: false,
      statusLoading: false,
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
        || ['enabled', 'useDefaultHostnames', 'renameEnabled', 'autoDownloadEnabled', 'allowSkipBlockedPage'].includes(key) && typeof value !== 'boolean'
        || key === 'namingFields' && normalizeNamingFields(value) === null
        || ['downloadDirectory', 'autoDownloadFolder'].includes(key) && typeof value !== 'string') return false;
      const next = copySettings(state.settings);
      next[key] = key === 'namingFields' ? normalizeNamingFields(value) : key === 'customHostnames' ? [...value] : value;
      if (equal(next, state.settings)) return false;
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
    return {
      getState: () => state,
      hasUnsaved: () => Boolean(dirty() || inFlight || state.hostnameInput.trim()),
      subscribe(listener) {
        if (!alive) return () => {};
        listeners.add(listener);
        scheduleStatus(0);
        return () => { listeners.delete(listener); if (!listeners.size) clearPollTimer(); };
      },
      start() { if (!state.settings && !state.loading) void load(); },
      load, edit, refreshStatus,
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
      return unsubscribe;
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
      autoDownloadEnabled: 'autoDownloadEnabled', autoDownloadFolder: 'autoDownloadFolder', allowSkipBlockedPage: 'allowSkipBlockedPage' };
    const serverValue = key => {
      const value = serverValues[key];
      if (typeof value === 'boolean') return t(value ? 'on' : 'off');
      if (key === 'language') return t(LANGUAGE_LABELS[value]);
      if (key === 'namingFields') return value.map(field => t(FIELD_LABELS[field])).join(', ') || t('none');
      return Array.isArray(value) ? value.join(', ') || t('none') : value || t('blank');
    };
    const status = state.status || { mode: 'unknown' };
    const modeKey = Object.hasOwn(STATUS_KEYS, status.mode) ? STATUS_KEYS[status.mode] : null;
    const renaming = status.renaming;
    const renamingKeys = { ready: 'renamingReady', disabled: 'renamingDisabled', unsupported: 'renamingUnsupported',
      'needs-directory': 'renamingNeedsDirectory', 'directory-unavailable': 'renamingDirectoryUnavailable' };
    const renamingKey = renaming?.mode === 'ready' && renaming.ready === false ? 'renamingPaused'
      : renaming && Object.hasOwn(renamingKeys, renaming.mode) ? renamingKeys[renaming.mode] : null;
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
      card('browser', t('browser'), hint(t('browserHint')), hint(t('browserHumanHint'))),
      card('downloads', t('downloads'), toggle('autoDownloadEnabled', t('autoDownloadEnabled'), t('autoDownloadHint')),
        h('label', { className: 'dsh-awp-field', htmlFor: id('autoDownloadFolder') }, t('autoDownloadFolder')),
        h('input', { id: id('autoDownloadFolder'), className: 'dsh-awp-input', type: 'text', value: state.settings.autoDownloadFolder,
          autoComplete: 'off', autoCapitalize: 'none', spellCheck: false, 'aria-invalid': invalidFolder,
          'aria-describedby': id('autoDownloadFolder-help') + (invalidFolder ? ' ' + id('autoDownloadFolder-error') : ''),
          onChange: event => controller.edit('autoDownloadFolder', event.target.value) }),
        hint(t('autoDownloadFolderHint'), { id: id('autoDownloadFolder-help') }),
        invalidFolder ? h('p', { className: 'dsh-awp-error', id: id('autoDownloadFolder-error'), role: 'alert' }, t('invalidAutoDownloadFolder')) : null,
        hint(t('downloadHumanHint')), hint(t('downloadResumeHint')),
        toggle('allowSkipBlockedPage', t('allowSkipBlockedPage'), t('allowSkipBlockedPageHint'))),
      card('naming', t('naming'), toggle('renameEnabled', t('renameEnabled'), t('renameHint')),
        h('label', { className: 'dsh-awp-field', htmlFor: id('downloadDirectory') }, t('downloadDirectory')),
        h('input', { id: id('downloadDirectory'), className: 'dsh-awp-input', type: 'text', value: state.settings.downloadDirectory,
          autoComplete: 'off', autoCapitalize: 'none', spellCheck: false, 'aria-describedby': id('downloadDirectory-help'),
          onChange: event => controller.edit('downloadDirectory', event.target.value) }),
        hint(t('downloadDirectoryHint'), { id: id('downloadDirectory-help') }),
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
        renamingKey ? h('div', null,
          h('h4', { className: 'dsh-awp-heading' }, t('renamingStatus')), hint(t(renamingKey)),
          Number.isSafeInteger(renaming.pending) && renaming.pending >= 0 ? hint(t('renamingPending', { count: renaming.pending })) : null) : null,
        state.statusUnavailable ? hint(t('statusUnavailable')) : null,
        state.statusError ? errorLine(t('statusFailed'), state.statusError) : null,
        button(t('refreshStatus'), () => controller.refreshStatus(), { disabled: state.statusLoading })));
  }

  function apply(ctx) {
    const controller = createSettingsController();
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
