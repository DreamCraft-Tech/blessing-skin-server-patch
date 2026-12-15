import { emit } from './event'
import { showModal } from './notify'
import { diagnostic, marketAction } from './diagnostics'

export interface ResponseBody<T = null> {
  handled?: boolean
  code: number
  message: string
  data: T extends null ? never : T
}

class HTTPError extends Error {
  response: Response

  constructor(message: string, response: Response) {
    super(message)
    this.response = response
  }
}

const empty = Object.create(null)
export const init: RequestInit = {
  credentials: 'same-origin',
  headers: new Headers({
    Accept: 'application/json',
  }),
}

function retrieveToken() {
  const csrfField = document.querySelector<HTMLMetaElement>(
    'meta[name="csrf-token"]',
  )
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  return csrfField?.content || ''
}

export async function walkFetch(request: Request): Promise<any> {
  request.headers.set('X-CSRF-TOKEN', retrieveToken())

  let response: Response | undefined
  let body: any
  try {
    response = await fetch(request)
    const contentType = response.headers.get('Content-Type') || ''
    const json = /^application\/(?:[\w.-]+\+)?json(?:\s*;|$)/i.test(contentType)
    const cloned = response.ok ? null : response.clone()
    body = json ? await response.json() : await response.text()
    if (response.ok) {
      const action = marketAction(request)
      if (
        (action === 'registry' && !Array.isArray(body)) ||
        (action === 'install' &&
          (!Number.isInteger(body?.code) || typeof body?.message !== 'string'))
      ) {
        throw new SyntaxError('Invalid plugin market response')
      }
      return body
    }
    if (response.status === 422 && body?.errors) {
      const message = body.errors[Object.keys(body.errors)[0]!]?.[0]
      if (typeof message === 'string') return { code: 1, message }
    }
    throw new HTTPError('HTTP ' + response.status, cloned!)
  } catch (error) {
    emit('fetchError', error)
    const report = diagnostic(request, response, body, error)
    try {
      await showModal({
        mode: 'alert',
        ...report,
        type: 'danger',
        okButtonType: 'outline-light',
      })
    } catch {
      // Closing the alert with × also acknowledges the failure.
    }
    return { code: -1, handled: true, message: report.title }
  }
}

export function get<T = any>(url: string, params = empty): Promise<T> {
  emit('beforeFetch', {
    method: 'GET',
    url,
    data: params,
  })

  const qs = new URLSearchParams(params).toString()

  return walkFetch(new Request(`${blessing.base_url}${url}?${qs}`, init))
}

function nonGet<T = any>(
  method: string,
  url: string,
  data?: FormData | Record<string, unknown>,
): Promise<T> {
  emit('beforeFetch', {
    method: method.toUpperCase(),
    url,
    data,
  })

  const request = new Request(`${blessing.base_url}${url}`, {
    body: data instanceof FormData ? data : JSON.stringify(data),
    method: method.toUpperCase(),
    ...init,
  })
  if (!(data instanceof FormData)) {
    request.headers.set('Content-Type', 'application/json')
  }

  return walkFetch(request)
}

export function post<T = any>(
  url: string,
  data?: FormData | Record<string, unknown>,
): Promise<T> {
  return nonGet<T>('POST', url, data)
}

export function put<T = any>(
  url: string,
  data?: FormData | Record<string, unknown>,
): Promise<T> {
  return nonGet<T>('PUT', url, data)
}

export function del<T = any>(
  url: string,
  data?: FormData | Record<string, unknown>,
): Promise<T> {
  return nonGet<T>('DELETE', url, data)
}

blessing.fetch = {
  get,
  post,
  put,
  del,
}
