import * as net from '@/scripts/net'
import { on } from '@/scripts/event'
import { showModal } from '@/scripts/notify'

jest.mock('@/scripts/notify')

test('the GET method', async () => {
  const json = jest.fn().mockResolvedValue({})
  window.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json,
    headers: new Map([['Content-Type', 'application/json']]),
    clone: () => ({}),
  })

  const stub = jest.fn()
  on('beforeFetch', stub)

  await net.get('/abc', { a: 'b' })
  expect(stub).toBeCalledWith({
    method: 'GET',
    url: '/abc',
    data: { a: 'b' },
  })
  expect(window.fetch.mock.calls[0][0].url).toBe('/abc?a=b')
  expect(json).toBeCalled()

  await net.get('/abc')
  expect(window.fetch.mock.calls[1][0].url).toBe('/abc?')
})

test('the POST method', async () => {
  window.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: () => Promise.resolve({}),
    headers: new Map([['Content-Type', 'application/json']]),
    clone: () => ({}),
  })

  const meta = document.createElement('meta')
  meta.name = 'csrf-token'
  meta.content = 'token'
  document.head.appendChild(meta)

  const stub = jest.fn()
  on('beforeFetch', stub)

  const formData = new FormData()
  await net.post('/abc', formData)
  expect(stub).toBeCalledWith({
    method: 'POST',
    url: '/abc',
    data: formData,
  })

  await net.post('/abc', { a: 'b' })
  expect(stub).toBeCalledWith({
    method: 'POST',
    url: '/abc',
    data: { a: 'b' },
  })
  // eslint-disable-next-line prefer-destructuring
  const request = window.fetch.mock.calls[1][0]
  expect(request.url).toBe('/abc')
  expect(request.method).toBe('POST')
  expect(request.body).toBe(JSON.stringify({ a: 'b' }))
  expect(request.headers.get('X-CSRF-TOKEN')).toBe('token')
  expect(request.headers.get('Content-Type')).toBe('application/json')

  await net.post('/abc')
  expect(window.fetch.mock.calls[2][0].body).toBeUndefined()
})

test('the PUT method', () => {
  const fetch = jest.fn()
  window.fetch = fetch

  const stub = jest.fn()
  on('beforeFetch', stub)

  net.put('/abc')
  expect(fetch).toBeCalled()
  // eslint-disable-next-line prefer-destructuring
  const request = fetch.mock.calls[0][0]
  expect(request.method).toBe('PUT')

  expect(stub).toBeCalledWith({
    method: 'PUT',
    url: '/abc',
    data: undefined,
  })
})

test('the DELETE method', () => {
  const fetch = jest.fn()
  window.fetch = fetch

  const stub = jest.fn()
  on('beforeFetch', stub)

  net.del('/abc')
  expect(fetch).toBeCalled()
  // eslint-disable-next-line prefer-destructuring
  const request = fetch.mock.calls[0][0]
  expect(request.method).toBe('DELETE')

  expect(stub).toBeCalledWith({
    method: 'DELETE',
    url: '/abc',
    data: undefined,
  })
})

test('low level fetch', async () => {
  const json = jest.fn().mockResolvedValue({})
  window.fetch = jest
    .fn()
    .mockRejectedValueOnce(new TypeError('Load failed'))
    .mockResolvedValueOnce({
      ok: false,
      headers: new Map(),
      status: 404,
      text: () => Promise.resolve('404'),
      clone: () => ({}),
    })
    .mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: () => Promise.resolve({ message: 'error' }),
      headers: new Map([['Content-Type', 'application/json']]),
      clone: () => ({}),
    })
    .mockResolvedValueOnce({
      ok: true,
      json,
      headers: new Map([['Content-Type', 'application/json']]),
      clone: () => ({}),
    })
    .mockResolvedValueOnce({
      ok: true,
      headers: new Map(),
      text: () => Promise.resolve('text'),
      clone: () => ({}),
    })

  const request: RequestInit = { headers: new Headers() }

  const stub = jest.fn()
  on('fetchError', stub)

  const failure = await net.walkFetch(request as Request)
  expect(failure).toMatchObject({ code: -1, handled: true })
  expect(showModal).toBeCalledWith(
    expect.objectContaining({
      title: 'No response or connection interrupted',
      text: expect.stringContaining('Browser → Send request'),
    }),
  )
  expect(stub).toBeCalledWith(expect.any(Error))
  await net.walkFetch(request as Request)
  expect(showModal).toBeCalledWith(
    expect.objectContaining({ title: 'Resource not found · HTTP 404' }),
  )
  expect(stub.mock.calls[1][0]).toHaveProperty('response')
  await net.walkFetch(request as Request)
  expect(showModal).toBeCalledWith(
    expect.objectContaining({ title: 'Server error · HTTP 500' }),
  )
  expect(stub.mock.calls[2][0]).toHaveProperty('response')

  await net.walkFetch(request as Request)
  expect(json).toBeCalled()

  expect(await net.walkFetch(request as Request)).toBe('text')
})

