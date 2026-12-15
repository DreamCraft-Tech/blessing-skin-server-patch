// The response may come from a proxy or an older server. Never interpolate
// error messages, request URLs, file names or arbitrary trace entries.
const labels = {
  network: ['连接中断或未收到响应', 'No response or connection interrupted'],
  timeout: ['请求超时', 'Request timed out'],
  aborted: ['请求已取消', 'Request cancelled'],
  server: ['服务器处理失败', 'Server error'],
  upstream: ['外部服务连接失败', 'Upstream connection failed'],
  archive: ['安装包解压失败', 'Archive extraction failed'],
  type: ['数据类型错误', 'Data type error'],
  format: ['响应格式异常', 'Invalid response format'],
  http: ['请求失败', 'Request failed'],
  denied: ['访问被拒绝', 'Access denied'],
  expired: ['登录状态已过期', 'Session expired'],
  limit: ['请求过于频繁', 'Too many requests'],
  missing: ['未找到请求的资源', 'Resource not found'],
  gateway: ['网关或上游服务异常', 'Gateway or upstream failure'],
  browser: ['浏览器', 'Browser'],
  send: ['发送请求', 'Send request'],
  read: ['读取响应', 'Read response'],
  parse: ['解析响应', 'Parse response'],
  site: ['站点响应', 'Site response'],
  market: ['插件市场', 'Plugin market'],
  install: ['安装或更新插件', 'Install or update plugin'],
  controller: ['处理请求', 'Request handling'],
  service: ['业务处理', 'Service'],
  outbound: ['请求外部服务', 'External request'],
  registry: ['读取插件列表', 'Load plugin list'],
  package: ['处理插件包', 'Process package'],
  extract: ['解压安装包', 'Extract package'],
  trace: ['调用步骤', 'Call sequence'],
  id: ['错误编号', 'Error ID'],
  retry: [
    '请稍后重试。若问题持续，请将诊断信息提供给站长。',
    'Try later. If the problem persists, share these details with the site administrator.',
  ],
  check: [
    '请检查网络。操作结果尚未确认，请先刷新页面核对状态，再决定是否重试。',
    'Check your connection. Refresh to verify the result before retrying.',
  ],
  login: [
    '请刷新页面并确认登录状态和操作权限。',
    'Refresh and check your session and permissions.',
  ],
  zip: [
    '请检查安装包是否完整、磁盘空间及插件目录写入权限。',
    'Check the archive, free space and plugin directory permissions.',
  ],
  source: [
    '请检查站点到插件源的连接，稍后重试。',
    'Check connectivity from the site to the plugin source.',
  ],
}
type Label = keyof typeof labels
const label = (key: Label) =>
  labels[key][blessing.locale?.startsWith('zh') ? 0 : 1]
const categories: Label[] = [
  'server',
  'upstream',
  'archive',
  'type',
  'format',
  'http',
]
const steps: Label[] = [
  'controller',
  'service',
  'outbound',
  'registry',
  'package',
  'extract',
]
const byStatus: Partial<Record<number, Label>> = {
  401: 'expired',
  403: 'denied',
  404: 'missing',
  408: 'timeout',
  419: 'expired',
  429: 'limit',
  502: 'gateway',
  503: 'gateway',
  504: 'timeout',
}

export function marketAction(request: Request) {
  const path = request.url?.split(/[?#]/)[0] || ''
  if (path.endsWith('/admin/plugins/market/download')) return 'install'
  if (path.endsWith('/admin/plugins/market/list')) return 'registry'
  return null
}

export function diagnostic(
  request: Request,
  response: Response | undefined,
  body: any,
  error: unknown,
) {
  const action = marketAction(request)
  const status = response?.status
  const frames: Label[] = action ? ['market', action] : ['browser']
  const name = error instanceof Error ? error.name : ''
  let category: Label
  if (name === 'AbortError') category = 'aborted'
  else if (name === 'TimeoutError') category = 'timeout'
  else if (!response) category = 'network'
  else if (response.ok) category = name === 'SyntaxError' ? 'format' : 'network'
  else
    category =
      byStatus[status!] ??
      (categories.includes(body?.error_type)
        ? body.error_type
        : status! >= 500
        ? 'server'
        : 'http')

  if (!response) frames.push('send')
  else if (response.ok) frames.push(category === 'format' ? 'parse' : 'read')
  else {
    if (Array.isArray(body?.trace)) {
      for (const key of body.trace.slice(0, 4)) {
        if (steps.includes(key) && !frames.includes(key)) frames.push(key)
      }
    }
    if (!body?.exception || !Array.isArray(body.trace) || !body.trace.length)
      frames.push('site')
  }

  const advice =
    category === 'archive'
      ? 'zip'
      : category === 'upstream' && action
      ? 'source'
      : category === 'expired' || category === 'denied'
      ? 'login'
      : category === 'network' ||
        category === 'timeout' ||
        category === 'aborted'
      ? 'check'
      : 'retry'
  const id = body?.error_id
  return {
    title: label(category) + (status ? ' · HTTP ' + status : ''),
    text: [
      label(advice),
      label('trace') + ' · ' + frames.map(label).join(' → '),
      typeof id === 'string' && /^[a-f0-9]{16}$/.test(id)
        ? label('id') + ' · ' + id
        : '',
    ]
      .filter(Boolean)
      .join('\n'),
  }
}
