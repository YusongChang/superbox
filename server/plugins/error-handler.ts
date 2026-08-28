/**
 * Nitro server plugin: Hook safety net
 *
 * hookable's `callHook` / `callHookParallel` returns `undefined`
 * (not a Promise) when either:
 *   - zero hooks are registered, OR
 *   - all registered hooks are synchronous (return undefined)
 *
 * Nitro calls `.catch()` on these return values in four places,
 * which crashes with `TypeError: Cannot read properties of
 * undefined (reading 'catch')`.
 *
 * By registering an **async** hook for each event, we guarantee
 * hookable always returns a real Promise.
 */
export default defineNitroPlugin((nitroApp) => {
  // 1. error – also logs the original error for debugging
  nitroApp.hooks.hook('error', async (error, { event, tags } = {}) => {
    console.error('[nitro-error-handler]', {
      tags,
      url: event?.path,
      error: error?.message || error
    })
  })

  // 2. request – async no-op ensures a Promise is returned
  nitroApp.hooks.hook('request', async () => {})

  // 3. beforeResponse – async no-op
  nitroApp.hooks.hook('beforeResponse', async () => {})

  // 4. afterResponse – async no-op
  nitroApp.hooks.hook('afterResponse', async () => {})

  // 5. close – async no-op prevents shutdown TypeError
  nitroApp.hooks.hook('close', async () => {})
})