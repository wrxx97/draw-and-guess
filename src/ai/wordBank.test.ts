import { afterEach, describe, expect, it, vi } from 'vitest'
import { decodeWordResponse, parseWordDraft, ThemeGenerator } from './wordBank'

const words = ['冰糖葫芦', '爆米花', '大白兔', '麦芽糖', '芝麻糖', '雪糕', '糖画', '棉花糖']

function response(entries: unknown[], finishReason = 'stop') {
  return JSON.stringify({ choices: [{ finish_reason: finishReason, message: { content: JSON.stringify({ words: entries }) } }] })
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('themed word banking', () => {
  it('deduplicates and filters both the editor and model response', () => {
    expect(parseWordDraft('爆米花，爆米花；one\n雪糕\n糖')).toEqual(['爆米花', '雪糕'])
    expect(decodeWordResponse(response([...words, '雪糕', '<img>', 123]))).toEqual(words)
    expect(() => decodeWordResponse(response(words.slice(0, 7)))).toThrow('不足 8 个')
    expect(() => decodeWordResponse(response(words, 'length'))).toThrow('被截断')
    expect(() => decodeWordResponse('not JSON')).toThrow('JSON 词库')
  })

  it('keeps the token in the authorization header and sends bounded parameters to DeepSeek', async () => {
    const fetch = vi.fn(async (_url: string, _options: RequestInit) => new Response(response(words)))
    vi.stubGlobal('fetch', fetch)
    const generator = new ThemeGenerator()
    expect(await generator.generate('test-token', ' 童年零食 ', 'easy')).toEqual(words)
    const [url, options] = fetch.mock.calls[0]
    expect(url).toBe('https://api.deepseek.com/chat/completions')
    expect(options.headers).toMatchObject({ Authorization: 'Bearer test-token' })
    expect(options).toMatchObject({ credentials: 'omit', redirect: 'error' })
    expect(options.body).not.toContain('test-token')
    expect(JSON.parse(String(options.body))).toMatchObject({
      model: 'deepseek-flash', stream: false, max_tokens: 768,
      thinking: { type: 'disabled' }, response_format: { type: 'json_object' },
    })
    await expect(generator.generate('test-token', '童年零食', 'easy')).rejects.toThrow('至少 5 秒')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('serves a readable error on invalid credentials or a response above the size limit', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response('auth error', { status: 401 }))
      .mockResolvedValueOnce(new Response('x'.repeat(33 * 1024)))
    vi.stubGlobal('fetch', fetch)
    await expect(new ThemeGenerator().generate('test-token', '童年零食', 'normal')).rejects.toThrow('拒绝了这个 Token')
    await expect(new ThemeGenerator().generate('test-token', '童年零食', 'normal')).rejects.toThrow('超出限制')
  })

  it('aborts a stalled request and blocks a concurrent submission', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', (_url: string, options: RequestInit) => new Promise((_resolve, reject) => {
      options.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
    }))
    const generator = new ThemeGenerator()
    const pending = generator.generate('test-token', '童年零食', 'normal')
    const expected = expect(pending).rejects.toThrow('超过 30 秒')
    await expect(generator.generate('test-token', '童年零食', 'normal')).rejects.toThrow('正在生成')
    await vi.advanceTimersByTimeAsync(30_000)
    await expected
  })
})