test('process backend errors', async () => {
  window.fetch = jest
    .fn()
    .mockResolvedValueOnce({
      status: 422,
      headers: new Map([['Content-Type', 'application/json']]),
      json() {
        return Promise.resolve({
          errors: { name: ['required'] },
        })
      },
      clone: () => ({}),
    })
    .mockResolvedValueOnce({
      status: 419,
      headers: new Map([['Content-Type', 'application/json']]),
      json() {
        return Promise.resolve({
          message: 'CSRF token mismatched.',
        })
      },
      clone: () => ({}),
    })
    .mockResolvedValueOnce({
      status: 403,
      headers: new Map([['Content-Type', 'application/json']]),
      json() {
        return Promise.resolve({ message: 'forbidden' })
      },
      clone: () => ({}),
    })
    .mockResolvedValueOnce({
      status: 500,
      headers: new Map([['Content-Type', 'application/json']]),
      json() {
        return Promise.resolve({
          message: 'fake exception',
          exception: true,
          trace: [
            { file: 'k.php', line: 2 },
            { file: 'v.php', line: 3 },
          ],
        })
      },
      clone: () => ({}),
    })

  const result: {
    code: number
    message: string
  } = await net.walkFetch({ headers: new Headers() } as Request)
  expect(result.code).toBe(1)
  expect(result.message).toBe('required')

  for (const title of [
    'Session expired · HTTP 419',
    'Access denied · HTTP 403',
    'Server error · HTTP 500',
  ]) {
    await net.walkFetch({ headers: new Headers() } as Request)
    expect(showModal).toBeCalledWith(expect.objectContaining({ title }))
  }
  const rendered = JSON.stringify((showModal as jest.Mock).mock.calls)
  expect(rendered).not.toMatch(/dangerousHTML|fake exception|k\.php|forbidden/)
})

test('market failures expose only approved labels and the log reference', async () => {
  window.fetch = jest.fn().mockResolvedValue({
    status: 500,
    ok: false,
    clone: () => ({}),
    headers: new Map([['Content-Type', 'application/json; charset=UTF-8']]),
    json: async () => ({
      exception: true,
      error_type: 'archive',
      error_id: 'abcdef0123456789',
      message: '<script>secret</script>',
      trace: ['package', 'extract', 'private.php', { file: 'secret' }],
    }),
  })
  const result = await net.post('/admin/plugins/market/download?token=secret')
  expect(result.handled).toBe(true)
  const modal = (showModal as jest.Mock).mock.calls.slice(-1)[0][0]
  expect(modal.title).toContain('Archive extraction failed')
  expect(modal.text).toContain('Process package → Extract package')
  expect(modal.text).toContain('abcdef0123456789')
  expect(JSON.stringify(modal)).not.toMatch(
    /secret|private|script|dangerousHTML/,
  )
})

test('market refuses an HTML login page returned with status 200', async () => {
  window.fetch = jest.fn().mockResolvedValue({
    status: 200,
    ok: true,
    headers: new Map(),
    text: async () => '<body>secret</body>',
  })
  expect(await net.get('/admin/plugins/market/list')).toMatchObject({
    handled: true,
  })
  expect(showModal).toBeCalledWith(
    expect.objectContaining({ title: 'Invalid response format · HTTP 200' }),
  )
})
